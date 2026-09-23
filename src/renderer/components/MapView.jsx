// Map-Ansicht mit Zoom, Pan und Marker-Placement.
// Wird von MapTab als Sub-Component eingebunden, der State bleibt
// im Parent.

import React, { useRef, useState, useCallback, useEffect } from 'react';
import { promptDialog } from './ConfirmDialog.jsx';
import { useT } from '../hooks/useT.js';

export default function MapView({
  mapImage,
  markers,
  selectedMarker,
  onSelectMarker,
  onMarkerCreated,
  ipc,
  reloadData,
}) {
  const t = useT();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [placingMarker, setPlacingMarker] = useState(false);

  const mapContainerRef = useRef(null);
  const mapContentRef = useRef(null);

  // Zoom um den Mauszeiger: der Punkt unter dem Cursor bleibt stehen.
  // Vorher wurde um die linke obere Ecke gezoomt, die Karte lief unter
  // dem Cursor weg. Nativer Listener, weil React onWheel passiv anhängt —
  // preventDefault() wurde dort ignoriert und warnte bei jedem Schritt.
  const ansicht = useRef({ zoom, pan });
  useEffect(() => { ansicht.current = { zoom, pan }; });
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el) return undefined;
    const beiRad = (e) => {
      e.preventDefault();
      const { zoom: alt, pan: p } = ansicht.current;
      const neu = Math.min(Math.max(alt * (e.deltaY > 0 ? 0.9 : 1.1), 0.2), 5);
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      setZoom(neu);
      setPan({ x: mx - ((mx - p.x) * neu) / alt, y: my - ((my - p.y) * neu) / alt });
    };
    el.addEventListener('wheel', beiRad, { passive: false });
    return () => el.removeEventListener('wheel', beiRad);
  }, []);

  const handleMouseDown = useCallback((e) => {
    if (placingMarker) return;
    if (e.button !== 0) return;
    setIsPanning(true);
    setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  }, [pan, placingMarker]);

  const handleMouseMove = useCallback((e) => {
    if (!isPanning) return;
    setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
  }, [isPanning, panStart]);

  const handleMouseUp = useCallback(() => setIsPanning(false), []);

  const handleMapClick = useCallback(async (e) => {
    if (!placingMarker || !mapContainerRef.current || !mapContentRef.current) return;
    const rect = mapContainerRef.current.getBoundingClientRect();
    // marker_x/y sind Anteile der Bildbreite, nicht der Containerbreite:
    // die Marker werden mit left/top in Prozent INNERHALB von .map-content
    // positioniert. offsetWidth liefert dabei das Layout-Maß, also die
    // ungezoomte Breite — genau die Bezugsgröße, die wir brauchen.
    const w = mapContentRef.current.offsetWidth;
    const h = mapContentRef.current.offsetHeight;
    if (w <= 0 || h <= 0) return;
    // Klickpunkt in Bildkoordinaten: erst Pan abziehen, dann durch den
    // Zoom teilen. Vorher stand hier /zoom geteilt durch (w/zoom) — der
    // Zoom kürzte sich weg und Marker landeten im gezoomten Zustand falsch.
    const clamp = (v) => Math.min(1, Math.max(0, v));
    const x = clamp((e.clientX - rect.left - pan.x) / zoom / w);
    const y = clamp((e.clientY - rect.top - pan.y) / zoom / h);
    const locName = await promptDialog({
      title: t('markerNew'),
      label: t('markerNameLabel'),
      confirmLabel: t('create'),
    });
    if (!locName?.trim()) return;
    if (ipc?.invoke) {
      await ipc.invoke('locations:create', { name: locName.trim(), marker_x: x, marker_y: y, type: 'Ort' });
      onMarkerCreated?.();
      setPlacingMarker(false);
      await reloadData?.();
    }
  }, [placingMarker, pan, zoom, ipc, onMarkerCreated, reloadData, t]);

  return (
    <div className="map-canvas-wrap">
      <div className="map-toolbar">
        <button
          type="button"
          className={`map-tool-btn ${placingMarker ? 'is-active' : ''}`}
          onClick={() => setPlacingMarker((p) => !p)}
        >
          {placingMarker ? t('cancel') : t('mapPlaceMarker')}
        </button>
        <button
          type="button"
          className="map-tool-btn"
          onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
        >
          ⊙ {t('reset')}
        </button>
        <span className="map-zoom-label">{t('mapZoom', { n: Math.round(zoom * 100) })}</span>
        {placingMarker && <span className="map-hint">{t('mapClickHint')}</span>}
      </div>

      <div
        ref={mapContainerRef}
        className={`map-canvas ${isPanning ? 'is-panning' : ''} ${placingMarker ? 'is-placing' : ''}`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onClick={handleMapClick}
      >
        {mapImage ? (
          <div
            ref={mapContentRef}
            className="map-content"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: '0 0' }}
          >
            <img
              src={mapImage}
              alt={t('mapImageAlt')}
              className="map-image"
              draggable={false}
            />
            {markers.map((marker) => (
              <div
                key={marker.id}
                className={`map-marker ${selectedMarker?.id === marker.id ? 'is-selected' : ''}`}
                style={{
                  left: `${(marker.marker_x || 0) * 100}%`,
                  top: `${(marker.marker_y || 0) * 100}%`,
                }}
                onClick={(e) => { e.stopPropagation(); onSelectMarker?.(selectedMarker?.id === marker.id ? null : marker); }}
                title={marker.name}
              >
                <span className="map-marker-dot" aria-hidden="true" />
                {selectedMarker?.id === marker.id && (
                  <div className="map-marker-popup">
                    <div className="map-marker-name">{marker.name}</div>
                    {marker.description && <div className="map-marker-desc">{marker.description.slice(0, 80)}</div>}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="map-empty">
            <p>{t('mapNoMap')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
