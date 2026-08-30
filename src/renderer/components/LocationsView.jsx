// Locations-Sub-View in MapTab.
// Liste aller Orte mit Sidebar + vollstaendiger Editor.

import React, { useState, useCallback, useEffect } from 'react';

const LOCATION_TYPES = ['Ort', 'Stadt', 'Dorf', 'Dungeon', 'Wildnis', 'Gebäude', 'Taverne', 'Burg', 'Ruine', 'Sonstiges'];

export default function LocationsView({
  locations,
  npcs,
  selectedLocationId,
  setSelectedLocationId,
  locationEdit,
  setLocationEdit,
  saving,
  onNewLocation,
  onSaveLocation,
  onDeleteLocation,
  onToggleNpc,
}) {
  const t = useT();
  const [local, setLocal] = useState(locationEdit);
  useEffect(() => { setLocal(locationEdit); }, [locationEdit]);

  const update = useCallback((patch) => {
    setLocal((d) => ({ ...(d || {}), ...patch }));
    setLocationEdit((d) => ({ ...(d || {}), ...patch }));
  }, [setLocationEdit]);

  const handleSave = useCallback(() => { if (local) onSaveLocation(local); }, [local, onSaveLocation]);

  return (
    <div className="map-locations-view">
      <aside className="map-loc-sidebar">
        <div className="map-loc-sidebar-header">
          <span>Orte ({locations.length})</span>
          <button type="button" className="map-add-btn" onClick={onNewLocation}>+</button>
        </div>
        <div className="map-loc-list">
          {locations.map((loc) => (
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

      <main className="map-loc-main">
        {local ? (
          <div className="map-loc-editor">
            <div className="map-loc-editor-header">
              <h2 className="map-section-title">{local.id ? 'Ort bearbeiten' : 'Neuer Ort'}</h2>
              <div className="map-editor-actions">
                {local.id && <button type="button" className="map-btn map-btn--danger" onClick={onDeleteLocation}>{t('delete')}</button>}
                <button type="button" className="map-btn" onClick={() => setSelectedLocationId(null)}>{t('cancel')}</button>
                <button type="button" className="map-btn map-btn--primary" onClick={handleSave} disabled={saving}>
                  {saving ? 'Speichere…' : 'Speichern'}
                </button>
              </div>
            </div>

            <div className="map-loc-form">
              <div className="map-field-row">
                <div className="map-field" style={{ flex: 2 }}>
                  <label className="map-label">{t('locName')}</label>
                  <input className="map-input" value={local.name || ''} onChange={(e) => update({ name: e.target.value })} placeholder={t('placeholderLocationName')} />
                </div>
                <div className="map-field">
                  <label className="map-label">{t('locType')}</label>
                  <select className="map-select" value={local.type || 'Ort'} onChange={(e) => update({ type: e.target.value })}>
                    {LOCATION_TYPES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                </div>
              </div>

              <div className="map-field">
                <label className="map-label">{t('locDescription')}</label>
                <textarea className="map-textarea" rows={3} value={local.description || ''} onChange={(e) => update({ description: e.target.value })} placeholder={t('placeholderLocationDesc')} />
              </div>

              <div className="map-field">
                <label className="map-label">{t('locAtmosphere')}</label>
                <textarea className="map-textarea" rows={2} value={local.atmosphere || ''} onChange={(e) => update({ atmosphere: e.target.value })} placeholder={t('placeholderLocationAtmosphere')} />
              </div>

              <div className="map-field">
                <label className="map-label">{t('locSecrets')}</label>
                <textarea className="map-textarea" rows={2} value={local.secrets || ''} onChange={(e) => update({ secrets: e.target.value })} placeholder={t('placeholderLocationSecrets')} />
              </div>

              <div className="map-field">
                <label className="map-label">{t('sceneNPCs')}</label>
                <div className="map-npc-multi">
                  {npcs.map((npc) => {
                    const ids = Array.isArray(local.linked_npc_ids) ? local.linked_npc_ids : [];
                    return (
                      <label key={npc.id} className="map-npc-checkbox">
                        <input type="checkbox" checked={ids.includes(npc.id)} onChange={() => onToggleNpc(npc.id)} />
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
  );
}
