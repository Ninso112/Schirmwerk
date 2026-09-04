// Bestiarium: Gegner-Vorlagen über alle Kampagnen hinweg.
//
// Zwei unabhängige Merkmale filtern die Liste — das Setting (Fantasy,
// Endzeit, …) und die Gattung (Mensch, Ork, Tier, …). Beide sind freier
// Text mit Vorschlägen; die Filterleisten bauen sich aus den tatsächlich
// vergebenen Werten auf, damit eigene Welten und Völker möglich sind.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { confirmDialog } from './ConfirmDialog.jsx';
import PortraitPicker from './PortraitPicker.jsx';
import { showToast } from '../hooks/useToast.js';
import {
  TEMPLATE_DIFFICULTIES, SETTING_SUGGESTIONS, SPECIES_SUGGESTIONS,
  COMBAT_ROLE_SUGGESTIONS, ENVIRONMENT_SUGGESTIONS, OCCURRENCE_SUGGESTIONS,
} from '../../shared/constants.js';
import { templateToNpc, buildEncounter } from '../../shared/bestiary.js';
import '../styles/settings.css';
import '../styles/bestiary.css';

const ALLE = 'Alle';

function leereVorlage() {
  return {
    name: '',
    setting: SETTING_SUGGESTIONS[0],
    species: SPECIES_SUGGESTIONS.at(-1),
    combat_role: COMBAT_ROLE_SUGGESTIONS.at(-1),
    environment: ENVIRONMENT_SUGGESTIONS[0],
    occurrence: OCCURRENCE_SUGGESTIONS[0],
    tags: '',
    description: '',
    hp: 10,
    skills: {},
    attacks: [],
    specials: '',
    difficulty: 'Mittel',
  };
}

/**
 * Werte für die Eingabe-Vorschlagsliste: was schon vergeben ist, plus die
 * mitgelieferten Anregungen.
 */
function eingabeVorschlaege(vergeben, standard) {
  return [...new Set([...(vergeben || []).map((e) => e.wert), ...standard])]
    .sort((a, b) => a.localeCompare(b, 'de'));
}

/**
 * Werte für die Filterleiste: ausschliesslich das, was tatsächlich im
 * Bestiarium steht. Ein Filter für ein Setting ohne einen einzigen
 * Eintrag führt nur zu einer leeren Liste.
 */
function filterWerte(vergeben) {
  return (vergeben || []).map((e) => e.wert).sort((a, b) => a.localeCompare(b, 'de'));
}

export default function BestiaryDialog({ open, onClose, onInserted }) {
  const t = useT();
  const ipc = window?.electron?.ipc;

  const [vorlagen, setVorlagen] = useState([]);
  const [facetten, setFacetten] = useState({
    settings: [], species: [], combatRoles: [], environments: [], occurrences: [], tags: [],
  });
  // Eine Zustandsgrösse je Filterleiste. Alle greifen gleichzeitig.
  const [filter, setFilter] = useState({
    setting: ALLE, species: ALLE, combatRole: ALLE,
    environment: ALLE, occurrence: ALLE, tag: ALLE, difficulty: ALLE,
  });
  const setzeFilter = useCallback((feld, wert) => setFilter((f) => ({ ...f, [feld]: wert })), []);
  const [suche, setSuche] = useState('');
  const [auswahlId, setAuswahlId] = useState(null);
  const [entwurf, setEntwurf] = useState(null);
  const [speichert, setSpeichert] = useState(false);
  // Encounter-Korb: Vorlagen-ID -> Anzahl.
  const [korb, setKorb] = useState({});
  const [sicherungen, setSicherungen] = useState([]);
  const [sicherungenOffen, setSicherungenOffen] = useState(false);

  const laden = useCallback(async () => {
    if (!ipc?.invoke) return;
    const [liste, f] = await Promise.all([
      ipc.invoke('bestiary:list', { ...filter, suche }).catch(() => []),
      ipc.invoke('bestiary:facets').catch(() => null),
    ]);
    setVorlagen(Array.isArray(liste) ? liste : []);
    if (f) {
      setFacetten({
        settings: f.settings || [], species: f.species || [],
        combatRoles: f.combatRoles || [], environments: f.environments || [],
        occurrences: f.occurrences || [], tags: f.tags || [],
      });
    }
  }, [ipc, filter, suche]);

  useEffect(() => {
    if (!open) return undefined;
    let veraltet = false;
    // Tippen in der Suche soll nicht bei jedem Zeichen die DB anfassen.
    const timer = setTimeout(() => { if (!veraltet) void laden(); }, suche ? 200 : 0);
    return () => { veraltet = true; clearTimeout(timer); };
  }, [open, laden, suche]);

  useEffect(() => {
    if (!open) {
      setAuswahlId(null);
      setEntwurf(null);
      setSuche('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const beiTaste = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', beiTaste);
    return () => window.removeEventListener('keydown', beiTaste);
  }, [open, onClose]);

  // Filterleiste und Eingabefeld haben unterschiedliche Ansprüche.
  const settingOptionen = useMemo(
    () => eingabeVorschlaege(facetten.settings, SETTING_SUGGESTIONS), [facetten.settings]);
  const gattungOptionen = useMemo(
    () => eingabeVorschlaege(facetten.species, SPECIES_SUGGESTIONS), [facetten.species]);
  const rollenOptionen = useMemo(
    () => eingabeVorschlaege(facetten.combatRoles, COMBAT_ROLE_SUGGESTIONS), [facetten.combatRoles]);
  const umgebungOptionen = useMemo(
    () => eingabeVorschlaege(facetten.environments, ENVIRONMENT_SUGGESTIONS), [facetten.environments]);
  const auftretenOptionen = useMemo(
    () => eingabeVorschlaege(facetten.occurrences, OCCURRENCE_SUGGESTIONS), [facetten.occurrences]);

  const aendern = useCallback((patch) => setEntwurf((d) => ({ ...(d || {}), ...patch })), []);

  const waehlen = useCallback((vorlage) => {
    setAuswahlId(vorlage.id);
    setEntwurf({ ...vorlage });
  }, []);

  const handleNeu = useCallback(() => {
    setAuswahlId(null);
    // Die gerade eingestellten Filter vorbelegen: wer Fantasy-Orks
    // durchsieht, legt meist den nächsten Fantasy-Ork an.
    const vorbelegt = {};
    for (const [feld, spalte] of Object.entries({
      setting: 'setting', species: 'species', combatRole: 'combat_role',
      environment: 'environment', occurrence: 'occurrence',
    })) {
      if (filter[feld] !== ALLE) vorbelegt[spalte] = filter[feld];
    }
    setEntwurf({ ...leereVorlage(), ...vorbelegt });
  }, [filter]);

  const handleSpeichern = useCallback(async () => {
    if (!entwurf?.name?.trim() || !ipc?.invoke) return;
    setSpeichert(true);
    try {
      if (entwurf.id) {
        await ipc.invoke('bestiary:update', { id: entwurf.id, data: entwurf });
      } else {
        const id = await ipc.invoke('bestiary:create', entwurf);
        setAuswahlId(id);
        setEntwurf((d) => ({ ...d, id }));
      }
      await laden();
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
    } finally {
      setSpeichert(false);
    }
  }, [entwurf, ipc, laden, t]);

  const handleLoeschen = useCallback(async () => {
    if (!auswahlId || !ipc?.invoke) return;
    const ok = await confirmDialog({
      title: t('bestiaryDeleteTitle'),
      message: t('bestiaryDeleteConfirm', { name: entwurf?.name || '' }),
      confirmLabel: t('delete'),
      danger: true,
    });
    if (!ok) return;
    await ipc.invoke('bestiary:delete', auswahlId);
    setAuswahlId(null);
    setEntwurf(null);
    await laden();
  }, [auswahlId, entwurf, ipc, laden, t]);

  const ladeSicherungen = useCallback(async () => {
    if (!ipc?.invoke) return;
    const liste = await ipc.invoke('bestiary:backups').catch(() => []);
    setSicherungen(Array.isArray(liste) ? liste : []);
  }, [ipc]);

  const handleSichern = useCallback(async () => {
    const res = await ipc.invoke('bestiary:backupNow').catch(() => null);
    if (res?.ok) showToast(t('backupCreated', { path: res.path }), 'success');
    else showToast(t('errorPrefix', { message: res?.error || '' }), 'error');
    await ladeSicherungen();
  }, [ipc, ladeSicherungen, t]);

  const handleZurueckspielen = useCallback(async (sicherung) => {
    const ok = await confirmDialog({
      title: t('bestiaryRestoreTitle'),
      message: t('bestiaryRestoreConfirm', { name: new Date(sicherung.mtime).toLocaleString() }),
      confirmLabel: t('backupRestoreAction'),
      danger: true,
    });
    if (!ok) return;
    const res = await ipc.invoke('bestiary:restoreBackup', sicherung.path).catch(() => null);
    if (res?.ok) showToast(t('bestiaryRestored'), 'success');
    else showToast(t('errorPrefix', { message: res?.error || '' }), 'error');
    await Promise.all([laden(), ladeSicherungen()]);
  }, [ipc, laden, ladeSicherungen, t]);

  /** Vorlage als einzelnen Gegner in die laufende Kampagne übernehmen. */
  const handleEinsetzen = useCallback(async (vorlage) => {
    if (!ipc?.invoke) return;
    try {
      const npcId = await ipc.invoke('npcs:create', templateToNpc(vorlage));
      // Das Porträt der Vorlage übernehmen, sonst steht der Gegner ohne da.
      await ipc.invoke('portrait:copy', {
        fromType: 'template', fromId: vorlage.id, toType: 'npc', toId: npcId,
      }).catch(() => {});
      showToast(t('bestiaryInserted', { name: vorlage.name }), 'success');
      onInserted?.();
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
    }
  }, [ipc, onInserted, t]);

  const aendereKorb = useCallback((id, delta) => {
    setKorb((k) => {
      const neu = Math.max(0, (k[id] ?? 0) + delta);
      const kopie = { ...k };
      if (neu === 0) delete kopie[id]; else kopie[id] = neu;
      return kopie;
    });
  }, []);

  const korbGesamt = useMemo(
    () => Object.values(korb).reduce((a, b) => a + b, 0), [korb]);

  /**
   * Den ganzen Korb auf einmal anlegen und an den Kampf-Tracker
   * übergeben. Genau dafür gibt es Kampfrolle und Auftreten.
   */
  const handleEncounter = useCallback(async () => {
    if (!ipc?.invoke || korbGesamt === 0) return;
    const auswahl = Object.entries(korb)
      .map(([id, anzahl]) => ({ template: vorlagen.find((v) => String(v.id) === id), anzahl }))
      .filter((e) => e.template);

    try {
      const ids = [];
      // Je Gegner merken, aus welcher Vorlage er stammt — für das Bild.
      for (const eintrag of auswahl) {
        for (const gegner of buildEncounter([eintrag])) {
          const id = await ipc.invoke('npcs:create', gegner);
          ids.push(id);
          await ipc.invoke('portrait:copy', {
            fromType: 'template', fromId: eintrag.template.id, toType: 'npc', toId: id,
          }).catch(() => {});
        }
      }
      setKorb({});
      onInserted?.();
      showToast(t('encounterCreated', { n: ids.length }), 'success');
      // Der Kampf-Tracker hängt in App.jsx, nicht hier. Ein Event ist der
      // kürzeste Weg dorthin — das Muster nutzt die App schon für Undo.
      window.dispatchEvent(new CustomEvent('schirmwerk:encounter', { detail: { npcIds: ids } }));
      onClose?.();
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
    }
  }, [ipc, korb, korbGesamt, vorlagen, onInserted, onClose, t]);

  if (!open) return null;

  // Schlagworte liegen als ",fliegt,laut," in der Datenbank; im Feld soll
  // "fliegt, laut" stehen.
  const tagsText = String(entwurf?.tags ?? '').split(',').map((x) => x.trim()).filter(Boolean).join(', ');

  /**
   * Freies Textfeld mit Vorschlagsliste. Vier Merkmale funktionieren
   * gleich: eigene Werte erlaubt, Vorschläge als Starthilfe.
   */
  const vorschlagsFeld = (feld, titel, optionen) => (
    <div className="settings-field">
      <label className="settings-label" htmlFor={`tpl-${feld}`}>{titel}</label>
      <input
        id={`tpl-${feld}`}
        className="settings-input"
        list={`tpl-${feld}-liste`}
        value={entwurf?.[feld] ?? ''}
        onChange={(e) => aendern({ [feld]: e.target.value })}
      />
      <datalist id={`tpl-${feld}-liste`}>
        {optionen.map((o) => <option key={o} value={o} />)}
      </datalist>
    </div>
  );

  // Eine Leiste je Merkmal. Leere Leisten bleiben weg: eine Reihe, die
  // nur "Alle" anbietet, ist bloss Platzverbrauch.
  const filterZeile = (feld, titel, optionen) => {
    if (optionen.length === 0) return null;
    const wert = filter[feld];
    return (
      <div className="bestiary-filter-group" key={feld}>
        <span className="bestiary-filter-label">{titel}</span>
        <div className="bestiary-filter-chips">
          {[ALLE, ...optionen].map((o) => (
            <button
              key={o}
              type="button"
              className={`bestiary-chip ${wert === o ? 'is-active' : ''}`}
              onClick={() => setzeFilter(feld, o)}
            >
              {o === ALLE ? t('all') : o}
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div
      className="settings-overlay"
      role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div className="settings-dialog bestiary-dialog" role="dialog" aria-modal="true" aria-label={t('bestiaryTitle')}>
        <header className="settings-header">
          <div>
            <div className="settings-title">{t('bestiaryTitle')}</div>
            <div className="settings-subtitle">{t('bestiarySubtitle')}</div>
          </div>
          <button type="button" className="settings-close" onClick={onClose} aria-label={t('close')}>✕</button>
        </header>

        <div className="bestiary-body">
          <aside className="bestiary-sidebar">
            <div className="bestiary-toolbar">
              <input
                type="search"
                className="settings-input"
                value={suche}
                onChange={(e) => setSuche(e.target.value)}
                placeholder={t('bestiarySearchPlaceholder')}
                aria-label={t('bestiarySearchPlaceholder')}
              />
              <button type="button" className="settings-button settings-button--primary" onClick={handleNeu}>
                {t('bestiaryNew')}
              </button>
            </div>

            <div className="bestiary-filters">
              {filterZeile('setting', t('bestiarySetting'), filterWerte(facetten.settings))}
              {filterZeile('species', t('bestiarySpecies'), filterWerte(facetten.species))}
              {filterZeile('combatRole', t('bestiaryRole'), filterWerte(facetten.combatRoles))}
              {filterZeile('environment', t('bestiaryEnvironment'), filterWerte(facetten.environments))}
              {filterZeile('occurrence', t('bestiaryOccurrence'), filterWerte(facetten.occurrences))}
              {filterZeile('tag', t('bestiaryTags'), filterWerte(facetten.tags))}
              {filterZeile('difficulty', t('bestiaryDifficulty'), [...TEMPLATE_DIFFICULTIES])}
            </div>

            <div className="bestiary-count">{t('bestiaryCount', { n: vorlagen.length })}</div>

            {korbGesamt > 0 && (
              <div className="bestiary-basket">
                <span className="bestiary-basket-text">{t('encounterBasket', { n: korbGesamt })}</span>
                <button type="button" className="settings-button" onClick={() => setKorb({})}>
                  {t('encounterClear')}
                </button>
                <button
                  type="button"
                  className="settings-button settings-button--primary"
                  onClick={handleEncounter}
                  title={t('encounterCreateTitle')}
                >
                  {t('encounterCreate')}
                </button>
              </div>
            )}

            <div className="bestiary-list">
              {vorlagen.length === 0 ? (
                <div className="settings-help">{t('bestiaryEmpty')}</div>
              ) : vorlagen.map((v) => (
                <div key={v.id} className={`bestiary-item ${v.id === auswahlId ? 'is-selected' : ''}`}>
                  <button type="button" className="bestiary-item-main" onClick={() => waehlen(v)}>
                    <span className="bestiary-item-name">{v.name}</span>
                    <span className="bestiary-item-meta">
                      {[
                        v.species,
                        v.setting,
                        v.combat_role !== 'Unbestimmt' ? v.combat_role : null,
                        v.difficulty,
                        t('bestiaryHp', { n: v.hp }),
                      ].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                  <div className="bestiary-item-actions">
                    <div className="bestiary-count-stepper">
                      <button
                        type="button"
                        onClick={() => aendereKorb(String(v.id), -1)}
                        disabled={!korb[String(v.id)]}
                        aria-label={t('encounterLess', { name: v.name })}
                      >
                        −
                      </button>
                      <span className="bestiary-count-value">{korb[String(v.id)] ?? 0}</span>
                      <button
                        type="button"
                        onClick={() => aendereKorb(String(v.id), 1)}
                        aria-label={t('encounterMore', { name: v.name })}
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      className="settings-button settings-button--secondary bestiary-insert"
                      onClick={() => handleEinsetzen(v)}
                      title={t('bestiaryInsertTitle')}
                    >
                      {t('bestiaryInsert')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </aside>

          <div className="bestiary-detail">
            {!entwurf ? (
              <div className="settings-help">{t('bestiaryPick')}</div>
            ) : (
              <div className="settings-form">
                <div className="bestiary-kopf">
                  <PortraitPicker type="template" id={entwurf.id ?? null} name={entwurf.name} />
                  <div className="bestiary-kopf-felder">
                <div className="settings-field">
                  <label className="settings-label" htmlFor="tpl-name">{t('nameRequiredLabel')}</label>
                  <input
                    id="tpl-name"
                    className="settings-input"
                    value={entwurf.name}
                    onChange={(e) => aendern({ name: e.target.value })}
                  />
                </div>

                <div className="settings-row">
                  {vorschlagsFeld('setting', t('bestiarySetting'), settingOptionen)}
                  {vorschlagsFeld('species', t('bestiarySpecies'), gattungOptionen)}
                </div>
                  </div>
                </div>

                <div className="settings-row">
                  {vorschlagsFeld('combat_role', t('bestiaryRole'), rollenOptionen)}
                  {vorschlagsFeld('environment', t('bestiaryEnvironment'), umgebungOptionen)}
                </div>

                <div className="settings-row">
                  {vorschlagsFeld('occurrence', t('bestiaryOccurrence'), auftretenOptionen)}
                  <div className="settings-field">
                    <label className="settings-label" htmlFor="tpl-tags">{t('bestiaryTags')}</label>
                    <input
                      id="tpl-tags"
                      className="settings-input"
                      value={tagsText}
                      onChange={(e) => aendern({ tags: e.target.value })}
                      placeholder={t('bestiaryTagsPlaceholder')}
                    />
                    <div className="settings-help">{t('bestiaryTagsHint')}</div>
                  </div>
                </div>

                <div className="settings-row">
                  <div className="settings-field">
                    <label className="settings-label" htmlFor="tpl-difficulty">{t('bestiaryDifficulty')}</label>
                    <select
                      id="tpl-difficulty"
                      className="settings-input"
                      value={entwurf.difficulty}
                      onChange={(e) => aendern({ difficulty: e.target.value })}
                    >
                      {TEMPLATE_DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                  <div className="settings-field">
                    <label className="settings-label" htmlFor="tpl-hp">{t('bestiaryHpLabel')}</label>
                    <input
                      id="tpl-hp"
                      type="number"
                      min={1}
                      className="settings-input"
                      value={entwurf.hp}
                      onChange={(e) => aendern({ hp: Math.max(1, Number(e.target.value) || 1) })}
                    />
                  </div>
                </div>

                <div className="settings-field">
                  <label className="settings-label" htmlFor="tpl-description">{t('npcDescription')}</label>
                  <textarea
                    id="tpl-description"
                    className="settings-input"
                    rows={3}
                    value={entwurf.description}
                    onChange={(e) => aendern({ description: e.target.value })}
                  />
                </div>

                <div className="settings-field">
                  <label className="settings-label" htmlFor="tpl-specials">{t('specials')}</label>
                  <textarea
                    id="tpl-specials"
                    className="settings-input"
                    rows={3}
                    value={entwurf.specials}
                    onChange={(e) => aendern({ specials: e.target.value })}
                  />
                </div>

                <div className="settings-actions">
                  {entwurf.id && (
                    <button type="button" className="settings-button settings-button--danger" onClick={handleLoeschen}>
                      {t('delete')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="settings-button settings-button--primary"
                    onClick={handleSpeichern}
                    disabled={speichert || !entwurf.name?.trim()}
                  >
                    {speichert ? t('saving') : t('save')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <footer className="settings-footer bestiary-footer">
          <span className="settings-help">{t('bestiaryGlobalHint')}</span>
          <div className="bestiary-footer-actions">
            <button
              type="button"
              className="settings-button"
              onClick={() => { setSicherungenOffen((v) => !v); void ladeSicherungen(); }}
            >
              {t('bestiaryBackups')}
            </button>
            <button type="button" className="settings-button" onClick={onClose}>{t('close')}</button>
          </div>
        </footer>

        {sicherungenOffen && (
          <div className="bestiary-backups">
            <div className="bestiary-backups-head">
              <span className="settings-help">{t('bestiaryBackupsHint')}</span>
              <button type="button" className="settings-button settings-button--secondary" onClick={handleSichern}>
                {t('backupNow')}
              </button>
            </div>
            {sicherungen.length === 0 ? (
              <div className="settings-help">{t('backupsNone')}</div>
            ) : (
              <div className="bestiary-backups-list">
                {sicherungen.map((b) => (
                  <div key={b.path} className="bestiary-backup-item">
                    <span>{new Date(b.mtime).toLocaleString()}</span>
                    <button
                      type="button"
                      className="settings-button settings-button--danger"
                      onClick={() => handleZurueckspielen(b)}
                    >
                      {t('backupRestoreAction')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
