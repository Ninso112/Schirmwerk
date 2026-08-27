// Map-Ansicht mit Zoom, Pan und Marker-Placement.
// Wird von MapTab als Sub-Component eingebunden, der State bleibt
// im Parent.

import React, { useRef, useState, useCallback } from 'react';
import { promptDialog } from './ConfirmDialog.jsx';

export default function MapView({
  mapImage,
  markers,
  selectedMarker,
  onSelectMarker,
  onMarkerCreated,
  ipc,
  reloadData,
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [placingMarker, setPlacingMarker] = useState(false);

  const mapContainerRef = useRef(null);

  const handleWheel = useCallback((e) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    setZoom((z) => Math.min(Math.max(z * delta, 0.2), 5));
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
    if (!placingMarker || !mapContainerRef.current) return;
    const rect = mapContainerRef.current.getBoundingClientRect();
    const w = mapContainerRef.current.offsetWidth;
    const h = mapContainerRef.current.offsetHeight;
    if (w <= 0 || h <= 0) return;
    const x = ((e.clientX - rect.left - pan.x) / zoom) / (w / zoom);
    const y = ((e.clientY - rect.top - pan.y) / zoom) / (h / zoom);
    const locName = await promptDialog({
      title: 'Neuer Marker',
      label: 'Marker-Name (oder existierenden Ort auswählen)',
      confirmLabel: 'Erstellen',
    });
    if (!locName?.trim()) return;
    if (ipc?.invoke) {
      await ipc.invoke('locations:create', { name: locName.trim(), marker_x: x, marker_y: y, type: 'Ort' });
      onMarkerCreated?.();
      setPlacingMarker(false);
      await reloadData?.();
    }
  }, [placingMarker, pan, zoom, ipc, onMarkerCreated, reloadData]);

  return (
    <div className="map-canvas-wrap">
      <div className="map-toolbar">
        <button
          type="button"
          className={`map-tool-btn ${placingMarker ? 'is-active' : ''}`}
          onClick={() => setPlacingMarker((p) => !p)}
        >
          {placingMarker ? '❌ Abbrechen' : '📍 Marker setzen'}
        </button>
        <button
          type="button"
          className="map-tool-btn"
          onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
        >
          ⊙ Reset
        </button>
        <span className="map-zoom-label">Zoom: {Math.round(zoom * 100)}%</span>
        {placingMarker && <span className="map-hint">Klicke auf die Karte um einen Marker zu setzen</span>}
      </div>

      <div
        ref={mapContainerRef}
        className={`map-canvas ${isPanning ? 'is-panning' : ''} ${placingMarker ? 'is-placing' : ''}`}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onClick={handleMapClick}
      >
        {mapImage ? (
          <div
            className="map-content"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: '0 0' }}
          >
            <img
              src={mapImage}
              alt="Kampagnenkarte"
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
                📍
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
            <div className="map-empty-icon">🗺️</div>
            <p>Noch keine Karte geladen.</p>
          </div>
        )}
      </div>
    </div>
  );
}
