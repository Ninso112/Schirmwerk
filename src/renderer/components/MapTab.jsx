import React, { useState, useEffect, useCallback, useRef } from 'react';
import { confirmDialog, promptDialog } from './ConfirmDialog.jsx';

const LOCATION_TYPES = ['Ort', 'Stadt', 'Dorf', 'Dungeon', 'Wildnis', 'Gebäude', 'Taverne', 'Burg', 'Ruine', 'Sonstiges'];

export default function MapTab() {
  const [activeSubTab, setActiveSubTab] = useState('map');

  // Map state
  const [mapImage, setMapImage] = useState(null);
  const [markers, setMarkers] = useState([]);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [placingMarker, setPlacingMarker] = useState(false);
  const [selectedMarker, setSelectedMarker] = useState(null);

  // Locations state
  const [locations, setLocations] = useState([]);
  const [npcs, setNpcs] = useState([]);
  const [selectedLocationId, setSelectedLocationId] = useState(null);
  const [locationEdit, setLocationEdit] = useState(null);
  const [saving, setSaving] = useState(false);

  const mapContainerRef = useRef(null);
  const ipc = window?.electron?.ipc;

  const loadData = useCallback(async () => {
    if (!ipc?.invoke) return;
    try {
      const [l, n] = await Promise.all([
        ipc.invoke('locations:getAll').catch(() => []),
        ipc.invoke('npcs:getAll').catch(() => []),
      ]);
      setLocations(l || []);
      setNpcs(n || []);
      // Load markers from locations with marker coords
      const withMarkers = (l || []).filter(loc => loc.marker_x != null && loc.marker_y != null);
      setMarkers(withMarkers);
    } catch {}
  }, [ipc]);

  useEffect(() => { loadData(); }, [loadData]);

  // Auf Undo-Event reagieren: Daten neu laden
  useEffect(() => {
    const handler = () => loadData();
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [loadData]);

  const selectedLocation = locations.find(l => l.id === selectedLocationId) || null;

  useEffect(() => {
    if (selectedLocation) setLocationEdit({ ...selectedLocation });
  }, [selectedLocationId, locations]);

  // Map image upload
  const handleUploadMap = async () => {
    if (!ipc?.invoke) return;
    try {
      const filePath = await ipc.invoke('dialog:openFile', {
        title: 'Kartenbild öffnen',
        filters: [{ name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
      });
      if (filePath) {
        setMapImage(`file://${filePath}`);
        setPan({ x: 0, y: 0 });
        setZoom(1);
      }
    } catch {}
  };

  // Zoom with scroll wheel
  const handleWheel = useCallback((e) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    setZoom(z => Math.min(Math.max(z * delta, 0.2), 5));
  }, []);

  // Pan with mouse drag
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

  const handleMouseUp = useCallback(() => {
    setIsPanning(false);
  }, []);

  // Place marker on click
  const handleMapClick = useCallback(async (e) => {
    if (!placingMarker || !mapContainerRef.current) return;
    const rect = mapContainerRef.current.getBoundingClientRect();
    const w = mapContainerRef.current.offsetWidth;
    const h = mapContainerRef.current.offsetHeight;
    if (w <= 0 || h <= 0) return;
    const x = ((e.clientX - rect.left - pan.x) / zoom) / (w / zoom);
    const y = ((e.clientY - rect.top - pan.y) / zoom) / (h / zoom);
    // Create a temporary marker (user selects a location after)
    const locName = await promptDialog({
      title: 'Neuer Marker',
      label: 'Marker-Name (oder existierenden Ort auswählen)',
      confirmLabel: 'Erstellen',
    });
    if (!locName?.trim()) return;
    // Store as new location with marker
    if (ipc?.invoke) {
      ipc.invoke('locations:create', { name: locName.trim(), marker_x: x, marker_y: y, type: 'Ort' })
        .then(() => { loadData(); setPlacingMarker(false); });
    }
  }, [placingMarker, pan, zoom, ipc, loadData]);

  // Locations CRUD
  const handleNewLocation = () => {
    setSelectedLocationId(null);
    setLocationEdit({ name: '', description: '', atmosphere: '', type: 'Ort', secrets: '', linked_npc_ids: [] });
  };

  const handleSaveLocation = async () => {
    if (!locationEdit || !ipc?.invoke) return;
    setSaving(true);
    try {
      if (locationEdit.id) {
        await ipc.invoke('locations:update', { id: locationEdit.id, data: locationEdit });
      } else {
        const newId = await ipc.invoke('locations:create', locationEdit);
        setSelectedLocationId(newId);
      }
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLocation = async () => {
    if (!selectedLocationId || !ipc?.invoke) return;
    const ok = await confirmDialog({
      title: 'Ort löschen',
      message: 'Ort wirklich löschen?',
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!ok) return;
    await ipc.invoke('locations:delete', selectedLocationId);
    setSelectedLocationId(null);
    setLocationEdit(null);
    await loadData();
  };

  const toggleNpc = (npcId) => {
    if (!locationEdit) return;
    const ids = Array.isArray(locationEdit.linked_npc_ids) ? locationEdit.linked_npc_ids : [];
    const newIds = ids.includes(npcId) ? ids.filter(id => id !== npcId) : [...ids, npcId];
    setLocationEdit(d => ({ ...d, linked_npc_ids: newIds }));
  };

  return (
    <section className="tab-page map-tab">
      <header className="map-header">
        <h1 className="tab-page-title">🗺️ Karte</h1>
        <div className="map-subtabs">
          <button type="button" className={`map-subtab ${activeSubTab === 'map' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('map')}>🗺️ Karte</button>
          <button type="button" className={`map-subtab ${activeSubTab === 'locations' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('locations')}>📍 Orte</button>
        </div>
      </header>

      {activeSubTab === 'map' ? (
        <div className="map-view">
          <div className="map-toolbar">
            <button type="button" className="map-tool-btn" onClick={handleUploadMap}>📂 Karte laden</button>
            <button type="button" className={`map-tool-btn ${placingMarker ? 'is-active' : ''}`} onClick={() => setPlacingMarker(p => !p)}>
              {placingMarker ? '❌ Abbrechen' : '📍 Marker setzen'}
            </button>
            <button type="button" className="map-tool-btn" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>⊙ Reset</button>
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
                {markers.map(marker => (
                  <div
                    key={marker.id}
                    className={`map-marker ${selectedMarker?.id === marker.id ? 'is-selected' : ''}`}
                    style={{
                      left: `${(marker.marker_x || 0) * 100}%`,
                      top: `${(marker.marker_y || 0) * 100}%`,
                    }}
                    onClick={e => { e.stopPropagation(); setSelectedMarker(selectedMarker?.id === marker.id ? null : marker); }}
                    title={marker.name}
                  >
                    📍
                    {selectedMarker?.id === marker.id && (
                      <div className="map-marker-popup">
                        <div className="map-marker-name">{marker.name}</div>
                        {marker.description && <div className="map-marker-desc">{marker.description.slice(0, 80)}</div>}
                        <button
                          type="button"
                          className="map-marker-goto"
                          onClick={() => { setActiveSubTab('locations'); setSelectedLocationId(marker.id); }}
                        >
                          Details →
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="map-empty">
                <div className="map-empty-icon">🗺️</div>
                <p>Noch keine Karte geladen.</p>
                <button type="button" className="map-upload-btn" onClick={handleUploadMap}>Kartenbild laden</button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="map-locations-view">
          {/* Locations list */}
          <aside className="map-loc-sidebar">
            <div className="map-loc-sidebar-header">
              <span>Orte ({locations.length})</span>
              <button type="button" className="map-add-btn" onClick={handleNewLocation}>+</button>
            </div>
            <div className="map-loc-list">
              {locations.map(loc => (
                <button
                  key={loc.id}
                  type="button"
                  className={`map-loc-item ${loc.id === selectedLocationId ? 'is-selected' : ''}`}
                  onClick={() => setSelectedLocationId(loc.id)}
                >
                  <span className="map-loc-type">{loc.type || 'Ort'}</span>
                  <span className="map-loc-name">{loc.name}</span>
                  {loc.marker_x != null && <span className="map-loc-pin" title="Hat Marker auf Karte">📍</span>}
                </button>
              ))}
              {locations.length === 0 && <div className="map-empty-msg">Noch keine Orte.</div>}
            </div>
          </aside>

          {/* Location editor */}
          <main className="map-loc-main">
            {locationEdit ? (
              <div className="map-loc-editor">
                <div className="map-loc-editor-header">
                  <h2 className="map-section-title">{locationEdit.id ? 'Ort bearbeiten' : 'Neuer Ort'}</h2>
                  <div className="map-editor-actions">
                    {locationEdit.id && <button type="button" className="map-btn map-btn--danger" onClick={handleDeleteLocation}>Löschen</button>}
                    <button type="button" className="map-btn" onClick={() => { setSelectedLocationId(null); setLocationEdit(null); }}>Abbrechen</button>
                    <button type="button" className="map-btn map-btn--primary" onClick={handleSaveLocation} disabled={saving}>
                      {saving ? 'Speichere…' : 'Speichern'}
                    </button>
                  </div>
                </div>

                <div className="map-loc-form">
                  <div className="map-field-row">
                    <div className="map-field" style={{ flex: 2 }}>
                      <label className="map-label">Name *</label>
                      <input className="map-input" value={locationEdit.name || ''} onChange={e => setLocationEdit(d => ({ ...d, name: e.target.value }))} placeholder="Ortsname…" />
                    </div>
                    <div className="map-field">
                      <label className="map-label">Typ</label>
                      <select className="map-select" value={locationEdit.type || 'Ort'} onChange={e => setLocationEdit(d => ({ ...d, type: e.target.value }))}>
                        {LOCATION_TYPES.map(t => <option key={t}>{t}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="map-field">
                    <label className="map-label">Beschreibung</label>
                    <textarea className="map-textarea" rows={3} value={locationEdit.description || ''} onChange={e => setLocationEdit(d => ({ ...d, description: e.target.value }))} placeholder="Allgemeine Beschreibung für Spieler…" />
                  </div>

                  <div className="map-field">
                    <label className="map-label">Atmosphäre</label>
                    <textarea className="map-textarea" rows={2} value={locationEdit.atmosphere || ''} onChange={e => setLocationEdit(d => ({ ...d, atmosphere: e.target.value }))} placeholder="Stimmung, Gerüche, Geräusche…" />
                  </div>

                  <div className="map-field">
                    <label className="map-label">Geheimnisse (SL-privat)</label>
                    <textarea className="map-textarea" rows={2} value={locationEdit.secrets || ''} onChange={e => setLocationEdit(d => ({ ...d, secrets: e.target.value }))} placeholder="Was wissen die Spieler nicht?" />
                  </div>

                  <div className="map-field">
                    <label className="map-label">Verbundene NPCs</label>
                    <div className="map-npc-multi">
                      {npcs.map(npc => {
                        const ids = Array.isArray(locationEdit.linked_npc_ids) ? locationEdit.linked_npc_ids : [];
                        return (
                          <label key={npc.id} className="map-npc-checkbox">
                            <input type="checkbox" checked={ids.includes(npc.id)} onChange={() => toggleNpc(npc.id)} />
                            {npc.name}
                          </label>
                        );
                      })}
                      {npcs.length === 0 && <span className="map-hint">Noch keine NPCs angelegt.</span>}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="map-loc-placeholder">
                <div className="map-placeholder-icon">📍</div>
                <p>Wähle einen Ort aus oder erstelle einen neuen.</p>
              </div>
            )}
          </main>
        </div>
      )}
    </section>
  );
}
