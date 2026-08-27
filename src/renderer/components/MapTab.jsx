import React, { useState, useEffect, useCallback } from 'react';
import { confirmDialog } from './ConfirmDialog.jsx';
import MapView from './MapView.jsx';
import '../styles/map.css';

const LOCATION_TYPES = ['Ort', 'Stadt', 'Dorf', 'Dungeon', 'Wildnis', 'Gebäude', 'Taverne', 'Burg', 'Ruine', 'Sonstiges'];

export default function MapTab() {
  const [activeSubTab, setActiveSubTab] = useState('map');
  const [mapImage, setMapImage] = useState(null);
  const [markers, setMarkers] = useState([]);
  const [selectedMarker, setSelectedMarker] = useState(null);

  // Locations state
  const [locations, setLocations] = useState([]);
  const [npcs, setNpcs] = useState([]);
  const [selectedLocationId, setSelectedLocationId] = useState(null);
  const [locationEdit, setLocationEdit] = useState(null);
  const [saving, setSaving] = useState(false);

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
      }
    } catch {}
  };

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
          </div>
          <MapView
            mapImage={mapImage}
            markers={markers}
            selectedMarker={selectedMarker}
            onSelectMarker={setSelectedMarker}
            ipc={ipc}
            reloadData={loadData}
          />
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
