// Locations-Sub-View in MapTab.
// Liste aller Orte mit Sidebar + vollständiger Editor.

import React from 'react';
import { useT } from '../hooks/useT.js';
import { zeigeSpielern } from '../utils/handout.js';
import { frageKi, schnellNscAuftrag } from '../utils/kiAuftrag.js';
import PinKnopf from './PinKnopf.jsx';
import BegegnungenFeld from './BegegnungenFeld.jsx';
import VerlaufKnopf from './VerlaufKnopf.jsx';
import BekanntSchalter from './BekanntSchalter.jsx';
import { LOCATION_TYPES } from '../../shared/constants.js';
import { enumKey } from '../../shared/uiStrings.js';

export default function LocationsView({ locations, npcs, bearbeitung, onNewLocation, onToggleNpc }) {
  const t = useT();
  const {
    edit: local, aendern: update, auswahlId: selectedLocationId, waehle: setSelectedLocationId,
    saving, speichern: handleSave, loeschen: onDeleteLocation,
  } = bearbeitung;

  return (
    <div className="map-locations-view">
      <aside className="map-loc-sidebar">
        <div className="map-loc-sidebar-header">
          <span>{t('locationsCount', { n: locations.length })}</span>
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
              {loc.marker_x != null && <span className="map-loc-pin" title={t('locHasMarker')}>&bull;</span>}
            </button>
          ))}
          {locations.length === 0 && <div className="map-empty-msg">{t('noLocations')}</div>}
        </div>
      </aside>

      <main className="map-loc-main">
        {local ? (
          <div className="map-loc-editor">
            <div className="map-loc-editor-header">
              <h2 className="map-section-title">{local.id ? t('locationEdit') : t('titleNewLocation')}</h2>
              <div className="map-editor-actions">
                {local.id && (
                  <button
                    type="button"
                    className="map-btn"
                    onClick={() => {
                      // Hergezeigt heisst: die Gruppe kennt den Ort jetzt. Direkt
                      // speichern — dieser Editor hat keinen Auto-Save.
                      if (!local.bekannt) {
                        update({ bekannt: 1 });
                        window?.electron?.ipc?.invoke('locations:update', { id: local.id, data: { bekannt: 1 } }).catch(() => {});
                      }
                      zeigeSpielern({
                        title: local.name,
                        // Bewusst ohne local.secrets: das ist die
                        // Spielleitungs-Seite und hat im Spieler-Fenster
                        // nichts verloren.
                        text: [local.description, local.atmosphere].filter(Boolean).join('\n\n'),
                      }, t);
                    }}
                    title={t('handoutShowTitle')}
                  >
                    {t('handoutShow')}
                  </button>
                )}
                {local.id && (
                  <button
                    type="button"
                    className="map-btn"
                    title={t('quickNpcTitle')}
                    onClick={() => frageKi(schnellNscAuftrag(t, { ort: local.name }))}
                  >
                    {t('quickNpc')}
                  </button>
                )}
                <PinKnopf type="locations" id={local.id} className="map-btn" />
                <VerlaufKnopf table="locations" id={local.id} className="map-btn" />
                {local.id && <button type="button" className="map-btn map-btn--danger" onClick={onDeleteLocation}>{t('delete')}</button>}
                <button type="button" className="map-btn" onClick={() => setSelectedLocationId(null)}>{t('cancel')}</button>
                <button type="button" className="map-btn map-btn--primary" onClick={handleSave} disabled={saving}>
                  {saving ? t('saving') : t('save')}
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
                    {LOCATION_TYPES.map((type) => <option key={type} value={type}>{t(enumKey(type))}</option>)}
                  </select>
                </div>
              </div>
              <BekanntSchalter wert={local.bekannt} onChange={(bekannt) => update({ bekannt })} />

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
                  {npcs.length === 0 && <span className="map-hint">{t('noNpcsYet')}</span>}
                </div>
              </div>

              <BegegnungenFeld wert={local.encounters} onChange={(encounters) => update({ encounters })} />
            </div>
          </div>
        ) : (
          <div className="map-loc-placeholder">
            <p>{t('mapNoMapLoaded')}</p>
          </div>
        )}
      </main>
    </div>
  );
}
