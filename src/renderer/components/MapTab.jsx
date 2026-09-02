import React, { useState, useEffect, useCallback } from 'react';
import { useT } from '../hooks/useT.js';
import { confirmDialog } from './ConfirmDialog.jsx';
import MapView from './MapView.jsx';
import LocationsView from './LocationsView.jsx';
import '../styles/map.css';

export default function MapTab() {
  const t = useT();
  const [activeSubTab, setActiveSubTab] = useState('map');
  const [mapImage, setMapImage] = useState(null);
  const [markers, setMarkers] = useState([]);
  const [selectedMarker, setSelectedMarker] = useState(null);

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
      const withMarkers = (l || []).filter(loc => loc.marker_x != null && loc.marker_y != null);
      setMarkers(withMarkers);
    } catch { /* Laden fehlgeschlagen: bestehenden State beibehalten */ }
  }, [ipc]);

  useEffect(() => { loadData(); }, [loadData]);

  // Gemerktes Kartenbild zurückholen (siehe handleUploadMap).
  useEffect(() => {
    if (!ipc?.invoke) return;
    ipc.invoke('meta:get', 'mapImagePath')
      .then((pfad) => { if (typeof pfad === 'string' && pfad) setMapImage(`file://${pfad}`); })
      .catch(() => {});
  }, [ipc]);

  useEffect(() => {
    const handler = () => loadData();
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [loadData]);

  const selectedLocation = locations.find((l) => l.id === selectedLocationId) || null;

  useEffect(() => {
    if (selectedLocation) setLocationEdit({ ...selectedLocation });
  }, [selectedLocationId, locations, selectedLocation]);

  const handleUploadMap = async () => {
    if (!ipc?.invoke) return;
    try {
      const filePath = await ipc.invoke('dialog:openFile', {
        title: 'Kartenbild öffnen',
        filters: [{ name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
      });
      if (filePath) {
        setMapImage(`file://${filePath}`);
        // In der Kampagnen-DB merken. Ohne das lag die Karte nur im
        // Component-State: ein Tab-Wechsel baut MapTab ab, danach war
        // das Bild weg und musste neu ausgewählt werden.
        await ipc.invoke('meta:set', { key: 'mapImagePath', value: filePath }).catch(() => {});
      }
    } catch { /* Dialog abgebrochen oder Datei unlesbar: Karte unverändert lassen */ }
  };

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
      title: t('dialogDeleteLocation'),
      message: t('dialogDeleteLocationMsg'),
      confirmLabel: t('delete'),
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
    const newIds = ids.includes(npcId) ? ids.filter((id) => id !== npcId) : [...ids, npcId];
    setLocationEdit((d) => ({ ...d, linked_npc_ids: newIds }));
  };

  return (
    <section className="tab-page map-tab">
      <header className="map-header">
        <h1 className="tab-page-title">{t('tabMap')}</h1>
        <div className="map-subtabs">
          <button type="button" className={`map-subtab ${activeSubTab === 'map' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('map')}>{t('mapSubtabMap')}</button>
          <button type="button" className={`map-subtab ${activeSubTab === 'locations' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('locations')}>{t('mapLocations')}</button>
        </div>
      </header>

      {activeSubTab === 'map' ? (
        <div className="map-view">
          <div className="map-toolbar">
            <button type="button" className="map-tool-btn" onClick={handleUploadMap}>{t('mapLoad')}</button>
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
        <LocationsView
          locations={locations}
          npcs={npcs}
          selectedLocationId={selectedLocationId}
          setSelectedLocationId={setSelectedLocationId}
          locationEdit={locationEdit}
          setLocationEdit={setLocationEdit}
          saving={saving}
          onNewLocation={handleNewLocation}
          onSaveLocation={handleSaveLocation}
          onDeleteLocation={handleDeleteLocation}
          onToggleNpc={toggleNpc}
        />
      )}
    </section>
  );
}
