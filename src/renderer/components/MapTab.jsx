import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useT } from '../hooks/useT.js';
import { useSprungziel } from '../hooks/useSprungziel.js';
import { useEintragBearbeiten } from '../hooks/useEintragBearbeiten.js';
import { confirmDialog, promptDialog } from './ConfirmDialog.jsx';
import MapView from './MapView.jsx';
import { leseNebel, schreibeNebel } from '../../shared/fog.js';
import LocationsView from './LocationsView.jsx';
import '../styles/map.css';
import { zeigeFehler, showToast } from '../hooks/useToast.js';
import { useBildUrl } from '../hooks/useBildUrl.js';

export default function MapTab({ sprungziel = null, onSprungzielErledigt } = {}) {
  const t = useT();
  const [activeSubTab, setActiveSubTab] = useState('map');
  const [selectedMarker, setSelectedMarker] = useState(null);

  const [locations, setLocations] = useState([]);
  const [npcs, setNpcs] = useState([]);
  // Alle Karten der Kampagne; angezeigt wird `kartenId`, die Spieler
  // sehen `spielerKarteId` — so lässt sich der Dungeon vorbereiten,
  // während am Tisch noch die Stadtkarte steht.
  const [karten, setKarten] = useState([]);
  const [kartenId, setKartenId] = useState(null);
  const [spielerKarteId, setSpielerKarteId] = useState(null);

  const ipc = window?.electron?.ipc;

  const loadData = useCallback(async () => {
    if (!ipc?.invoke) return;
    try {
      const [l, n, k, aktiv] = await Promise.all([
        ipc.invoke('locations:getAll').catch(() => []),
        ipc.invoke('npcs:getAll').catch(() => []),
        ipc.invoke('maps:getAll').catch(() => []),
        ipc.invoke('meta:get', 'activeMapId').catch(() => null),
      ]);
      setLocations(l || []);
      setNpcs(n || []);
      setKarten(Array.isArray(k) ? k : []);
      setSpielerKarteId(Number(aktiv) || null);
    } catch { /* Laden fehlgeschlagen: bestehenden State beibehalten */ }
  }, [ipc]);

  // loadData setzt State erst nach await — kein kaskadierendes Rendern.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadData(); }, [loadData]);

  // Gewählte Karte, sonst die der Spieler, sonst die erste.
  const karte = karten.find((k) => k.id === kartenId)
    ?? karten.find((k) => k.id === spielerKarteId)
    ?? karten[0]
    ?? null;
  // Gemerkt: ein frisch geparster Nebel je Rendern liess MapView das Canvas
  // bei jedem Klick mit allen Pinselstrichen neu zeichnen.
  const kartenBild = useBildUrl(karte?.image_path);
  const nebel = useMemo(() => leseNebel(karte?.fog), [karte?.fog]);
  const markers = karte
    ? locations.filter((loc) => loc.map_id === karte.id && loc.marker_x != null && loc.marker_y != null)
    : [];

  const aendereKarte = useCallback(async (id, data) => {
    setKarten((liste) => liste.map((k) => (k.id === id ? { ...k, ...data } : k)));
    await ipc?.invoke('maps:update', { id, data }).catch(() => {});
  }, [ipc]);

  const speichereNebel = useCallback((naechster) => {
    if (karte) void aendereKarte(karte.id, { fog: schreibeNebel(naechster) });
  }, [karte, aendereKarte]);

  // Das Bild wird in die Kampagne übernommen (images:choose), damit
  // Export und Sicherung es mitnehmen.
  const waehleBild = useCallback(async () => {
    try {
      const res = await ipc.invoke('images:choose', { zweck: 'karte' });
      if (res?.error) showToast(t('errorPrefix', { message: res.error }), 'error');
      return res?.ok ? res : null;
    } catch (err) { zeigeFehler(err); return null; }
  }, [ipc, t]);

  const handleNeueKarte = async () => {
    if (!ipc?.invoke) return;
    const bild = await waehleBild();
    if (!bild) return;
    const name = await promptDialog({ title: t('mapNew'), label: t('mapNameLabel'), defaultValue: bild.name, confirmLabel: t('create') });
    if (!name?.trim()) return;
    try {
      setKartenId(await ipc.invoke('maps:create', { name: name.trim(), image_path: bild.ref }));
      await loadData();
    } catch (err) {
      zeigeFehler(err);
    }
  };

  const handleBildErsetzen = async () => {
    if (!karte) return;
    const bild = await waehleBild();
    // Aufgedecktes gehört zum alten Bild; auf dem neuen passt es nicht.
    if (bild) await aendereKarte(karte.id, { image_path: bild.ref, fog: schreibeNebel({ ...nebel, ops: [] }) });
  };

  const handleUmbenennen = async () => {
    if (!karte) return;
    const name = await promptDialog({ title: t('mapRename'), label: t('mapNameLabel'), defaultValue: karte.name, confirmLabel: t('save') });
    if (name?.trim()) await aendereKarte(karte.id, { name: name.trim() });
  };

  const handleKarteLoeschen = async () => {
    if (!karte) return;
    const ok = await confirmDialog({
      title: t('mapDelete'),
      message: t('mapDeleteMsg', { name: karte.name, n: markers.length }),
      confirmLabel: t('delete'),
      danger: true,
    });
    if (!ok) return;
    await ipc.invoke('maps:delete', karte.id).catch(() => {});
    setKartenId(null);
    await loadData();
  };

  const handleSpielernZeigen = async () => {
    if (!karte) return;
    setSpielerKarteId(karte.id);
    await ipc?.invoke('meta:set', { key: 'activeMapId', value: String(karte.id) }).catch(() => {});
  };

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
          <div className="map-toolbar map-karten-leiste">
            {karten.length > 0 && (
              <select
                className="map-karten-wahl"
                value={karte?.id ?? ''}
                onChange={(e) => { setKartenId(Number(e.target.value)); setSelectedMarker(null); }}
                aria-label={t('mapChoose')}
              >
                {karten.map((k) => (
                  <option key={k.id} value={k.id}>{k.name}{k.id === spielerKarteId ? ` · ${t('mapPlayersSee')}` : ''}</option>
                ))}
              </select>
            )}
            <button type="button" className="map-tool-btn" onClick={handleNeueKarte}>{karten.length ? t('mapNew') : t('mapLoad')}</button>
            {karte && (
              <>
                <button
                  type="button"
                  className={`map-tool-btn ${karte.id === spielerKarteId ? 'is-active' : ''}`}
                  onClick={handleSpielernZeigen}
                  disabled={karte.id === spielerKarteId}
                  title={t('mapShowPlayersTitle')}
                >
                  {karte.id === spielerKarteId ? t('mapPlayersSee') : t('mapShowPlayers')}
                </button>
                <button type="button" className="map-tool-btn" onClick={handleBildErsetzen}>{t('mapReplaceImage')}</button>
                <button type="button" className="map-tool-btn" onClick={handleUmbenennen}>{t('mapRename')}</button>
                <button type="button" className="map-tool-btn" onClick={handleKarteLoeschen}>{t('delete')}</button>
              </>
            )}
          </div>
          <MapView
            key={karte?.id ?? 'leer'}
            mapImage={kartenBild}
            mapId={karte?.id ?? null}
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
