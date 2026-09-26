// Map-Ansicht mit Zoom, Pan und Marker-Placement.
// Wird von MapTab als Sub-Component eingebunden, der State bleibt
// im Parent.

import React, { useRef, useState, useCallback, useEffect } from 'react';
import { promptDialog } from './ConfirmDialog.jsx';
import { useT } from '../hooks/useT.js';
import { ALLES } from '../../shared/fog.js';
import { zeichneNebel, zeichneNebelDazu } from '../utils/fogCanvas.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export default function MapView({
  mapImage,
  mapId = null,
  markers,
  selectedMarker,
  onSelectMarker,
  onMarkerCreated,
  ipc,
  reloadData,
  nebel = { enabled: false, ops: [] },
  onNebelChange,
}) {
  const t = useT();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [placingMarker, setPlacingMarker] = useState(false);
  // Nebel-Pinsel: null, 'auf' oder 'zu'. Radius als Anteil der Bildbreite.
  const [pinsel, setPinsel] = useState(null);
  const [pinselRadius, setPinselRadius] = useState(0.04);
  // Striche des laufenden Zugs, gespeichert wird erst beim Loslassen.
  const [strich, setStrich] = useState(null);
  const [seitenverhaeltnis, setSeitenverhaeltnis] = useState(0);

  const mapContainerRef = useRef(null);
  const mapContentRef = useRef(null);
  const nebelCanvasRef = useRef(null);

  const nebelAn = nebel.enabled;
  const malen = nebelAn && pinsel !== null;

  // Während eines Strichs nur die neuen Tupfer zeichnen; vollständig nur,
  // wenn sich der gespeicherte Stand oder die Grösse geändert hat.
  const gezeichnet = useRef({ basis: null, strich: 0, seitenverhaeltnis: 0 });
  useEffect(() => {
    if (!nebelAn) { gezeichnet.current = { basis: null, strich: 0, seitenverhaeltnis: 0 }; return; }
    const canvas = nebelCanvasRef.current;
    const g = gezeichnet.current;
    const n = strich?.length ?? 0;
    const weiter = g.basis === nebel.ops && g.seitenverhaeltnis === seitenverhaeltnis && n >= g.strich
      && zeichneNebelDazu(canvas, strich ? strich.slice(g.strich) : [], seitenverhaeltnis);
    if (!weiter) zeichneNebel(canvas, strich ? [...nebel.ops, ...strich] : nebel.ops, seitenverhaeltnis);
    gezeichnet.current = { basis: nebel.ops, strich: n, seitenverhaeltnis };
  }, [nebelAn, nebel.ops, strich, seitenverhaeltnis]);

  /** Mausposition als Anteil von Bildbreite und -höhe, siehe handleMapClick. */
  const bildPunkt = useCallback((e) => {
    if (!mapContainerRef.current || !mapContentRef.current) return null;
    const rect = mapContainerRef.current.getBoundingClientRect();
    // offsetWidth ist das ungezoomte Layout-Mass — die Bezugsgrösse der
    // Marker. Erst Pan abziehen, dann durch den Zoom teilen.
    const w = mapContentRef.current.offsetWidth;
    const h = mapContentRef.current.offsetHeight;
    if (w <= 0 || h <= 0) return null;
    return {
      x: clamp01((e.clientX - rect.left - pan.x) / zoom / w),
      y: clamp01((e.clientY - rect.top - pan.y) / zoom / h),
    };
  }, [pan, zoom]);

  const tupfen = useCallback((e, bisher) => {
    const p = bildPunkt(e);
    if (!p) return bisher;
    const letzter = bisher.at(-1);
    // Nur alle drittel Radius ein neuer Tupfer, sonst wächst die
    // gespeicherte Liste bei jeder Mausbewegung um einen Eintrag.
    if (letzter && Math.hypot(p.x - letzter[0], (p.y - letzter[1]) * seitenverhaeltnis) < pinselRadius / 3) return bisher;
    return [...bisher, [p.x, p.y, pinselRadius, pinsel === 'auf' ? 1 : 0]];
  }, [bildPunkt, pinsel, pinselRadius, seitenverhaeltnis]);

  const strichBeenden = useCallback(() => {
    if (!strich) return;
    if (strich.length > 0) onNebelChange?.({ ...nebel, ops: [...nebel.ops, ...strich] });
    setStrich(null);
  }, [strich, nebel, onNebelChange]);

  const werkzeug = (naechstes) => {
    setPlacingMarker(false);
    setPinsel((bisher) => (bisher === naechstes ? null : naechstes));
  };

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
    if (malen) {
      setStrich(tupfen(e, []));
      return;
    }
    setIsPanning(true);
    setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  }, [pan, placingMarker, malen, tupfen]);

  const handleMouseMove = useCallback((e) => {
    if (strich) {
      setStrich((bisher) => tupfen(e, bisher));
      return;
    }
    if (!isPanning) return;
    setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
  }, [isPanning, panStart, strich, tupfen]);

  const handleMouseUp = useCallback(() => {
    setIsPanning(false);
    strichBeenden();
  }, [strichBeenden]);

  const handleMapClick = useCallback(async (e) => {
    if (!placingMarker) return;
    // marker_x/y sind Anteile des Bildes, nicht des Containers: die Marker
    // sitzen mit left/top in Prozent INNERHALB von .map-content.
    const punkt = bildPunkt(e);
    if (!punkt) return;
    const { x, y } = punkt;
    const locName = await promptDialog({
      title: t('markerNew'),
      label: t('markerNameLabel'),
      confirmLabel: t('create'),
    });
    if (!locName?.trim()) return;
    if (ipc?.invoke) {
      await ipc.invoke('locations:create', { name: locName.trim(), marker_x: x, marker_y: y, map_id: mapId, type: 'Ort' });
      onMarkerCreated?.();
      setPlacingMarker(false);
      await reloadData?.();
    }
  }, [placingMarker, bildPunkt, ipc, mapId, onMarkerCreated, reloadData, t]);

  return (
    <div className="map-canvas-wrap">
      <div className="map-toolbar">
        <button
          type="button"
          className={`map-tool-btn ${placingMarker ? 'is-active' : ''}`}
          onClick={() => { setPinsel(null); setPlacingMarker((p) => !p); }}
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

      {mapImage && (
        <div className="map-toolbar map-fog-toolbar">
          <button
            type="button"
            className={`map-tool-btn ${nebelAn ? 'is-active' : ''}`}
            aria-pressed={nebelAn}
            title={t('fogToggleTitle')}
            onClick={() => { setPinsel(null); onNebelChange?.({ ...nebel, enabled: !nebelAn }); }}
          >
            {nebelAn ? t('fogOn') : t('fogOff')}
          </button>
          {nebelAn && (
            <>
              <button type="button" className={`map-tool-btn ${pinsel === 'auf' ? 'is-active' : ''}`} aria-pressed={pinsel === 'auf'} onClick={() => werkzeug('auf')}>
                {t('fogReveal')}
              </button>
              <button type="button" className={`map-tool-btn ${pinsel === 'zu' ? 'is-active' : ''}`} aria-pressed={pinsel === 'zu'} onClick={() => werkzeug('zu')}>
                {t('fogHide')}
              </button>
              <label className="map-fog-brush">
                <span className="map-zoom-label">{t('fogBrush')}</span>
                <input
                  type="range"
                  min="0.01"
                  max="0.2"
                  step="0.005"
                  value={pinselRadius}
                  onChange={(e) => setPinselRadius(Number(e.target.value))}
                />
              </label>
              <button type="button" className="map-tool-btn" onClick={() => onNebelChange?.({ ...nebel, ops: [ALLES] })}>
                {t('fogRevealAll')}
              </button>
              <button type="button" className="map-tool-btn" onClick={() => onNebelChange?.({ ...nebel, ops: [] })}>
                {t('fogHideAll')}
              </button>
              {malen && <span className="map-hint">{t('fogPaintHint')}</span>}
            </>
          )}
        </div>
      )}

      <div
        ref={mapContainerRef}
        className={`map-canvas ${isPanning ? 'is-panning' : ''} ${placingMarker || malen ? 'is-placing' : ''}`}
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
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                if (w > 0) setSeitenverhaeltnis(h / w);
              }}
            />
            {nebelAn && <canvas ref={nebelCanvasRef} className="map-fog" aria-hidden="true" />}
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
