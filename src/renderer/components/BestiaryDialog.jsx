// Bestiarium: Gegner-Vorlagen über alle Kampagnen hinweg.
//
// Zwei unabhängige Merkmale filtern die Liste — das Setting (Fantasy,
// Endzeit, …) und die Gattung (Mensch, Ork, Tier, …). Beide sind freier
// Text mit Vorschlägen; die Filterleisten bauen sich aus den tatsächlich
// vergebenen Werten auf, damit eigene Welten und Völker möglich sind.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { confirmDialog } from './ConfirmDialog.jsx';
import { showToast } from '../hooks/useToast.js';
import {
  TEMPLATE_DIFFICULTIES, SETTING_SUGGESTIONS, SPECIES_SUGGESTIONS,
} from '../../shared/constants.js';
import { templateToNpc } from '../../shared/bestiary.js';
import '../styles/settings.css';
import '../styles/bestiary.css';

const ALLE = 'Alle';

function leereVorlage() {
  return {
    name: '',
    setting: SETTING_SUGGESTIONS[0],
    species: SPECIES_SUGGESTIONS.at(-1),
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
  return [...new Set([...vergeben.map((e) => e.wert), ...standard])].sort((a, b) => a.localeCompare(b, 'de'));
}

/**
 * Werte für die Filterleiste: ausschliesslich das, was tatsächlich im
 * Bestiarium steht. Ein Filter für ein Setting ohne einen einzigen
 * Eintrag führt nur zu einer leeren Liste.
 */
function filterWerte(vergeben) {
  return vergeben.map((e) => e.wert).sort((a, b) => a.localeCompare(b, 'de'));
}

export default function BestiaryDialog({ open, onClose, onInserted }) {
  const t = useT();
  const ipc = window?.electron?.ipc;

  const [vorlagen, setVorlagen] = useState([]);
  const [settings, setSettings] = useState([]);
  const [gattungen, setGattungen] = useState([]);
  const [filterSetting, setFilterSetting] = useState(ALLE);
  const [filterSpecies, setFilterSpecies] = useState(ALLE);
  const [filterDifficulty, setFilterDifficulty] = useState(ALLE);
  const [suche, setSuche] = useState('');
  const [auswahlId, setAuswahlId] = useState(null);
  const [entwurf, setEntwurf] = useState(null);
  const [speichert, setSpeichert] = useState(false);

  const laden = useCallback(async () => {
    if (!ipc?.invoke) return;
    const [liste, facetten] = await Promise.all([
      ipc.invoke('bestiary:list', {
        setting: filterSetting, species: filterSpecies,
        difficulty: filterDifficulty, suche,
      }).catch(() => []),
      ipc.invoke('bestiary:facets').catch(() => ({ settings: [], species: [] })),
    ]);
    setVorlagen(Array.isArray(liste) ? liste : []);
    setSettings((facetten?.settings || []).map((e) => ({ wert: e.setting, anzahl: e.anzahl })));
    setGattungen((facetten?.species || []).map((e) => ({ wert: e.species, anzahl: e.anzahl })));
  }, [ipc, filterSetting, filterSpecies, filterDifficulty, suche]);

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
  const settingFilter = useMemo(() => filterWerte(settings), [settings]);
  const gattungFilter = useMemo(() => filterWerte(gattungen), [gattungen]);
  const settingOptionen = useMemo(() => eingabeVorschlaege(settings, SETTING_SUGGESTIONS), [settings]);
  const gattungOptionen = useMemo(() => eingabeVorschlaege(gattungen, SPECIES_SUGGESTIONS), [gattungen]);

  const aendern = useCallback((patch) => setEntwurf((d) => ({ ...(d || {}), ...patch })), []);

  const waehlen = useCallback((vorlage) => {
    setAuswahlId(vorlage.id);
    setEntwurf({ ...vorlage });
  }, []);

  const handleNeu = useCallback(() => {
    setAuswahlId(null);
    // Die gerade eingestellten Filter vorbelegen: wer Fantasy-Orks
    // durchsieht, legt meist den nächsten Fantasy-Ork an.
    setEntwurf({
      ...leereVorlage(),
      ...(filterSetting !== ALLE ? { setting: filterSetting } : {}),
      ...(filterSpecies !== ALLE ? { species: filterSpecies } : {}),
    });
  }, [filterSetting, filterSpecies]);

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

  /** Vorlage als Gegner in die laufende Kampagne übernehmen. */
  const handleEinsetzen = useCallback(async (vorlage) => {
    if (!ipc?.invoke) return;
    try {
      await ipc.invoke('npcs:create', templateToNpc(vorlage));
      showToast(t('bestiaryInserted', { name: vorlage.name }), 'success');
      onInserted?.();
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
    }
  }, [ipc, onInserted, t]);

  if (!open) return null;

  const filterZeile = (titel, wert, setzen, optionen) => (
    <div className="bestiary-filter-group">
      <span className="bestiary-filter-label">{titel}</span>
      <div className="bestiary-filter-chips">
        {[ALLE, ...optionen].map((o) => (
          <button
            key={o}
            type="button"
            className={`bestiary-chip ${wert === o ? 'is-active' : ''}`}
            onClick={() => setzen(o)}
          >
            {o === ALLE ? t('all') : o}
          </button>
        ))}
      </div>
    </div>
  );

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
              {filterZeile(t('bestiarySetting'), filterSetting, setFilterSetting, settingFilter)}
              {filterZeile(t('bestiarySpecies'), filterSpecies, setFilterSpecies, gattungFilter)}
              {filterZeile(t('bestiaryDifficulty'), filterDifficulty, setFilterDifficulty, [...TEMPLATE_DIFFICULTIES])}
            </div>

            <div className="bestiary-count">{t('bestiaryCount', { n: vorlagen.length })}</div>

            <div className="bestiary-list">
              {vorlagen.length === 0 ? (
                <div className="settings-help">{t('bestiaryEmpty')}</div>
              ) : vorlagen.map((v) => (
                <div key={v.id} className={`bestiary-item ${v.id === auswahlId ? 'is-selected' : ''}`}>
                  <button type="button" className="bestiary-item-main" onClick={() => waehlen(v)}>
                    <span className="bestiary-item-name">{v.name}</span>
                    <span className="bestiary-item-meta">
                      {v.species} · {v.setting} · {v.difficulty} · {t('bestiaryHp', { n: v.hp })}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="settings-button settings-button--secondary bestiary-insert"
                    onClick={() => handleEinsetzen(v)}
                    title={t('bestiaryInsertTitle')}
                  >
                    {t('bestiaryInsert')}
                  </button>
                </div>
              ))}
            </div>
          </aside>

          <div className="bestiary-detail">
            {!entwurf ? (
              <div className="settings-help">{t('bestiaryPick')}</div>
            ) : (
              <div className="settings-form">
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
                  <div className="settings-field">
                    <label className="settings-label" htmlFor="tpl-setting">{t('bestiarySetting')}</label>
                    {/* Freier Text mit Vorschlagsliste: eigene Welten sollen
                        möglich sein, ohne dass man sie im Code einträgt. */}
                    <input
                      id="tpl-setting"
                      className="settings-input"
                      list="tpl-setting-liste"
                      value={entwurf.setting}
                      onChange={(e) => aendern({ setting: e.target.value })}
                    />
                    <datalist id="tpl-setting-liste">
                      {settingOptionen.map((o) => <option key={o} value={o} />)}
                    </datalist>
                  </div>
                  <div className="settings-field">
                    <label className="settings-label" htmlFor="tpl-species">{t('bestiarySpecies')}</label>
                    <input
                      id="tpl-species"
                      className="settings-input"
                      list="tpl-species-liste"
                      value={entwurf.species}
                      onChange={(e) => aendern({ species: e.target.value })}
                    />
                    <datalist id="tpl-species-liste">
                      {gattungOptionen.map((o) => <option key={o} value={o} />)}
                    </datalist>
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

        <footer className="settings-footer">
          <span className="settings-help">{t('bestiaryGlobalHint')}</span>
          <button type="button" className="settings-button" onClick={onClose}>{t('close')}</button>
        </footer>
      </div>
    </div>
  );
}
