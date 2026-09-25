// Gegenstands-Bibliothek im Gegenstände-Tab: Vorlagen über alle Kampagnen
// (database/itemBibliothek.js). Oben steht der Gegenstands-Filter der
// Kampagne — was es in diesem Setting nicht gibt, blendet die Liste aus.

import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { useItemFilter } from '../hooks/useItemFilter.js';
import { showToast, zeigeFehler } from '../hooks/useToast.js';
import { confirmDialog } from './ConfirmDialog.jsx';
import { tagsAlsListe, ausgeschlosseneTags } from '../../shared/tags.js';
import { ITEM_CATEGORIES, ITEM_RARITIES } from '../../shared/constants.js';
import { enumKey } from '../../shared/uiStrings.js';

/** Schlagworte zum Bearbeiten: Ablageform ",a,b," wird "a, b". */
export const tagsText = (roh) => (String(roh ?? '').startsWith(',') ? tagsAlsListe(roh).join(', ') : String(roh ?? ''));

/** Die Felder, die Vorlage und Katalog-Gegenstand gemeinsam haben. */
export const inhalt = ({ name, category, rarity, value, description, effect, tags }) => ({ name, category, rarity, value, description, effect, tags });

export default function ItemBibliothek({ onUebernommen }) {
  const t = useT();
  const ipc = window?.electron?.ipc;
  const [filter, speichereFilter] = useItemFilter();
  const [filterText, setFilterText] = useState('');
  const [alleZeigen, setAlleZeigen] = useState(false);
  const [suche, setSuche] = useState('');
  const [vorlagen, setVorlagen] = useState([]);
  const [auswahl, setAuswahl] = useState(null);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setFilterText((filter?.ausgeschlossen ?? []).join(', ')); }, [filter]);

  const laden = useCallback(() => {
    ipc?.invoke('itemLibrary:list', { suche, gefiltert: !alleZeigen })
      .then((l) => setVorlagen(Array.isArray(l) ? l : [])).catch(() => {});
  }, [ipc, suche, alleZeigen]);
  useEffect(() => { laden(); }, [laden, filter]);

  const speichern = async () => {
    if (!auswahl?.name?.trim()) return;
    try {
      if (auswahl.id) await ipc.invoke('itemLibrary:update', { id: auswahl.id, data: inhalt(auswahl) });
      else setAuswahl({ ...auswahl, id: await ipc.invoke('itemLibrary:create', inhalt(auswahl)) });
      showToast(t('libSaved', { name: auswahl.name }), 'success');
      laden();
    } catch (err) { zeigeFehler(err); }
  };

  const loeschen = async () => {
    const ok = await confirmDialog({ title: t('libDeleteTitle'), message: t('libDeleteMsg', { name: auswahl.name }), confirmLabel: t('delete'), danger: true });
    if (!ok) return;
    await ipc.invoke('itemLibrary:delete', auswahl.id).catch(zeigeFehler);
    setAuswahl(null);
    laden();
  };

  const uebernehmen = async () => {
    try {
      await ipc.invoke('items:create', { ...inhalt(auswahl), quantity: 1 });
      showToast(t('libTaken', { name: auswahl.name }), 'success');
      onUebernommen?.();
    } catch (err) { zeigeFehler(err); }
  };

  const feld = (key) => ({ value: auswahl?.[key] ?? '', onChange: (e) => setAuswahl({ ...auswahl, [key]: e.target.value }) });
  const passtNicht = auswahl ? ausgeschlosseneTags(auswahl.tags, filter) : [];

  return (
    <div className="items-layout">
      <aside className="items-sidebar">
        <label className="items-label" htmlFor="item-filter">{t('libFilterLabel')}</label>
        <input id="item-filter" className="items-input" value={filterText} placeholder={t('libFilterPlaceholder')}
          onChange={(e) => setFilterText(e.target.value)}
          onBlur={() => void speichereFilter({ ausgeschlossen: filterText.split(',') })} />
        <label className="items-check">
          <input type="checkbox" checked={alleZeigen} onChange={(e) => setAlleZeigen(e.target.checked)} />
          {t('libShowAll')}
        </label>
        <input type="search" className="items-input items-search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t('libSearch')} />
        <div className="items-sidebar-header">
          <span>{t('libCount', { n: vorlagen.length })}</span>
          <button type="button" className="items-btn" onClick={() => setAuswahl({ name: '', category: ITEM_CATEGORIES[2], rarity: ITEM_RARITIES[0], tags: '' })}>+</button>
        </div>
        <div className="items-list">
          {vorlagen.length === 0 && <div className="items-empty">{t('libEmpty')}</div>}
          {vorlagen.map((v) => (
            <button key={v.id} type="button" className={`items-list-item ${auswahl?.id === v.id ? 'is-selected' : ''}`} onClick={() => setAuswahl(v)}>
              <span className="items-list-main">
                <span className="items-list-name">{v.name}</span>
                <span className="items-list-meta">{tagsAlsListe(v.tags).join(', ') || t(enumKey(v.category))}</span>
              </span>
            </button>
          ))}
        </div>
      </aside>

      <div className="items-detail">
        {!auswahl ? (
          <div className="items-placeholder"><p>{t('libHint')}</p></div>
        ) : (
          <>
            <div className="items-field">
              <label className="items-label" htmlFor="lib-name">{t('nameRequiredLabel')}</label>
              <input id="lib-name" className="items-input" {...feld('name')} />
            </div>
            <div className="items-row items-row--3">
              <div className="items-field">
                <label className="items-label" htmlFor="lib-category">{t('itemCategory')}</label>
                <select id="lib-category" className="items-select" {...feld('category')}>
                  {ITEM_CATEGORIES.map((c) => <option key={c} value={c}>{t(enumKey(c))}</option>)}
                </select>
              </div>
              <div className="items-field">
                <label className="items-label" htmlFor="lib-rarity">{t('itemRarity')}</label>
                <select id="lib-rarity" className="items-select" {...feld('rarity')}>
                  {ITEM_RARITIES.map((r) => <option key={r} value={r}>{t(enumKey(r))}</option>)}
                </select>
              </div>
              <div className="items-field">
                <label className="items-label" htmlFor="lib-value">{t('itemValue')}</label>
                <input id="lib-value" className="items-input" {...feld('value')} />
              </div>
            </div>
            <div className="items-field">
              <label className="items-label" htmlFor="lib-tags">{t('itemTags')}</label>
              <input id="lib-tags" className="items-input" value={tagsText(auswahl.tags)} placeholder={t('itemTagsPlaceholder')}
                onChange={(e) => setAuswahl({ ...auswahl, tags: e.target.value })} />
              {passtNicht.length > 0 && <div className="items-warnung">{t('itemNotInSetting', { tags: passtNicht.join(', ') })}</div>}
            </div>
            <div className="items-field">
              <label className="items-label" htmlFor="lib-desc">{t('npcDescription')}</label>
              <textarea id="lib-desc" className="items-textarea" rows={3} {...feld('description')} />
            </div>
            <div className="items-field">
              <label className="items-label" htmlFor="lib-effect">{t('itemEffect')}</label>
              <textarea id="lib-effect" className="items-textarea" rows={3} {...feld('effect')} />
            </div>
            <div className="items-actions">
              {auswahl.id && <button type="button" className="items-btn items-btn--danger" onClick={loeschen}>{t('delete')}</button>}
              {auswahl.id && (
                <button type="button" className="items-btn" onClick={uebernehmen} disabled={passtNicht.length > 0} title={passtNicht.length ? t('itemNotInSetting', { tags: passtNicht.join(', ') }) : ''}>
                  {t('libTake')}
                </button>
              )}
              <button type="button" className="items-btn items-btn--primary" onClick={speichern} disabled={!auswahl.name?.trim()}>{t('save')}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
