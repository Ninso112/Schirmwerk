import { memo, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useT } from '../hooks/useT.js';
import { useSprungziel } from '../hooks/useSprungziel.js';
import ZieleFeld from './ZieleFeld.jsx';
import { leseZiele } from '../../shared/ziele.js';
import { showToast, zeigeFehler } from '../hooks/useToast.js';
import { useCharacters } from '../hooks/useDatabase';
import { useAutoSave } from '../hooks/useAutoSave.js';
import { confirmDialog } from './ConfirmDialog.jsx';
import PortraitPicker from './PortraitPicker.jsx';
import PinKnopf from './PinKnopf.jsx';
import VerlaufKnopf from './VerlaufKnopf.jsx';
import SteigerungDialog from './SteigerungDialog.jsx';
import CharakterAssistent, { VorNachteilZeile } from './CharakterAssistent.jsx';
import { exportCharacter, openPrintableHtml } from '../utils/export.js';
import { SKILL_CATEGORIES } from '../../shared/constants.js';
import { inventarErgaenzen, findeImKatalog } from '../../shared/inventory.js';
import { leseBeziehungen, beziehungsZielName } from '../../shared/beziehungsnetz.js';
import { BEGABUNGEN, START_LP, geistesblitzMax, geistesblitzRest } from '../../shared/regelwerk.js';
import { enumKey } from '../../shared/uiStrings.js';
import '../styles/characters.css';

function emptySkills() {
  return Object.fromEntries(SKILL_CATEGORIES.map((cat) => [cat, {}]));
}

function emptyCharacter() {
  return {
    id: null,
    name: '',
    age: '',
    profession: '',
    background: '',
    // Regelwerk: jeder Charakter hat 100 Lebenspunkte.
    hp_current: START_LP,
    hp_max: START_LP,
    skills: emptySkills(),
    inventory: [],
    relationships: [],
    begabungen: {},
    geistesblitz_verbraucht: {},
    vor_nachteile: [],
    ziele: [],
    notes: '',
    is_player_character: 1,
  };
}

function parseCharacter(char) {
  let skills = char.skills;
  if (typeof skills === 'string') {
    try { skills = JSON.parse(skills); } catch { skills = emptySkills(); }
  }
  if (!skills || typeof skills !== 'object') skills = emptySkills();
  // Kopieren, bevor fehlende Kategorien ergänzt werden: bei einem bereits
  // geparsten Charakter zeigt skills sonst auf das Objekt im State der
  // Elternkomponente und würde direkt mutiert.
  skills = { ...skills };
  SKILL_CATEGORIES.forEach((cat) => {
    if (!skills[cat] || typeof skills[cat] !== 'object') skills[cat] = {};
  });

  let inventory = char.inventory;
  if (typeof inventory === 'string') {
    try { inventory = JSON.parse(inventory); } catch { inventory = []; }
  }
  if (!Array.isArray(inventory)) inventory = [];

  return {
    ...char,
    age: char.age ?? '',
    profession: char.profession ?? '',
    background: char.background ?? '',
    notes: char.notes ?? '',
    skills,
    inventory,
    relationships: leseBeziehungen(char.relationships),
    begabungen: alsObjekt(char.begabungen),
    geistesblitz_verbraucht: alsObjekt(char.geistesblitz_verbraucht),
    vor_nachteile: Array.isArray(char.vor_nachteile) ? char.vor_nachteile : [],
    ziele: leseZiele(char.ziele),
  };
}

function alsObjekt(wert) {
  let o = wert;
  if (typeof o === 'string') {
    try { o = JSON.parse(o); } catch { o = {}; }
  }
  return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
}

/**
 * Begabungen, Geistesblitze und Vor-/Nachteile nach Regelwerk. Die
 * Begabungswerte sind editierbar (für Charaktere von vor dem Assistenten);
 * die Geistesblitzpunkte ergeben sich daraus.
 */
function RegelwerkSection({ form, setField }) {
  const t = useT();
  const max = geistesblitzMax(form.begabungen);
  const rest = geistesblitzRest(form.begabungen, form.geistesblitz_verbraucht);
  const setzeVerbraucht = (b, n) => setField('geistesblitz_verbraucht', { ...form.geistesblitz_verbraucht, [b]: Math.max(0, Math.min(max[b], n)) });
  const vn = form.vor_nachteile;
  return (
    <div className="char-sheet-section">
      <div className="char-sheet-section-title">{t('charTalents')}</div>
      <div className="char-begabungen">
        {BEGABUNGEN.map((b) => (
          <div key={b} className="char-begabung">
            <label className="char-label" htmlFor={`begabung-${b}`}>{t(enumKey(b))}</label>
            <input
              id={`begabung-${b}`}
              type="number"
              min="0"
              className="char-input"
              value={form.begabungen[b] ?? ''}
              onChange={(e) => setField('begabungen', { ...form.begabungen, [b]: e.target.value === '' ? undefined : Math.max(0, Math.round(Number(e.target.value) || 0)) })}
            />
            <div className="char-gbp" title={t('charGbpTitle')}>
              <span>{t('charGbp', { rest: rest[b], max: max[b] })}</span>
              <button type="button" className="char-btn char-btn--small" disabled={rest[b] <= 0} onClick={() => setzeVerbraucht(b, (Number(form.geistesblitz_verbraucht[b]) || 0) + 1)}>
                {t('charGbpUse')}
              </button>
              <button type="button" className="char-btn char-btn--small" disabled={rest[b] >= max[b]} onClick={() => setzeVerbraucht(b, (Number(form.geistesblitz_verbraucht[b]) || 0) - 1)} aria-label={t('charGbpBack')}>↺</button>
            </div>
          </div>
        ))}
      </div>
      <div className="char-help">{t('charTalentsHint')}</div>

      <div className="char-sheet-section-title char-sheet-section-title--sub">{t('charPerks')}</div>
      {vn.map((v, idx) => (
        <div key={idx} className="char-relation-row">
          <span>
            <strong>{v.art === 'nachteil' ? t('charDisadvantage') : t('charAdvantage')}:</strong> {v.text}
            <span className="char-relation-text"> ({v.art === 'nachteil' ? '+' : '−'}{v.punkte} {t('charPoints')})</span>
          </span>
          <button className="char-remove-btn" onClick={() => setField('vor_nachteile', vn.filter((_, i) => i !== idx))} title={t('remove')}>×</button>
        </div>
      ))}
      <VorNachteilZeile onAdd={(eintrag) => setField('vor_nachteile', [...vn, eintrag])} />
    </div>
  );
}


function hpBarClass(current, max) {
  if (max <= 0) return 'is-critical';
  const pct = current / max;
  if (pct > 0.5) return 'is-healthy';
  if (pct > 0.25) return 'is-warning';
  return 'is-critical';
}

function topSkills(skills, count = 3) {
  const entries = [];
  SKILL_CATEGORIES.forEach((cat) => {
    if (skills[cat]) {
      Object.entries(skills[cat]).forEach(([name, val]) => {
        entries.push({ name, val });
      });
    }
  });
  entries.sort((a, b) => b.val - a.val);
  return entries.slice(0, count);
}

// Charakter-Karte in der Übersicht

const CharacterCard = memo(function CharacterCard({ char, onClick }) {
  const parsed = useMemo(() => parseCharacter(char), [char]);
  const hpPct = parsed.hp_max > 0 ? Math.round((parsed.hp_current / parsed.hp_max) * 100) : 0;
  const barClass = hpBarClass(parsed.hp_current, parsed.hp_max);
  const skills = useMemo(() => topSkills(parsed.skills), [parsed.skills]);

  return (
    <div className="char-card" onClick={onClick} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}>
      <div className="char-card-name">{parsed.name}</div>
      {parsed.profession && (
        <div className="char-card-profession">{parsed.profession}</div>
      )}
      <div className="char-hp-bar-wrapper">
        <div
          className={`char-hp-bar ${barClass}`}
          style={{ width: `${hpPct}%` }}
          title={`LP: ${parsed.hp_current} / ${parsed.hp_max}`}
        />
      </div>
      <div className="char-card-hp-label">
        LP {parsed.hp_current} / {parsed.hp_max}
      </div>
      {skills.length > 0 && (
        <ul className="char-card-skills">
          {skills.map((s) => (
            <li key={s.name}>
              <span>{s.name}</span>
              <span>{s.val}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
});

// Übersicht aller Charaktere

function CharacterOverview({ characters, onSelect, onNew, onUpdate, onCreate }) {
  const t = useT();
  const [steigerungOffen, setSteigerungOffen] = useState(false);
  const [assistentOffen, setAssistentOffen] = useState(false);
  return (
    <section className="tab-page">
      <header className="tab-page-header">
        <div className="char-header-row">
          <h1 className="tab-page-title">{t('tabCharacters')}</h1>
          <div className="char-header-actions">
            <button className="char-btn" onClick={() => setSteigerungOffen(true)} disabled={characters.length === 0} title={t('advanceButtonTitle')}>
              {t('advanceButton')}
            </button>
            <button className="char-btn" onClick={() => setAssistentOffen(true)} title={t('wizButtonTitle')}>
              {t('wizButton')}
            </button>
            <button className="char-btn char-btn--primary char-btn--new" onClick={onNew}>
              {t('charNewButton')}
            </button>
          </div>
        </div>
      </header>
      {assistentOffen && <CharakterAssistent onCreate={onCreate} onClose={() => setAssistentOffen(false)} />}
      {steigerungOffen && (
        <SteigerungDialog
          charaktere={characters.filter((c) => c.is_player_character !== 0)}
          onUpdate={onUpdate}
          onClose={() => setSteigerungOffen(false)}
        />
      )}

      {characters.length === 0 ? (
        <div className="tab-page-placeholder">
          {t('charEmpty')}
        </div>
      ) : (
        <div className="char-grid">
          {characters.map((c) => (
            <CharacterCard key={c.id} char={c} onClick={() => onSelect(c)} />
          ))}
        </div>
      )}
    </section>
  );
}

function HpControls({ current, max, onChange }) {
  const t = useT();

  function adjust(field, delta) {
    if (field === 'current') {
      const next = Math.max(0, Math.min(current + delta, max));
      onChange({ hp_current: next, hp_max: max });
    } else {
      const nextMax = Math.max(0, max + delta);
      const nextCurrent = Math.min(current, nextMax);
      onChange({ hp_current: nextCurrent, hp_max: nextMax });
    }
  }

  return (
    <div className="char-hp-controls">
      <div className="char-hp-field">
        <span className="char-hp-label">{t('current')}</span>
        <div className="char-hp-input-row">
          <button className="char-stepper-btn" onClick={() => adjust('current', -1)} disabled={current <= 0}>−</button>
          <input
            type="number"
            className="char-hp-input"
            value={current}
            min={0}
            max={max}
            onChange={(e) => {
              const v = Math.max(0, Math.min(Number(e.target.value), max));
              onChange({ hp_current: v, hp_max: max });
            }}
          />
          <button className="char-stepper-btn" onClick={() => adjust('current', 1)} disabled={current >= max}>+</button>
        </div>
      </div>
      <div className="char-hp-divider">/</div>
      <div className="char-hp-field">
        <span className="char-hp-label">{t('maximum')}</span>
        <div className="char-hp-input-row">
          <button className="char-stepper-btn" onClick={() => adjust('max', -1)} disabled={max <= 0}>−</button>
          <input
            type="number"
            className="char-hp-input"
            value={max}
            min={0}
            onChange={(e) => {
              const nextMax = Math.max(0, Number(e.target.value));
              const nextCurrent = Math.min(current, nextMax);
              onChange({ hp_current: nextCurrent, hp_max: nextMax });
            }}
          />
          <button className="char-stepper-btn" onClick={() => adjust('max', 1)}>+</button>
        </div>
      </div>
    </div>
  );
}

function SkillCategory({ category, skills, onChange }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [newSkillName, setNewSkillName] = useState('');

  function handleAdd() {
    const trimmed = newSkillName.trim();
    if (!trimmed) return;
    onChange({ ...skills, [trimmed]: 50 });
    setNewSkillName('');
    setAdding(false);
  }

  function handleRemove(name) {
    const next = { ...skills };
    delete next[name];
    onChange(next);
  }

  function handleValueChange(name, val) {
    const num = Math.max(0, Math.min(100, Number(val)));
    onChange({ ...skills, [name]: num });
  }

  return (
    <div className="char-skill-category">
      <div className="char-skill-category-header">{category}</div>
      {Object.entries(skills).map(([name, val]) => (
        <div className="char-skill-row" key={name}>
          <span className="char-skill-name">{name}</span>
          <input
            type="number"
            className="char-skill-input"
            value={val}
            min={0}
            max={100}
            onChange={(e) => handleValueChange(name, e.target.value)}
          />
          <button className="char-remove-btn" onClick={() => handleRemove(name)} title={t('remove')}>
            ×
          </button>
        </div>
      ))}
      {adding ? (
        <div className="char-add-row">
          <input
            type="text"
            className="char-add-input"
            placeholder={t('placeholderSkill')}
            value={newSkillName}
            autoFocus
            onChange={(e) => setNewSkillName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAdd();
              if (e.key === 'Escape') { setAdding(false); setNewSkillName(''); }
            }}
          />
          <button className="char-btn char-btn--small" onClick={handleAdd}>{t('add')}</button>
          <button className="char-btn char-btn--ghost char-btn--small" onClick={() => { setAdding(false); setNewSkillName(''); }}>{t('cancel')}</button>
        </div>
      ) : (
        <button className="char-add-skill-btn" onClick={() => setAdding(true)}>
          {t('skillAddLong')}
        </button>
      )}
    </div>
  );
}

// ---- Inventory Section ----

/**
 * Inventar einer Spielfigur. Bleibt eine Liste von Namen — die Verbindung
 * zum Katalog des Abenteuers läuft über den Namen, nicht über eine ID.
 * Der Katalog dient hier als Vorschlagsliste, damit ein ausgehändigter
 * Gegenstand nicht zweimal getippt werden muss; frei eingetippte Einträge
 * bleiben ausdrücklich erlaubt.
 */
function InventorySection({ inventory, onChange, katalog }) {
  const t = useT();
  const [newItem, setNewItem] = useState('');

  function handleAdd() {
    const naechstes = inventarErgaenzen(inventory, newItem);
    if (naechstes.length === (inventory?.length ?? 0)) return;
    onChange(naechstes);
    setNewItem('');
  }

  function handleRemove(idx) {
    onChange(inventory.filter((_, i) => i !== idx));
  }

  return (
    <div>
      {inventory.map((item, idx) => {
        const ausKatalog = findeImKatalog(item, katalog);
        return (
        <div className="char-inventory-row" key={idx}>
          {/* Punkt markiert, dass es den Gegenstand im Katalog des
              Abenteuers gibt — mit Art und Seltenheit im Tooltip. */}
          <span>
            {ausKatalog && (
              <span
                className="char-inventory-known"
                title={t('itemInCatalogue', {
                  category: ausKatalog.category, rarity: ausKatalog.rarity,
                })}
                aria-hidden="true"
              >
                &bull;
              </span>
            )}
            {item}
          </span>
          <button className="char-remove-btn" onClick={() => handleRemove(idx)} title={t('remove')}>
            ×
          </button>
        </div>
        );
      })}
      <div className="char-add-row">
        <input
          type="text"
          className="char-add-input"
          list="char-katalog-liste"
          placeholder={t('placeholderItem')}
          value={newItem}
          onChange={(e) => setNewItem(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
        />
        <datalist id="char-katalog-liste">
          {(katalog || []).map((i) => <option key={i.id} value={i.name} />)}
        </datalist>
        <button className="char-btn char-btn--small" onClick={handleAdd}>{t('charAddItem')}</button>
      </div>
    </div>
  );
}

/**
 * Beziehungen zu NSCs, anderen Spielercharakteren, Fraktionen und Orten.
 * Erscheinen im Beziehungsnetz und im Kompendium. Bewusst ohne Sprung
 * zum Ziel: der Bogen speichert nicht automatisch, ein Sprung verwürfe
 * ungespeicherte Änderungen. Springen geht über das Beziehungsnetz.
 */
function RelationshipsSection({ beziehungen, onChange, ziele, eigeneId }) {
  const t = useT();
  const [ziel, setZiel] = useState('');
  const [text, setText] = useState('');

  const gruppen = [
    ['character', t('netzCharacters'), ziele.characters.filter((c) => c.id !== eigeneId)],
    ['npc', t('netzNpcs'), ziele.npcs],
    ['faction', t('netzFactions'), ziele.factions],
    ['location', t('netzLocations'), ziele.locations],
  ];

  function handleAdd() {
    const [typ, id] = ziel.split(':');
    if (!typ || !id) return;
    onChange([...beziehungen, { typ, id: Number(id), text: text.trim() }]);
    setZiel('');
    setText('');
  }

  return (
    <div>
      {beziehungen.map((b, idx) => {
        const name = beziehungsZielName(b, ziele);
        return (
          <div className="char-relation-row" key={`${b.typ}:${b.id}:${idx}`}>
            <span>
              {name ? (
                <strong>{name}</strong>
              ) : (
                <span className="char-relation-missing">{t('charRelationMissing')}</span>
              )}
              {b.text && <span className="char-relation-text"> — {b.text}</span>}
            </span>
            <button className="char-remove-btn" onClick={() => onChange(beziehungen.filter((_, i) => i !== idx))} title={t('remove')}>
              ×
            </button>
          </div>
        );
      })}
      <div className="char-add-row">
        <select className="char-add-input" value={ziel} onChange={(e) => setZiel(e.target.value)} aria-label={t('charRelationTarget')}>
          <option value="">{t('charRelationPick')}</option>
          {gruppen.filter(([, , liste]) => liste.length > 0).map(([typ, label, liste]) => (
            <optgroup key={typ} label={label}>
              {liste.map((e) => <option key={e.id} value={`${typ}:${e.id}`}>{e.name}</option>)}
            </optgroup>
          ))}
        </select>
        <input
          type="text"
          className="char-add-input"
          placeholder={t('charRelationPlaceholder')}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
          aria-label={t('charRelationText')}
        />
        <button className="char-btn char-btn--small" onClick={handleAdd} disabled={!ziel}>{t('add')}</button>
      </div>
    </div>
  );
}

/** Was vom Bogen gespeichert wird — für Speichern und Auto-Save gleich. */
function alsDaten(form) {
  return {
    name: form.name.trim(),
    age: form.age !== '' ? Number(form.age) : null,
    profession: form.profession,
    background: form.background,
    hp_current: form.hp_current,
    hp_max: form.hp_max,
    skills: form.skills,
    inventory: form.inventory,
    relationships: form.relationships,
    notes: form.notes,
    is_player_character: form.is_player_character,
    begabungen: form.begabungen,
    geistesblitz_verbraucht: form.geistesblitz_verbraucht,
    vor_nachteile: form.vor_nachteile,
    ziele: form.ziele,
  };
}

// Charakterbogen

function CharacterSheet({ character, onBack, onCreate, onUpdate, onDelete }) {
  const t = useT();
  const isNew = !character.id;
  const [form, setForm] = useState(() => parseCharacter(character));
  const [saving, setSaving] = useState(false);

  // Gegenstands-Katalog des Abenteuers als Vorschlagsliste fürs Inventar,
  // dazu alles, worauf eine Beziehung zeigen kann.
  const [katalog, setKatalog] = useState([]);
  const [ziele, setZiele] = useState({ characters: [], npcs: [], factions: [], locations: [] });
  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return undefined;
    let veraltet = false;
    const hole = (kanal) => api.invoke(kanal).then((l) => (Array.isArray(l) ? l : [])).catch(() => []);
    Promise.all(['items:getAll', 'characters:getAll', 'npcs:getAll', 'factions:getAll', 'locations:getAll'].map(hole))
      .then(([items, characters, npcs, factions, locations]) => {
        if (veraltet) return;
        setKatalog(items);
        setZiele({ characters, npcs, factions, locations });
      });
    return () => { veraltet = true; };
  }, []);

  function setField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function handleSkillCategoryChange(cat, newCatSkills) {
    setForm((prev) => ({
      ...prev,
      skills: { ...prev.skills, [cat]: newCatSkills },
    }));
  }

  // Auto-Save für bestehende Charaktere wie in den übrigen Editoren:
  // vorher verwarf ein Tab-Wechsel alles Ungespeicherte. Der Abgleich mit
  // dem zuletzt gespeicherten Stand verhindert doppeltes Schreiben (und
  // doppelte Changelog-Einträge) nach "Speichern".
  const gespeichert = useRef(JSON.stringify(alsDaten(form)));
  useAutoSave(form, async (f) => {
    if (isNew || !f?.id || !f.name.trim()) return;
    const daten = alsDaten(f);
    const json = JSON.stringify(daten);
    if (json === gespeichert.current) return;
    try {
      await onUpdate(f.id, daten);
      gespeichert.current = json;
    } catch (err) { zeigeFehler(err); }
  }, { enabled: !isNew });

  const handleSave = useCallback(async () => {
    if (!form.name.trim()) {
      showToast(t('charNameRequired'), 'error');
      return;
    }
    setSaving(true);
    try {
      const data = alsDaten(form);
      if (isNew) {
        await onCreate(data);
      } else {
        await onUpdate(form.id, data);
      }
      gespeichert.current = JSON.stringify(data);
      onBack();
    } catch (err) {
      // Bogen offen lassen: sonst wären die Eingaben weg.
      zeigeFehler(err);
    } finally {
      setSaving(false);
    }
  }, [form, isNew, onCreate, onUpdate, onBack, t]);

  const handleDelete = useCallback(async () => {
    const ok = await confirmDialog({
      title: t('dialogDeleteCharacter'),
      message: t('dialogDeleteCharacterMsg', { name: form.name }),
      confirmLabel: t('delete'),
      danger: true,
    });
    if (!ok) return;
    await onDelete(form.id);
    onBack();
  }, [form.id, form.name, onDelete, onBack, t]);

  const hpPct = form.hp_max > 0 ? Math.round((form.hp_current / form.hp_max) * 100) : 0;
  const barClass = hpBarClass(form.hp_current, form.hp_max);

  return (
    <div className="char-sheet">
      <div className="char-sheet-topbar">
        <button className="char-back-btn" onClick={onBack}>
          {t('backOverview')}
        </button>
        <div className="char-sheet-actions">
          {!isNew && <PinKnopf type="characters" id={form.id} className="char-btn" />}
          {!isNew && <VerlaufKnopf table="characters" id={form.id} className="char-btn" />}
          <button className="char-btn char-btn--primary" onClick={handleSave} disabled={saving}>
            {saving ? t('saving') : t('save')}
          </button>
          <button className="char-btn" onClick={() => openPrintableHtml(exportCharacter(form))}>
            🖨 {t('print')}
          </button>
          {!isNew && (
            <button className="char-btn char-btn--danger" onClick={handleDelete} disabled={saving}>
              {t('delete')}
            </button>
          )}
        </div>
      </div>

      <div className="char-sheet-section">
        <div className="char-sheet-section-title">{t('npcSectionBasics')}</div>
        <div className="char-sheet-basics">
          <PortraitPicker type="character" id={form.id} name={form.name} />
        <div className="char-sheet-fields">
          <div className="char-field">
            <label className="char-label">{t('factionName')}</label>
            <input
              type="text"
              className="char-input"
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              placeholder={t('placeholderCharName')}
              required
            />
          </div>
          <div className="char-field">
            <label className="char-label">{t('charAgeLabel')}</label>
            <input
              type="number"
              className="char-input"
              value={form.age}
              onChange={(e) => setField('age', e.target.value)}
              placeholder="—"
              min={0}
            />
          </div>
          <div className="char-field char-field--wide">
            <label className="char-label">{t('charProfessionLabel')}</label>
            <input
              type="text"
              className="char-input"
              value={form.profession}
              onChange={(e) => setField('profession', e.target.value)}
              placeholder={t('placeholderProfession')}
            />
          </div>
          <div className="char-field char-field--full">
            <label className="char-label">{t('charBackstory')}</label>
            <textarea
              className="char-textarea"
              value={form.background}
              onChange={(e) => setField('background', e.target.value)}
              placeholder={t('placeholderBackground')}
              rows={4}
            />
          </div>
        </div>
        </div>
      </div>

      <div className="char-sheet-section">
        <div className="char-sheet-section-title">{t('lifePoints')}</div>
        <div className="char-hp-bar-wrapper char-hp-bar-wrapper--spaced">
          <div
            className={`char-hp-bar ${barClass}`}
            style={{ width: `${hpPct}%` }}
          />
        </div>
        <HpControls
          current={form.hp_current}
          max={form.hp_max}
          onChange={({ hp_current, hp_max }) => {
            setField('hp_current', hp_current);
            setField('hp_max', hp_max);
          }}
        />
      </div>

      <RegelwerkSection form={form} setField={setField} />

      <div className="char-sheet-section">
        <div className="char-sheet-section-title">{t('skills')}</div>
        <div className="char-skills-grid">
          {SKILL_CATEGORIES.map((cat) => (
            <SkillCategory
              key={cat}
              category={cat}
              skills={form.skills[cat] || {}}
              onChange={(newCatSkills) => handleSkillCategoryChange(cat, newCatSkills)}
            />
          ))}
        </div>
      </div>

      {/* Inventar */}
      <div className="char-sheet-section">
        <div className="char-sheet-section-title">{t('inventory')}</div>
        <InventorySection
          inventory={form.inventory}
          onChange={(inv) => setField('inventory', inv)}
          katalog={katalog}
        />
      </div>

      {form.is_player_character !== 0 && (
        <div className="char-sheet-section">
          <div className="char-sheet-section-title">{t('goalsTitle')}</div>
          <ZieleFeld ziele={form.ziele} onChange={(liste) => setField('ziele', liste)} />
        </div>
      )}

      <div className="char-sheet-section">
        <div className="char-sheet-section-title">{t('charRelations')}</div>
        <RelationshipsSection
          beziehungen={form.relationships}
          onChange={(liste) => setField('relationships', liste)}
          ziele={ziele}
          eigeneId={form.id}
        />
      </div>

      <div className="char-sheet-section">
        <div className="char-sheet-section-title">{t('notes')}</div>
        <textarea
          className="char-textarea"
          value={form.notes}
          onChange={(e) => setField('notes', e.target.value)}
          placeholder={t('placeholderCharNotes')}
          rows={5}
        />
      </div>
    </div>
  );
}

export default function CharacterTab({ sprungziel = null, onSprungzielErledigt } = {}) {
  const t = useT();
  const { characters, loading, error, createCharacter, updateCharacter, deleteCharacter, reload } = useCharacters();
  const [view, setView] = useState('overview'); // 'overview' | 'sheet'
  const [selected, setSelected] = useState(null);

  // Auf Undo-Event reagieren: Daten neu laden
  useEffect(() => {
    const handler = () => reload();
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [reload]);

  function handleSelectChar(char) {
    setSelected(parseCharacter(char));
    setView('sheet');
  }

  useSprungziel(sprungziel, 'characters', characters, handleSelectChar, onSprungzielErledigt);

  function handleNewChar() {
    setSelected(emptyCharacter());
    setView('sheet');
  }

  function handleBack() {
    setSelected(null);
    setView('overview');
  }

  // Nur beim ersten Laden: sonst verschwand der Bogen bei jedem Speichern
  // kurz hinter "Lade…" (useCharacters lädt nach jeder Änderung neu).
  if (loading && characters.length === 0) {
    return (
      <section className="tab-page">
        <div className="tab-page-placeholder">{t('charLoading')}</div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="tab-page">
        <div className="tab-page-placeholder tab-page-placeholder--error">
          {t('errorPrefix', { message: error })}
        </div>
      </section>
    );
  }

  if (view === 'sheet' && selected !== null) {
    return (
      <CharacterSheet
        character={selected}
        onBack={handleBack}
        onCreate={createCharacter}
        onUpdate={updateCharacter}
        onDelete={deleteCharacter}
      />
    );
  }

  return (
    <CharacterOverview
      characters={characters}
      onSelect={handleSelectChar}
      onNew={handleNewChar}
      onUpdate={updateCharacter}
      onCreate={createCharacter}
    />
  );
}
