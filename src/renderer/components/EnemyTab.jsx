import React, { memo, useState, useCallback, useEffect, useRef } from 'react';
import BeziehungenFeld from './BeziehungenFeld.jsx';
import BekanntSchalter from './BekanntSchalter.jsx';
import { nurGeaendert, fuehreZusammen } from '../utils/nurGeaendert.js';
import { leseBeziehungen } from '../../shared/beziehungsnetz.js';
import { useT } from '../hooks/useT.js';
import { useSprungziel } from '../hooks/useSprungziel.js';
import { useNpcs } from '../hooks/useDatabase.js';
import { confirmDialog, promptDialog } from './ConfirmDialog.jsx';
import BestiaryDialog from './BestiaryDialog.jsx';
import PortraitPicker from './PortraitPicker.jsx';
import PinKnopf from './PinKnopf.jsx';
import VerlaufKnopf from './VerlaufKnopf.jsx';
import { showToast, zeigeFehler } from '../hooks/useToast.js';
import { useAutoSave } from '../hooks/useAutoSave.js';
import { npcToTemplate } from '../../shared/bestiary.js';
import { NPC_CATEGORY, NPC_CATEGORIES, NPC_DISPOSITION, NPC_DISPOSITIONS } from '../../shared/constants.js';
import { enumKey } from '../../shared/uiStrings.js';
import '../styles/enemies.css';

const ALL = 'Alle';
const CATEGORY_FILTERS = [ALL, ...NPC_CATEGORIES];
const DISPOSITION_FILTERS = [ALL, ...NPC_DISPOSITIONS];

const EMPTY_NPC = {
  name: '',
  role: '',
  description: '',
  motivation: '',
  disposition: NPC_DISPOSITION.NEUTRAL,
  faction: '',
  category: NPC_CATEGORY.STORY,
  hp_current: 0,
  hp_max: 0,
  skills: {},
  attacks: [],
  specials: '',
  location_id: null,
  notes: '',
  relationships: [],
  bekannt: 0,
};

const CATEGORY_CLASS = {
  [NPC_CATEGORY.STORY]: 'category-story',
  [NPC_CATEGORY.ENEMY]: 'category-gegner',
  [NPC_CATEGORY.EXTRA]: 'category-statist',
};

function dispositionClass(d) {
  return d ? `disposition-${d.toLowerCase()}` : '';
}

function categoryClass(c) {
  return CATEGORY_CLASS[c] || '';
}

function parseSkills(raw) {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return raw;
}

function parseAttacks(raw) {
  if (!raw) return [];
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return Array.isArray(raw) ? raw : [];
}

function baueForm(initial) {
  const base = { ...EMPTY_NPC, ...initial };
  return {
    ...base,
    skills: parseSkills(base.skills),
    attacks: parseAttacks(base.attacks),
    relationships: leseBeziehungen(base.relationships),
  };
}

function NpcSheet({ initial, onBack, onSave, onDelete, isNew }) {
  const t = useT();
  const [form, setForm] = useState(() => baueForm(initial));
  // Mögliche Gegenüber für Beziehungen.
  const [beziehungsZiele, setBeziehungsZiele] = useState({ characters: [], npcs: [], factions: [], locations: [] });
  useEffect(() => {
    const ipc = window?.electron?.ipc;
    if (!ipc?.invoke) return;
    const hole = (k) => ipc.invoke(k).then((l) => (Array.isArray(l) ? l : [])).catch(() => []);
    Promise.all(['characters:getAll', 'npcs:getAll', 'factions:getAll', 'locations:getAll'].map(hole))
      .then(([characters, npcs, factions, locations]) => setBeziehungsZiele({ characters, npcs, factions, locations }));
  }, []);


  const [newSkillName, setNewSkillName] = useState('');
  const [newAttackName, setNewAttackName] = useState('');
  const [newAttackFormula, setNewAttackFormula] = useState('');

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saveError, setSaveError] = useState(null);

  // Auto-Save wie in den übrigen Editoren: vorher verwarf ein Tab-Wechsel
  // alles Ungespeicherte. Der Abgleich mit dem zuletzt gespeicherten Stand
  // verhindert, dass nach "Speichern" ein zweites Mal geschrieben wird.
  // Ausgangsstand ist der geöffnete NSC (der Bogen wird je NSC neu
  // aufgebaut, siehe key unten).
  // Nur geänderte Felder schreiben (siehe utils/nurGeaendert.js); die ID
  // immer mit, damit der Datensatz feststeht.
  const gespeichert = useRef(form);
  useAutoSave(form, async (f) => {
    if (isNew || !f?.id || !String(f.name ?? '').trim()) return;
    const patch = nurGeaendert(f, gespeichert.current);
    if (Object.keys(patch).length === 0) return;
    try {
      await onSave({ ...patch, id: f.id });
      gespeichert.current = f;
    } catch (err) { zeigeFehler(err); }
  }, { enabled: !isNew });

  // Von aussen geändert (KI im Chat, Undo, Kampf): übernehmen, ohne
  // laufende Eingaben zu verwerfen.
  const aussen = isNew ? null : baueForm(initial);
  const aussenJson = aussen && JSON.stringify(aussen);
  useEffect(() => {
    if (!aussen || aussenJson === JSON.stringify(gespeichert.current)) return;
    const alt = gespeichert.current;
    gespeichert.current = aussen;
    setForm((f) => fuehreZusammen(f, alt, aussen));
  }, [aussenJson]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = useCallback((key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
  }, []);

  const stepHp = useCallback((key, delta) => {
    setForm((f) => ({
      ...f,
      [key]: Math.max(0, (f[key] || 0) + delta),
    }));
  }, []);

  const updateSkillValue = useCallback((skillName, value) => {
    const num = Math.max(0, Math.min(100, parseInt(value, 10) || 0));
    setForm((f) => ({
      ...f,
      skills: { ...f.skills, [skillName]: num },
    }));
  }, []);

  const removeSkill = useCallback((skillName) => {
    setForm((f) => {
      const next = { ...f.skills };
      delete next[skillName];
      return { ...f, skills: next };
    });
  }, []);

  const addSkill = useCallback(() => {
    const name = newSkillName.trim();
    if (!name) return;
    setForm((f) => ({
      ...f,
      skills: { ...f.skills, [name]: 0 },
    }));
    setNewSkillName('');
  }, [newSkillName]);

  const updateAttack = useCallback((index, key, value) => {
    setForm((f) => {
      const next = f.attacks.map((a, i) => (i === index ? { ...a, [key]: value } : a));
      return { ...f, attacks: next };
    });
  }, []);

  const removeAttack = useCallback((index) => {
    setForm((f) => ({
      ...f,
      attacks: f.attacks.filter((_, i) => i !== index),
    }));
  }, []);

  const addAttack = useCallback(() => {
    const name = newAttackName.trim();
    const formula = newAttackFormula.trim();
    if (!name) return;
    setForm((f) => ({
      ...f,
      attacks: [...f.attacks, { name, formula }],
    }));
    setNewAttackName('');
    setNewAttackFormula('');
  }, [newAttackName, newAttackFormula]);

  const handleSave = useCallback(async () => {
    if (!form.name.trim()) {
      setSaveError(t('nameRequiredError'));
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      if (isNew) {
        await onSave(form);
      } else {
        const patch = nurGeaendert(form, gespeichert.current);
        if (Object.keys(patch).length > 0) await onSave({ ...patch, id: form.id });
      }
      gespeichert.current = form;
    } catch (e) {
      setSaveError(e.message || t('errSave'));
    } finally {
      setSaving(false);
    }
  }, [form, onSave, t, isNew]);

  const handleDelete = useCallback(async () => {
    const ok = await confirmDialog({
      title: t('dialogDeleteNPC'),
      message: t('dialogDeleteNPCMsg', { name: form.name || t('unnamed') }),
      confirmLabel: t('delete'),
      danger: true,
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await onDelete();
    } catch (e) {
      setSaveError(e.message || t('errDelete'));
      setDeleting(false);
    }
  }, [form.name, onDelete, t]);

  const skillEntries = Object.entries(form.skills);

  return (
    <div className="npc-sheet-wrap">
      <div className="npc-sheet">
        <div className="npc-sheet-topbar">
          <div className="npc-sheet-topbar-left">
            <button className="npc-back-btn" onClick={onBack}>
              &larr; {t('back')}
            </button>
            <span className="npc-sheet-title">
              {isNew ? t('npcNew') : form.name || t('unnamed')}
            </span>
          </div>
          <div className="npc-sheet-topbar-right">
            {!isNew && <PinKnopf type="npcs" id={form.id} className="npc-btn" />}
            {!isNew && <VerlaufKnopf table="npcs" id={form.id} className="npc-btn" />}
            {!isNew && (
              <button
                className="npc-btn npc-btn--danger"
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? t('deleting') : t('delete')}
              </button>
            )}
            <button
              className="npc-btn npc-btn--primary"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? t('saving') : t('save')}
            </button>
          </div>
        </div>

        {saveError && <div className="npc-error-banner">{saveError}</div>}

        <div className="npc-sheet-section">
          <div className="npc-sheet-section-title">{t('npcSectionBasics')}</div>
          <BekanntSchalter wert={form.bekannt} onChange={(bekannt) => set('bekannt', bekannt)} />

          <div className="npc-sheet-basics">
          <PortraitPicker type="npc" id={form.id} name={form.name} />
          <div className="npc-sheet-basics-felder">
          <div className="npc-form-row--2col">
            <div className="npc-field">
              <label className="npc-field-label">{t('nameRequiredLabel')}</label>
              <input
                className="npc-input"
                type="text"
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                placeholder={t('placeholderNPC')}
                required
              />
            </div>
            <div className="npc-field">
              <label className="npc-field-label">{t('npcRoleLabel')}</label>
              <input
                className="npc-input"
                type="text"
                value={form.role}
                onChange={(e) => set('role', e.target.value)}
                placeholder={t('placeholderNPCRole')}
              />
            </div>
          </div>

          <div className="npc-form-row--3col">
            <div className="npc-field">
              <label className="npc-field-label">{t('category')}</label>
              <select
                className="npc-select"
                value={form.category}
                onChange={(e) => set('category', e.target.value)}
              >
                {NPC_CATEGORIES.map((c) => <option key={c} value={c}>{t(enumKey(c))}</option>)}
              </select>
            </div>
            <div className="npc-field">
              <label className="npc-field-label">{t('dispositionLabel')}</label>
              <select
                className="npc-select"
                value={form.disposition}
                onChange={(e) => set('disposition', e.target.value)}
              >
                {NPC_DISPOSITIONS.map((d) => <option key={d} value={d}>{t(enumKey(d))}</option>)}
              </select>
            </div>
            <div className="npc-field">
              <label className="npc-field-label">{t('npcFaction')}</label>
              <input
                className="npc-input"
                type="text"
                value={form.faction}
                onChange={(e) => set('faction', e.target.value)}
                placeholder={t('placeholderNPCFaction')}
              />
            </div>
          </div>

          <div className="npc-field">
            <label className="npc-field-label">{t('npcDescription')}</label>
            <textarea
              className="npc-textarea"
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
              placeholder={t('placeholderNPCAussehen')}
              rows={3}
            />
          </div>

          <div className="npc-field">
            <label className="npc-field-label">{t('motivation')}</label>
            <textarea
              className="npc-textarea"
              value={form.motivation}
              onChange={(e) => set('motivation', e.target.value)}
              placeholder={t('placeholderNPMotivation')}
              rows={2}
            />
          </div>
          </div>
          </div>
        </div>

        <div className="npc-sheet-section">
          <div className="npc-sheet-section-title">{t('lifePoints')}</div>
          <div className="npc-hp-controls">
            <div className="npc-hp-group">
              <div className="npc-hp-label">{t('current')}</div>
              <div className="npc-hp-stepper">
                <button
                  className="npc-hp-btn"
                  onClick={() => stepHp('hp_current', -1)}
                  aria-label={t('hpDecrease')}
                >
                  &minus;
                </button>
                <input
                  className="npc-hp-value"
                  type="number"
                  min="0"
                  value={form.hp_current}
                  onChange={(e) =>
                    set('hp_current', Math.max(0, parseInt(e.target.value, 10) || 0))
                  }
                />
                <button
                  className="npc-hp-btn"
                  onClick={() => stepHp('hp_current', 1)}
                  aria-label={t('hpIncrease')}
                >
                  +
                </button>
              </div>
            </div>

            <div className="npc-hp-sep">/</div>

            <div className="npc-hp-group">
              <div className="npc-hp-label">{t('maximum')}</div>
              <div className="npc-hp-stepper">
                <button
                  className="npc-hp-btn"
                  onClick={() => stepHp('hp_max', -1)}
                  aria-label={t('maxHpDecrease')}
                >
                  &minus;
                </button>
                <input
                  className="npc-hp-value"
                  type="number"
                  min="0"
                  value={form.hp_max}
                  onChange={(e) =>
                    set('hp_max', Math.max(0, parseInt(e.target.value, 10) || 0))
                  }
                />
                <button
                  className="npc-hp-btn"
                  onClick={() => stepHp('hp_max', 1)}
                  aria-label={t('maxHpIncrease')}
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="npc-sheet-section">
          <div className="npc-sheet-section-title">{t('skills')}</div>

          {skillEntries.length === 0 && (
            <div className="npc-list-empty">{t('npcNoSkills')}</div>
          )}

          {skillEntries.map(([skillName, val]) => (
            <div key={skillName} className="npc-skill-row">
              <span className="npc-skill-name">{skillName}</span>
              <input
                className="npc-skill-value"
                type="number"
                min="0"
                max="100"
                value={val}
                onChange={(e) => updateSkillValue(skillName, e.target.value)}
              />
              <button
                className="npc-btn npc-btn--icon"
                onClick={() => removeSkill(skillName)}
                title={t('skillRemove')}
              >
                &times;
              </button>
            </div>
          ))}

          <div className="npc-add-row">
            <input
              className="npc-input"
              type="text"
              value={newSkillName}
              onChange={(e) => setNewSkillName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') addSkill(); }}
              placeholder={t('placeholderSkillNew')}
            />
            <button className="npc-btn" onClick={addSkill}>
              {t('skillAddShort')}
            </button>
          </div>
        </div>

        <div className="npc-sheet-section">
          <div className="npc-sheet-section-title">{t('npcAttacks')}</div>

          {form.attacks.length === 0 && (
            <div className="npc-list-empty">{t('npcNoAttacks')}</div>
          )}

          {form.attacks.map((atk, i) => (
            <div key={i} className="npc-attack-row">
              <input
                className="npc-input npc-attack-name"
                type="text"
                value={atk.name}
                onChange={(e) => updateAttack(i, 'name', e.target.value)}
                placeholder={t('placeholderAttackName')}
              />
              <input
                className="npc-input npc-attack-formula"
                type="text"
                value={atk.formula}
                onChange={(e) => updateAttack(i, 'formula', e.target.value)}
                placeholder={t('placeholderAttackFormula')}
              />
              <button
                className="npc-btn npc-btn--icon"
                onClick={() => removeAttack(i)}
                title={t('attackRemove')}
              >
                &times;
              </button>
            </div>
          ))}

          <div className="npc-add-row">
            <input
              className="npc-input npc-attack-name"
              type="text"
              value={newAttackName}
              onChange={(e) => setNewAttackName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') addAttack(); }}
              placeholder={t('placeholderAttackNameOptional')}
            />
            <input
              className="npc-input npc-attack-formula"
              type="text"
              value={newAttackFormula}
              onChange={(e) => setNewAttackFormula(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') addAttack(); }}
              placeholder={t('placeholderAttackFormulaOptional')}
            />
            <button className="npc-btn" onClick={addAttack}>
              {t('attackAdd')}
            </button>
          </div>
        </div>

        {/* Besonderheiten & Notizen */}
        <div className="npc-sheet-section">
          <div className="npc-sheet-section-title">{t('npcSpecialsLabel')}</div>
          <div className="npc-field">
            <textarea
              className="npc-textarea"
              value={form.specials}
              onChange={(e) => set('specials', e.target.value)}
              placeholder={t('placeholderNPCSpecials')}
              rows={3}
            />
          </div>
        </div>

        <div className="npc-sheet-section">
          <div className="npc-sheet-section-title">{t('charRelations')}</div>
          <BeziehungenFeld
            beziehungen={form.relationships}
            onChange={(liste) => set('relationships', liste)}
            ziele={beziehungsZiele}
            eigenerTyp="npc"
            eigeneId={form.id}
          />
        </div>

        <div className="npc-sheet-section">
          <div className="npc-sheet-section-title">{t('notes')}</div>
          <div className="npc-field">
            <textarea
              className="npc-textarea"
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
              placeholder={t('placeholderNPCNotes')}
              rows={3}
            />
          </div>
        </div>

        {/* Bottom action bar */}
        <div className="npc-sheet-topbar" style={{ paddingTop: 'var(--space-md)', paddingBottom: 0, borderBottom: 'none', borderTop: '1px solid var(--color-border-subtle)' }}>
          <div className="npc-sheet-topbar-left">
            <button className="npc-back-btn" onClick={onBack}>
              &larr; {t('back')}
            </button>
          </div>
          <div className="npc-sheet-topbar-right">
            {!isNew && (
              <button
                className="npc-btn npc-btn--danger"
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? t('deleting') : t('delete')}
              </button>
            )}
            <button
              className="npc-btn npc-btn--primary"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? t('saving') : t('save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const NpcListItem = memo(function NpcListItem({ npc, onClick, onSaveTemplate }) {
  const t = useT();
  return (
    <div className="npc-list-item" onClick={onClick} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); }}>
      <div className="npc-list-info">
        <div className="npc-list-name">{npc.name || t('unnamed')}</div>
        {npc.role && <div className="npc-list-role">{npc.role}</div>}
      </div>
      <div className="npc-list-meta">
        <span className={`npc-badge ${categoryClass(npc.category)}`}>
          {npc.category ? t(enumKey(npc.category)) : 'NPC'}
        </span>
        <span className={`npc-badge ${dispositionClass(npc.disposition)}`}>
          {npc.disposition ? t(enumKey(npc.disposition)) : t('dispUnbekannt')}
        </span>
        <span className="npc-list-hp">
          LP <span>{npc.hp_current ?? 0}</span>&thinsp;/&thinsp;{npc.hp_max ?? 0}
        </span>
        <button
          type="button"
          className="npc-list-template-btn"
          onClick={(e) => { e.stopPropagation(); onSaveTemplate?.(npc); }}
          title={t('bestiarySaveTitle')}
        >
          {t('bestiarySaveShort')}
        </button>
      </div>
    </div>
  );
});

export default function EnemyTab({ sprungziel = null, onSprungzielErledigt } = {}) {
  const t = useT();
  const { npcs, loading, error, reload, createNpc, updateNpc, deleteNpc } = useNpcs();

  // Auf Undo-Event reagieren: Daten neu laden
  useEffect(() => {
    const handler = () => reload();
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [reload]);

  const [view, setView] = useState('list');
  const [selectedNpc, setSelectedNpc] = useState(null);
  const [isNew, setIsNew] = useState(false);

  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState(ALL);
  const [filterDisposition, setFilterDisposition] = useState(ALL);
  const [bestiaryOpen, setBestiaryOpen] = useState(false);

  // Gegner ins globale Bestiarium übernehmen. Setting und Gattung werden
  // gefragt, weil sie am NPC keine Entsprechung haben — der Rest kommt
  // aus dem Gegner selbst.
  const handleAlsVorlage = useCallback(async (npc) => {
    const setting = await promptDialog({
      title: t('bestiarySaveTitle'),
      label: t('bestiarySettingPrompt', { name: npc.name }),
      confirmLabel: t('continue'),
      defaultValue: 'Fantasy',
    });
    if (!setting?.trim()) return;
    const species = await promptDialog({
      title: t('bestiarySaveTitle'),
      label: t('bestiarySpeciesPrompt'),
      confirmLabel: t('save'),
      defaultValue: 'Mensch',
    });
    if (!species?.trim()) return;
    try {
      await window.electron.ipc.invoke(
        'bestiary:create',
        npcToTemplate(npc, { setting: setting.trim(), species: species.trim() }),
      );
      showToast(t('bestiarySaved', { name: npc.name }), 'success');
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
    }
  }, [t]);

  const openNpc = useCallback((npc) => {
    setSelectedNpc(npc);
    setIsNew(false);
    setView('sheet');
  }, []);
  useSprungziel(sprungziel, 'npcs', npcs, openNpc, onSprungzielErledigt);
  // Vorlagen liegen im Bestiarium, das seine Daten selbst lädt.
  useSprungziel(sprungziel, 'enemy_templates', null, () => setBestiaryOpen(true), onSprungzielErledigt);

  const openNew = useCallback(() => {
    setSelectedNpc(null);
    setIsNew(true);
    setView('sheet');
  }, []);

  const goBack = useCallback(() => {
    setView('list');
    setSelectedNpc(null);
    setIsNew(false);
  }, []);

  const handleSave = useCallback(
    async (formData) => {
      // skills und attacks als JSON-Strings ablegen
      // Beim Update kommen nur die geänderten Felder (NpcSheet).
      const payload = { ...formData };
      if (payload.skills && typeof payload.skills === 'object') payload.skills = JSON.stringify(payload.skills);
      if (Array.isArray(payload.attacks)) payload.attacks = JSON.stringify(payload.attacks);

      // createNpc/updateNpc laden über useNpcs bereits neu — ein reload()
      // hier liess die Liste bei jedem Speichern zweimal durchlaufen.
      if (isNew) {
        const id = await createNpc(payload);
        setIsNew(false);
        setSelectedNpc((prev) => (prev ? prev : { ...formData, id }));
      } else {
        // Die ID aus dem Formular: ein Auto-Save beim Wechsel zu einem
        // anderen NSC darf nie dessen Datensatz treffen.
        await updateNpc(formData.id ?? selectedNpc.id, payload);
      }
    },
    [isNew, selectedNpc, createNpc, updateNpc]
  );

  const handleDelete = useCallback(async () => {
    if (!selectedNpc) return;
    await deleteNpc(selectedNpc.id);
    goBack();
  }, [selectedNpc, deleteNpc, goBack]);

  const filtered = npcs.filter((npc) => {
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      (npc.name || '').toLowerCase().includes(q) ||
      (npc.role || '').toLowerCase().includes(q);
    const matchCategory =
      filterCategory === ALL || npc.category === filterCategory;
    const matchDisposition =
      filterDisposition === ALL || npc.disposition === filterDisposition;
    return matchSearch && matchCategory && matchDisposition;
  });

  if (view === 'sheet') {
    return (
      <section className="npc-layout">
        {error && <div className="npc-error-banner">{t('errPrefix', { msg: error })}</div>}
        <NpcSheet
          key={isNew ? '__new__' : selectedNpc?.id}
          // Der aktuelle Stand aus der Liste, damit KI- und Undo-Änderungen ankommen.
          initial={isNew ? EMPTY_NPC : (npcs.find((n) => n.id === selectedNpc?.id) ?? selectedNpc)}
          onBack={goBack}
          onSave={handleSave}
          onDelete={handleDelete}
          isNew={isNew}
        />
      </section>
    );
  }

  return (
    <section className="npc-layout">
      <div className="npc-filter-bar">
        <input
          className="npc-search-input"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('placeholderNPCSearch')}
        />

        <div className="npc-filter-group">
          <div className="npc-filter-label">{t('category')}</div>
          <div className="npc-filter-buttons">
            {CATEGORY_FILTERS.map((cat) => (
              <button
                key={cat}
                className={`npc-filter-btn${filterCategory === cat ? ' is-active' : ''}`}
                onClick={() => setFilterCategory(cat)}
              >
                {cat === ALL ? t('all') : t(enumKey(cat))}
              </button>
            ))}
          </div>
        </div>

        <div className="npc-filter-group">
          <div className="npc-filter-label">{t('dispositionLabel')}</div>
          <div className="npc-filter-buttons">
            {DISPOSITION_FILTERS.map((d) => (
              <button
                key={d}
                className={`npc-filter-btn${filterDisposition === d ? ' is-active' : ''}`}
                onClick={() => setFilterDisposition(d)}
              >
                {d === ALL ? t('all') : t(enumKey(d))}
              </button>
            ))}
          </div>
        </div>

        <button
          className="npc-btn--new npc-btn--bestiary"
          onClick={() => setBestiaryOpen(true)}
          title={t('bestiaryOpenTitle')}
        >
          {t('bestiaryOpen')}
        </button>
        <button className="npc-btn--new" onClick={openNew}>
          {t('npcNewButton')}
        </button>
      </div>

      <BestiaryDialog
        open={bestiaryOpen}
        onClose={() => setBestiaryOpen(false)}
        onInserted={reload}
      />

      <div className="npc-list-wrap">
        {error && <div className="npc-error-banner">{t('errPrefix', { msg: error })}</div>}

        {/* Nur beim ersten Laden — sonst blinkt die Liste nach jeder Änderung. */}
        {loading && npcs.length === 0 ? (
          <div className="npc-loading">{t('npcLoading')}</div>
        ) : (
          <>
            <div className="npc-list-header">
              <span className="npc-list-count">
                {filtered.length === npcs.length
                  ? `${npcs.length} NPC${npcs.length !== 1 ? 's' : ''}`
                  : `${filtered.length} von ${npcs.length} NPC${npcs.length !== 1 ? 's' : ''}`}
              </span>
            </div>

            <div className="npc-list">
              {filtered.length === 0 ? (
                <div className="npc-list-empty">
                  {npcs.length === 0
                    ? t('noEnemies')
                    : t('npcNoMatch')}
                </div>
              ) : (
                filtered.map((npc) => (
                  <NpcListItem
                    key={npc.id}
                    npc={npc}
                    onClick={() => openNpc(npc)}
                    onSaveTemplate={handleAlsVorlage}
                  />
                ))
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
