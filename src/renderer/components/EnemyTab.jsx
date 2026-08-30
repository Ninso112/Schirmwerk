import React, { memo, useState, useCallback, useEffect } from 'react';
import { useT } from '../hooks/useT.js';
import { useNpcs } from '../hooks/useDatabase.js';
import { confirmDialog } from './ConfirmDialog.jsx';
import '../styles/enemies.css';

/* ─── Constants ─────────────────────────────────────────────────────────── */

const CATEGORIES = ['Alle', 'Story-NPC', 'Gegner', 'Statist'];
const DISPOSITIONS = ['Alle', 'Freundlich', 'Neutral', 'Feindlich', 'Unbekannt'];

const EMPTY_NPC = {
  name: '',
  role: '',
  description: '',
  motivation: '',
  disposition: 'Neutral',
  faction: '',
  category: 'Story-NPC',
  hp_current: 0,
  hp_max: 0,
  skills: {},
  attacks: [],
  specials: '',
  portrait_path: '',
  location_id: null,
  notes: '',
};

/* ─── Helpers ────────────────────────────────────────────────────────────── */

function dispositionClass(d) {
  if (!d) return '';
  return 'disposition-' + d.toLowerCase();
}

function categoryClass(c) {
  if (!c) return '';
  const map = {
    'Story-NPC': 'category-story',
    Gegner: 'category-gegner',
    Statist: 'category-statist',
  };
  return map[c] || '';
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

/* ─── NPC Sheet (Datenblatt) ────────────────────────────────────────────── */

function NpcSheet({ initial, onBack, onSave, onDelete, isNew }) {
  const t = useT();
  const [form, setForm] = useState(() => {
    const base = { ...EMPTY_NPC, ...initial };
    return {
      ...base,
      skills: parseSkills(base.skills),
      attacks: parseAttacks(base.attacks),
    };
  });

  // Sync if initial changes (e.g. after save)
  useEffect(() => {
    if (!initial) return;
    const base = { ...EMPTY_NPC, ...initial };
    setForm({
      ...base,
      skills: parseSkills(base.skills),
      attacks: parseAttacks(base.attacks),
    });
  }, [initial?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // New-skill input state
  const [newSkillName, setNewSkillName] = useState('');
  // New-attack input state
  const [newAttackName, setNewAttackName] = useState('');
  const [newAttackFormula, setNewAttackFormula] = useState('');

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saveError, setSaveError] = useState(null);

  /* Field change */
  const set = useCallback((key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
  }, []);

  /* HP steppers */
  const stepHp = useCallback((key, delta) => {
    setForm((f) => ({
      ...f,
      [key]: Math.max(0, (f[key] || 0) + delta),
    }));
  }, []);

  /* Skills */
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

  /* Attacks */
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

  /* Save */
  const handleSave = useCallback(async () => {
    if (!form.name.trim()) {
      setSaveError('Name ist erforderlich.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(form);
    } catch (e) {
      setSaveError(e.message || 'Fehler beim Speichern.');
    } finally {
      setSaving(false);
    }
  }, [form, onSave]);

  /* Delete */
  const handleDelete = useCallback(async () => {
    const ok = await confirmDialog({
      title: 'NPC löschen',
      message: `"${form.name || 'Unbenannt'}" wirklich löschen?`,
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await onDelete();
    } catch (e) {
      setSaveError(e.message || 'Fehler beim Löschen.');
      setDeleting(false);
    }
  }, [form.name, onDelete]);

  const skillEntries = Object.entries(form.skills);

  return (
    <div className="npc-sheet-wrap">
      <div className="npc-sheet">
        {/* Top bar */}
        <div className="npc-sheet-topbar">
          <div className="npc-sheet-topbar-left">
            <button className="npc-back-btn" onClick={onBack}>
              &larr; Zurück
            </button>
            <span className="npc-sheet-title">
              {isNew ? 'Neuer NPC' : form.name || 'Unbenannt'}
            </span>
          </div>
          <div className="npc-sheet-topbar-right">
            {!isNew && (
              <button
                className="npc-btn npc-btn--danger"
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? 'Lösche…' : 'Löschen'}
              </button>
            )}
            <button
              className="npc-btn npc-btn--primary"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? 'Speichere…' : 'Speichern'}
            </button>
          </div>
        </div>

        {saveError && <div className="npc-error-banner">{saveError}</div>}

        {/* Grunddaten */}
        <div className="npc-sheet-section">
          <div className="npc-sheet-section-title">Grunddaten</div>

          <div className="npc-form-row--2col">
            <div className="npc-field">
              <label className="npc-field-label">Name *</label>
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
              <label className="npc-field-label">Rolle</label>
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
              <label className="npc-field-label">Kategorie</label>
              <select
                className="npc-select"
                value={form.category}
                onChange={(e) => set('category', e.target.value)}
              >
                <option>Story-NPC</option>
                <option>Gegner</option>
                <option>Statist</option>
              </select>
            </div>
            <div className="npc-field">
              <label className="npc-field-label">Disposition</label>
              <select
                className="npc-select"
                value={form.disposition}
                onChange={(e) => set('disposition', e.target.value)}
              >
                <option>Freundlich</option>
                <option>{t('statusAktiv')}</option>
                <option>Feindlich</option>
                <option>Unbekannt</option>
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
            <label className="npc-field-label">Motivation</label>
            <textarea
              className="npc-textarea"
              value={form.motivation}
              onChange={(e) => set('motivation', e.target.value)}
              placeholder={t('placeholderNPMotivation')}
              rows={2}
            />
          </div>
        </div>

        {/* LP */}
        <div className="npc-sheet-section">
          <div className="npc-sheet-section-title">Lebenspunkte</div>
          <div className="npc-hp-controls">
            <div className="npc-hp-group">
              <div className="npc-hp-label">Aktuell</div>
              <div className="npc-hp-stepper">
                <button
                  className="npc-hp-btn"
                  onClick={() => stepHp('hp_current', -1)}
                  aria-label="LP verringern"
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
                  aria-label="LP erhöhen"
                >
                  +
                </button>
              </div>
            </div>

            <div className="npc-hp-sep">/</div>

            <div className="npc-hp-group">
              <div className="npc-hp-label">Maximum</div>
              <div className="npc-hp-stepper">
                <button
                  className="npc-hp-btn"
                  onClick={() => stepHp('hp_max', -1)}
                  aria-label="Max-LP verringern"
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
                  aria-label="Max-LP erhöhen"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Skills */}
        <div className="npc-sheet-section">
          <div className="npc-sheet-section-title">{t('skills')}</div>

          {skillEntries.length === 0 && (
            <div className="npc-list-empty">Noch keine Skills eingetragen.</div>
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
                title="Skill entfernen"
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
              + Skill
            </button>
          </div>
        </div>

        {/* Angriffe */}
        <div className="npc-sheet-section">
          <div className="npc-sheet-section-title">{t('skills')}</div>

          {form.attacks.length === 0 && (
            <div className="npc-list-empty">Noch keine Angriffe definiert.</div>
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
                title="Angriff entfernen"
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
              + Angriff
            </button>
          </div>
        </div>

        {/* Besonderheiten & Notizen */}
        <div className="npc-sheet-section">
          <div className="npc-sheet-section-title">Besonderheiten</div>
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
              &larr; Zurück
            </button>
          </div>
          <div className="npc-sheet-topbar-right">
            {!isNew && (
              <button
                className="npc-btn npc-btn--danger"
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? 'Lösche…' : 'Löschen'}
              </button>
            )}
            <button
              className="npc-btn npc-btn--primary"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? 'Speichere…' : 'Speichern'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── NPC List Item ──────────────────────────────────────────────────────── */

const NpcListItem = memo(function NpcListItem({ npc, onClick }) {
  return (
    <div className="npc-list-item" onClick={onClick} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); }}>
      <div className="npc-list-info">
        <div className="npc-list-name">{npc.name || 'Unbenannt'}</div>
        {npc.role && <div className="npc-list-role">{npc.role}</div>}
      </div>
      <div className="npc-list-meta">
        <span className={`npc-badge ${categoryClass(npc.category)}`}>
          {npc.category || 'NPC'}
        </span>
        <span className={`npc-badge ${dispositionClass(npc.disposition)}`}>
          {npc.disposition || 'Unbekannt'}
        </span>
        <span className="npc-list-hp">
          LP <span>{npc.hp_current ?? 0}</span>&thinsp;/&thinsp;{npc.hp_max ?? 0}
        </span>
      </div>
    </div>
  );
});

/* ─── Main EnemyTab ──────────────────────────────────────────────────────── */

export default function EnemyTab() {
  const t = useT();
  const { npcs, loading, error, reload, createNpc, updateNpc, deleteNpc } = useNpcs();

  // Auf Undo-Event reagieren: Daten neu laden
  useEffect(() => {
    const handler = () => reload();
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [reload]);

  // View state: 'list' | 'sheet'
  const [view, setView] = useState('list');
  // Selected NPC (full object) or null for new
  const [selectedNpc, setSelectedNpc] = useState(null);
  const [isNew, setIsNew] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('Alle');
  const [filterDisposition, setFilterDisposition] = useState('Alle');

  /* Open existing NPC */
  const openNpc = useCallback((npc) => {
    setSelectedNpc(npc);
    setIsNew(false);
    setView('sheet');
  }, []);

  /* Open new NPC form */
  const openNew = useCallback(() => {
    setSelectedNpc(null);
    setIsNew(true);
    setView('sheet');
  }, []);

  /* Go back to list */
  const goBack = useCallback(() => {
    setView('list');
    setSelectedNpc(null);
    setIsNew(false);
  }, []);

  /* Save handler */
  const handleSave = useCallback(
    async (formData) => {
      // Serialize skills + attacks to JSON strings for SQLite storage
      const payload = {
        ...formData,
        skills:
          typeof formData.skills === 'object'
            ? JSON.stringify(formData.skills)
            : formData.skills,
        attacks: Array.isArray(formData.attacks)
          ? JSON.stringify(formData.attacks)
          : formData.attacks,
      };

      if (isNew) {
        const id = await createNpc(payload);
        // Navigate to the saved NPC
        await reload();
        setIsNew(false);
        // Find the newly created NPC after reload
        setSelectedNpc((prev) => (prev ? prev : { ...formData, id }));
      } else {
        await updateNpc(selectedNpc.id, payload);
        await reload();
      }
    },
    [isNew, selectedNpc, createNpc, updateNpc, reload]
  );

  /* Delete handler */
  const handleDelete = useCallback(async () => {
    if (!selectedNpc) return;
    await deleteNpc(selectedNpc.id);
    goBack();
  }, [selectedNpc, deleteNpc, goBack]);

  /* Client-side filtering */
  const filtered = npcs.filter((npc) => {
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      (npc.name || '').toLowerCase().includes(q) ||
      (npc.role || '').toLowerCase().includes(q);
    const matchCategory =
      filterCategory === 'Alle' || npc.category === filterCategory;
    const matchDisposition =
      filterDisposition === 'Alle' || npc.disposition === filterDisposition;
    return matchSearch && matchCategory && matchDisposition;
  });

  /* ── Render: Sheet ── */
  if (view === 'sheet') {
    return (
      <section className="npc-layout">
        {error && <div className="npc-error-banner">Fehler: {error}</div>}
        <NpcSheet
          key={isNew ? '__new__' : selectedNpc?.id}
          initial={isNew ? EMPTY_NPC : selectedNpc}
          onBack={goBack}
          onSave={handleSave}
          onDelete={handleDelete}
          isNew={isNew}
        />
      </section>
    );
  }

  /* ── Render: List ── */
  return (
    <section className="npc-layout">
      {/* Filter Bar */}
      <div className="npc-filter-bar">
        <input
          className="npc-search-input"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('placeholderNPCSearch')}
        />

        <div className="npc-filter-group">
          <div className="npc-filter-label">Kategorie</div>
          <div className="npc-filter-buttons">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                className={`npc-filter-btn${filterCategory === cat ? ' is-active' : ''}`}
                onClick={() => setFilterCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="npc-filter-group">
          <div className="npc-filter-label">Disposition</div>
          <div className="npc-filter-buttons">
            {DISPOSITIONS.map((d) => (
              <button
                key={d}
                className={`npc-filter-btn${filterDisposition === d ? ' is-active' : ''}`}
                onClick={() => setFilterDisposition(d)}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        <button className="npc-btn--new" onClick={openNew}>
          + Neuer NPC
        </button>
      </div>

      {/* List */}
      <div className="npc-list-wrap">
        {error && <div className="npc-error-banner">Fehler: {error}</div>}

        {loading ? (
          <div className="npc-loading">Lade NPCs…</div>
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
                    ? 'Noch keine NPCs angelegt. Erstelle den ersten mit "+ Neuer NPC".'
                    : 'Keine NPCs gefunden. Passe die Filter an.'}
                </div>
              ) : (
                filtered.map((npc) => (
                  <NpcListItem key={npc.id} npc={npc} onClick={() => openNpc(npc)} />
                ))
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
