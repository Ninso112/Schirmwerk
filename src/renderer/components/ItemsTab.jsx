// Gegenstands-Katalog der Kampagne. Jede Kampagne ist eine eigene
// SQLite-Datei, die Liste gilt also automatisch nur für dieses Abenteuer.

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useT } from '../hooks/useT.js';
import { useSprungziel } from '../hooks/useSprungziel.js';
import { useEintragBearbeiten } from '../hooks/useEintragBearbeiten.js';
import { zeigeSpielern } from '../utils/handout.js';
import PinKnopf from './PinKnopf.jsx';
import VerlaufKnopf from './VerlaufKnopf.jsx';
import { showToast } from '../hooks/useToast.js';
import { inventarErgaenzen, traegerNachGegenstand, vergleichsName } from '../../shared/inventory.js';
import { ITEM_CATEGORIES, ITEM_RARITIES } from '../../shared/constants.js';
import { enumKey } from '../../shared/uiStrings.js';
import ItemBibliothek, { tagsText, inhalt } from './ItemBibliothek.jsx';
import { useItemFilter } from '../hooks/useItemFilter.js';
import { ausgeschlosseneTags, tagsAlsListe } from '../../shared/tags.js';
import '../styles/items.css';

const ALL = 'Alle';

function emptyItem() {
  return {
    name: '',
    category: ITEM_CATEGORIES[2],
    rarity: ITEM_RARITIES[0],
    description: '',
    effect: '',
    value: '',
    quantity: 1,
    location_id: null,
    notes: '',
    tags: '',
  };
}

function rarityClass(rarity) {
  const map = {
    'Gewöhnlich': 'rarity-common',
    'Ungewöhnlich': 'rarity-uncommon',
    Selten: 'rarity-rare',
    Einzigartig: 'rarity-unique',
  };
  return map[rarity] || 'rarity-common';
}

export default function ItemsTab({ sprungziel = null, onSprungzielErledigt } = {}) {
  const t = useT();
  const ipc = window?.electron?.ipc;

  const [items, setItems] = useState([]);
  const [locations, setLocations] = useState([]);
  const [characters, setCharacters] = useState([]);
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState(ALL);
  // Katalog dieser Kampagne oder die Bibliothek über alle Kampagnen.
  const [ansicht, setAnsicht] = useState('katalog');
  const [itemFilter] = useItemFilter();

  const load = useCallback(async () => {
    if (!ipc?.invoke) return;
    try {
      const [list, locs, figuren] = await Promise.all([
        ipc.invoke('items:getAll').catch(() => []),
        ipc.invoke('locations:getAll').catch(() => []),
        // Für "An Charakter geben" und die Anzeige, wer was schon trägt.
        ipc.invoke('characters:getAll').catch(() => []),
      ]);
      setItems(list || []);
      setLocations(locs || []);
      setCharacters(figuren || []);
    } catch { /* Laden fehlgeschlagen: bestehenden State beibehalten */ }
  }, [ipc]);

  // load setzt State erst nach await — kein kaskadierendes Rendern.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const handler = () => load();
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [load]);

  // Ohne Auto-Save, wie bisher; der Speichern-Knopf verlangt einen Namen.
  const {
    auswahlId: selectedId, waehle: setSelectedId, edit: draft, aendern: update,
    saving, neu, speichern: handleSave, loeschen: handleDelete,
  } = useEintragBearbeiten({
    domaene: 'items', liste: items, setListe: setItems, aktiv: false, nachSpeichern: load,
    loeschDialog: { title: t('dialogDeleteItem'), message: t('dialogDeleteItemMsg'), confirmLabel: t('delete') },
  });
  const handleNew = useCallback(() => neu(emptyItem()), [neu]);
  // Ein Sprung (Suche, Pinnwand, Chat-Link) zeigt den Eintrag im Katalog —
  // auch wenn gerade die Bibliothek offen ist.
  useSprungziel(sprungziel, 'items', items, (i) => { setAnsicht('katalog'); setSelectedId(i.id); }, onSprungzielErledigt);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchSearch = !q
        || (item.name || '').toLowerCase().includes(q)
        || (item.description || '').toLowerCase().includes(q)
        || tagsAlsListe(item.tags).some((tag) => tag.includes(q));
      const matchCategory = filterCategory === ALL || item.category === filterCategory;
      return matchSearch && matchCategory;
    });
  }, [items, search, filterCategory]);

  const locationName = (id) => locations.find((l) => l.id === id)?.name || '';
  const passtNicht = draft ? ausgeschlosseneTags(draft.tags, itemFilter) : [];

  const inBibliothek = useCallback(async () => {
    if (!draft?.name?.trim()) return;
    try {
      await ipc.invoke('itemLibrary:create', inhalt(draft));
      showToast(t('libAdded', { name: draft.name }), 'success');
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
    }
  }, [draft, ipc, t]);

  // Wer trägt was? Beantwortet im Katalog die Frage, ohne jeden
  // Charakterbogen einzeln aufzuschlagen.
  const traeger = useMemo(() => traegerNachGegenstand(characters), [characters]);
  const traegerVon = (name) => traeger.get(vergleichsName(name)) ?? [];

  /**
   * Gegenstand aushändigen. Der Katalog bleibt unverändert — er listet,
   * was es im Abenteuer gibt, nicht wer es gerade in der Tasche hat.
   */
  const handleGeben = useCallback(async (figurId) => {
    if (!draft?.name || !ipc?.invoke) return;
    try {
      // Frisches Inventar, sonst ginge verloren, was seit dem Laden dazukam.
      const frisch = await ipc.invoke('characters:getAll').catch(() => null);
      const figur = (Array.isArray(frisch) ? frisch : characters).find((c) => String(c.id) === String(figurId));
      if (!figur) return;
      await ipc.invoke('characters:update', {
        id: figur.id,
        data: { inventory: inventarErgaenzen(figur.inventory, draft.name) },
      });
      showToast(t('itemGiven', { item: draft.name, name: figur.name }), 'success');
      await load();
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
    }
  }, [characters, draft, ipc, load, t]);

  return (
    <section className="tab-page items-tab">
      <header className="tab-page-header">
        <div className="items-header-row">
          <h1 className="tab-page-title">{t('tabItems')}</h1>
          <div className="items-ansicht" role="tablist" aria-label={t('libViewAria')}>
            <button type="button" role="tab" aria-selected={ansicht === 'katalog'} className={`items-filter-btn ${ansicht === 'katalog' ? 'is-active' : ''}`} onClick={() => setAnsicht('katalog')}>{t('libCatalog')}</button>
            <button type="button" role="tab" aria-selected={ansicht === 'bibliothek'} className={`items-filter-btn ${ansicht === 'bibliothek' ? 'is-active' : ''}`} onClick={() => setAnsicht('bibliothek')}>{t('libLibrary')}</button>
          </div>
          {ansicht === 'katalog' && (
            <button type="button" className="items-btn items-btn--primary" onClick={handleNew}>
              {t('itemNewButton')}
            </button>
          )}
        </div>
      </header>

      {ansicht === 'bibliothek' ? <ItemBibliothek onUebernommen={load} /> : (
      <div className="items-layout">
        <aside className="items-sidebar">
          <input
            type="search"
            className="items-input items-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('itemSearchPlaceholder')}
          />

          <div className="items-filter-row">
            {[ALL, ...ITEM_CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                className={`items-filter-btn ${filterCategory === cat ? 'is-active' : ''}`}
                onClick={() => setFilterCategory(cat)}
              >
                {cat === ALL ? t('all') : t(enumKey(cat))}
              </button>
            ))}
          </div>

          <div className="items-sidebar-header">
            <span>{t('itemsCount', { n: filtered.length })}</span>
          </div>

          <div className="items-list">
            {filtered.length === 0 ? (
              <div className="items-empty">
                {items.length === 0 ? t('noItems') : t('itemNoMatch')}
              </div>
            ) : filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`items-list-item ${item.id === selectedId ? 'is-selected' : ''}`}
                onClick={() => setSelectedId(item.id)}
              >
                <span className="items-list-main">
                  <span className="items-list-name">{item.name}</span>
                  <span className="items-list-meta">
                    {t(enumKey(item.category))}
                    {item.quantity > 1 && ` · ${item.quantity}×`}
                  </span>
                </span>
                <span className={`items-rarity ${rarityClass(item.rarity)}`}>
                  {t(enumKey(item.rarity))}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <div className="items-detail">
          {!draft ? (
            <div className="items-placeholder">
              <p>{t('pickItem')}</p>
            </div>
          ) : (
            <>
              <div className="items-field">
                <label className="items-label" htmlFor="item-name">{t('nameRequiredLabel')}</label>
                <input
                  id="item-name"
                  className="items-input"
                  value={draft.name}
                  onChange={(e) => update({ name: e.target.value })}
                  placeholder={t('itemNamePlaceholder')}
                />
              </div>

              <div className="items-row items-row--3">
                <div className="items-field">
                  <label className="items-label" htmlFor="item-category">{t('itemCategory')}</label>
                  <select
                    id="item-category"
                    className="items-select"
                    value={draft.category}
                    onChange={(e) => update({ category: e.target.value })}
                  >
                    {ITEM_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{t(enumKey(c))}</option>
                    ))}
                  </select>
                </div>
                <div className="items-field">
                  <label className="items-label" htmlFor="item-rarity">{t('itemRarity')}</label>
                  <select
                    id="item-rarity"
                    className="items-select"
                    value={draft.rarity}
                    onChange={(e) => update({ rarity: e.target.value })}
                  >
                    {ITEM_RARITIES.map((r) => (
                      <option key={r} value={r}>{t(enumKey(r))}</option>
                    ))}
                  </select>
                </div>
                <div className="items-field">
                  <label className="items-label" htmlFor="item-quantity">{t('itemQuantity')}</label>
                  <input
                    id="item-quantity"
                    type="number"
                    min={1}
                    className="items-input"
                    value={draft.quantity ?? 1}
                    onChange={(e) => update({ quantity: Math.max(1, Number(e.target.value) || 1) })}
                  />
                </div>
              </div>

              <div className="items-row">
                <div className="items-field">
                  <label className="items-label" htmlFor="item-value">{t('itemValue')}</label>
                  <input
                    id="item-value"
                    className="items-input"
                    value={draft.value || ''}
                    onChange={(e) => update({ value: e.target.value })}
                    placeholder={t('itemValuePlaceholder')}
                  />
                </div>
                <div className="items-field">
                  <label className="items-label" htmlFor="item-location">{t('itemLocation')}</label>
                  <select
                    id="item-location"
                    className="items-select"
                    value={draft.location_id ?? ''}
                    onChange={(e) => update({ location_id: e.target.value ? Number(e.target.value) : null })}
                  >
                    <option value="">{t('itemNoLocation')}</option>
                    {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="items-field">
                <label className="items-label" htmlFor="item-tags">{t('itemTags')}</label>
                <input
                  id="item-tags"
                  className="items-input"
                  value={tagsText(draft.tags)}
                  onChange={(e) => update({ tags: e.target.value })}
                  placeholder={t('itemTagsPlaceholder')}
                />
                {passtNicht.length > 0 && <div className="items-warnung">{t('itemNotInSetting', { tags: passtNicht.join(', ') })}</div>}
              </div>

              <div className="items-field">
                <label className="items-label" htmlFor="item-description">{t('npcDescription')}</label>
                <textarea
                  id="item-description"
                  className="items-textarea"
                  rows={3}
                  value={draft.description || ''}
                  onChange={(e) => update({ description: e.target.value })}
                  placeholder={t('itemDescPlaceholder')}
                />
              </div>

              <div className="items-field">
                <label className="items-label" htmlFor="item-effect">{t('itemEffect')}</label>
                <textarea
                  id="item-effect"
                  className="items-textarea"
                  rows={3}
                  value={draft.effect || ''}
                  onChange={(e) => update({ effect: e.target.value })}
                  placeholder={t('itemEffectPlaceholder')}
                />
              </div>

              <div className="items-field">
                <label className="items-label" htmlFor="item-notes">{t('notes')}</label>
                <textarea
                  id="item-notes"
                  className="items-textarea"
                  rows={2}
                  value={draft.notes || ''}
                  onChange={(e) => update({ notes: e.target.value })}
                  placeholder={t('itemNotesPlaceholder')}
                />
              </div>

              {draft.id && characters.length > 0 && (
                <div className="items-field">
                  <label className="items-label" htmlFor="item-give">{t('itemGiveLabel')}</label>
                  <div className="items-give-row">
                    <select
                      id="item-give"
                      className="items-select"
                      value=""
                      onChange={(e) => { if (e.target.value) void handleGeben(e.target.value); }}
                    >
                      <option value="">{t('itemGivePick')}</option>
                      {characters.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  {traegerVon(draft.name).length > 0 && (
                    <div className="settings-help items-carriers">
                      {t('itemCarriers', {
                        list: traegerVon(draft.name)
                          .map((e) => (e.anzahl > 1 ? `${e.name} (${e.anzahl}x)` : e.name))
                          .join(', '),
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="items-actions">
                <PinKnopf type="items" id={draft.id} className="items-btn" />
                <VerlaufKnopf table="items" id={draft.id} className="items-btn" />
                {draft.id && (
                  <button
                    type="button"
                    className="items-btn"
                    onClick={() => zeigeSpielern({
                      title: draft.name,
                      // Notizen bleiben draussen — die sind für die
                      // Spielleitung gedacht.
                      text: [draft.description, draft.effect].filter(Boolean).join('\n\n'),
                    }, t)}
                    title={t('handoutShowTitle')}
                  >
                    {t('handoutShow')}
                  </button>
                )}
                {draft.id && (
                  <button type="button" className="items-btn" onClick={inBibliothek} title={t('libAddTitle')}>
                    {t('libAdd')}
                  </button>
                )}
                {draft.id && (
                  <button type="button" className="items-btn items-btn--danger" onClick={handleDelete}>
                    {t('delete')}
                  </button>
                )}
                <button
                  type="button"
                  className="items-btn items-btn--primary"
                  onClick={handleSave}
                  disabled={saving || !draft.name?.trim()}
                >
                  {saving ? t('saving') : t('save')}
                </button>
              </div>

              {draft.location_id && (
                <div className="items-hint">
                  {t('itemLocation')}: {locationName(draft.location_id)}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      )}
    </section>
  );
}
