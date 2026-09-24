import React, { useState, useEffect, useCallback } from 'react';
import { useT } from '../hooks/useT.js';
import { useSprungziel } from '../hooks/useSprungziel.js';
import { useEintragBearbeiten } from '../hooks/useEintragBearbeiten.js';
import MapView from './MapView.jsx';
import { FOG_META_KEY, leseNebel, schreibeNebel } from '../../shared/fog.js';
import LocationsView from './LocationsView.jsx';
import '../styles/map.css';

export default function MapTab({ sprungziel = null, onSprungzielErledigt } = {}) {
  const t = useT();
  const [activeSubTab, setActiveSubTab] = useState('map');
  const [mapImage, setMapImage] = useState(null);
  const [markers, setMarkers] = useState([]);
  const [selectedMarker, setSelectedMarker] = useState(null);
  const [nebel, setNebel] = useState({ enabled: false, ops: [] });

  const [locations, setLocations] = useState([]);
  const [npcs, setNpcs] = useState([]);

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

  // loadData setzt State erst nach await — kein kaskadierendes Rendern.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadData(); }, [loadData]);

  // Gemerktes Kartenbild und Nebel zurückholen (siehe handleUploadMap).
  useEffect(() => {
    if (!ipc?.invoke) return;
    ipc.invoke('meta:get', 'mapImagePath')
      .then((pfad) => { if (typeof pfad === 'string' && pfad) setMapImage(`file://${pfad}`); })
      .catch(() => {});
    ipc.invoke('meta:get', FOG_META_KEY).then((roh) => setNebel(leseNebel(roh))).catch(() => {});
  }, [ipc]);

  const speichereNebel = useCallback((naechster) => {
    setNebel(naechster);
    ipc?.invoke('meta:set', { key: FOG_META_KEY, value: schreibeNebel(naechster) }).catch(() => {});
  }, [ipc]);

  useEffect(() => {
    const handler = () => loadData();
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [loadData]);

  // Ohne Auto-Save, wie bisher. Nach dem Speichern neu laden: die
  // Marker auf der Karte hängen an der Ortsliste.
  const ort = useEintragBearbeiten({
    domaene: 'locations', liste: locations, setListe: setLocations, aktiv: false, nachSpeichern: loadData,
    loeschDialog: { title: t('dialogDeleteLocation'), message: t('dialogDeleteLocationMsg'), confirmLabel: t('delete') },
  });

  const handleUploadMap = async () => {
    if (!ipc?.invoke) return;
    try {
      const filePath = await ipc.invoke('dialog:openFile', {
        title: t('titleLoadMap'),
        filters: [{ name: t('fileFilterImages'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
      });
      if (filePath) {
        setMapImage(`file://${filePath}`);
        // In der Kampagnen-DB merken. Ohne das lag die Karte nur im
        // Component-State: ein Tab-Wechsel baut MapTab ab, danach war
        // das Bild weg und musste neu ausgewählt werden.
        await ipc.invoke('meta:set', { key: 'mapImagePath', value: filePath }).catch(() => {});
        // Aufgedecktes gehört zur alten Karte; auf der neuen passt es nicht.
        speichereNebel({ ...nebel, ops: [] });
      }
    } catch { /* Dialog abgebrochen oder Datei unlesbar: Karte unverändert lassen */ }
  };

  useSprungziel(sprungziel, 'locations', locations, (o) => {
    setActiveSubTab('locations');
    ort.waehle(o.id);
  }, onSprungzielErledigt);

  const handleNewLocation = () => {
    ort.neu({ name: '', description: '', atmosphere: '', type: 'Ort', secrets: '', linked_npc_ids: [] });
  };

  const toggleNpc = (npcId) => {
    const ids = Array.isArray(ort.edit?.linked_npc_ids) ? ort.edit.linked_npc_ids : [];
    ort.aendern({ linked_npc_ids: ids.includes(npcId) ? ids.filter((id) => id !== npcId) : [...ids, npcId] });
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
            nebel={nebel}
            onNebelChange={speichereNebel}
          />
        </div>
      ) : (
        <LocationsView
          locations={locations}
          npcs={npcs}
          bearbeitung={ort}
          onNewLocation={handleNewLocation}
          onToggleNpc={toggleNpc}
        />
      )}
    </section>
  );
}
