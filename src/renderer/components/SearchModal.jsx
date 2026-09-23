import React, { useEffect, useRef, useState, useCallback } from 'react';
import { swallow } from '../hooks/useSwallowError.js';
import { useT } from '../hooks/useT.js';
import '../styles/search.css';

const TYPE_TABS = {
  characters: 'characters',
  npcs: 'enemies',
  story_scenes: 'story',
  plot_hooks: 'story',
  locations: 'map',
  sessions: 'log',
  notes: 'log',
  quests: 'story',
  factions: 'story',
  items: 'items',
  // Vorlagen aus dem globalen Bestiarium. Sie liegen nicht in der
  // Kampagnen-Datenbank, werden aber im Gegner-Tab verwaltet.
  enemy_templates: 'enemies',
};

export default function SearchModal({ open, onClose, onNavigate }) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const debounceRef = useRef(null);
  const anfrageRef = useRef(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setResults([]);
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  // Escape schließt das Modal
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const runSearch = useCallback(async (q) => {
    if (q.length < 2) {
      anfrageRef.current++; // eine noch laufende Anfrage verwerfen
      setResults([]);
      setLoading(false);
      return;
    }
    // Nur die jüngste Anfrage zählt: eine langsamere ältere Antwort
    // überschrieb sonst die Treffer zum aktuellen Suchbegriff.
    const nummer = ++anfrageRef.current;
    setLoading(true);
    const res = await swallow(() => window?.electron?.ipc?.invoke('search:global', q), []);
    if (nummer !== anfrageRef.current) return;
    setResults(Array.isArray(res) ? res : []);
    setActiveIndex(0);
    setLoading(false);
  }, []);

  const handleChange = useCallback((e) => {
    const next = e.target.value;
    setQuery(next);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => runSearch(next), 200);
  }, [runSearch]);

  const selectResult = useCallback((result) => {
    if (!result) return;
    // Unbekannter Typ: lieber nur schliessen als auf einen leeren Tab
    // navigieren (setActiveTab(undefined) rendert gar nichts).
    const tab = Object.prototype.hasOwnProperty.call(TYPE_TABS, result.type)
      ? TYPE_TABS[result.type]
      : null;
    if (tab) onNavigate?.(tab, result);
    onClose?.();
  }, [onNavigate, onClose]);

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[activeIndex]) selectResult(results[activeIndex]);
    }
  }, [results, activeIndex, selectResult]);

  if (!open) return null;

  return (
    <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label={t('searchAria')}>
      <div className="search-modal">
        <div className="search-modal-input-row">
          <input
            ref={inputRef}
            type="text"
            className="search-modal-input"
            placeholder={t('placeholderSearch')}
            value={query}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            aria-label={t('searchTermLabel')}
          />
          {loading && <span className="search-modal-loading">…</span>}
        </div>

        <div className="search-modal-results">
          {query.length < 2 && (
            <div className="search-modal-hint">
              {t('typeAtLeast2')}
            </div>
          )}
          {query.length >= 2 && !loading && results.length === 0 && (
            <div className="search-modal-empty">{t('noResults')}</div>
          )}
          {results.map((r, idx) => (
            <button
              type="button"
              key={`${r.type}-${r.id}`}
              className={`search-modal-result ${idx === activeIndex ? 'is-active' : ''}`}
              onClick={() => selectResult(r)}
              onMouseEnter={() => setActiveIndex(idx)}
            >
              <span className="search-modal-result-body">
                <span className="search-modal-result-title">{r.title || '(ohne Titel)'}</span>
                <span className="search-modal-result-meta">{r.typeLabel}</span>
                {r.snippet && (
                  <span className="search-modal-result-snippet">{r.snippet}</span>
                )}
              </span>
            </button>
          ))}
        </div>

        <div className="search-modal-footer">
          <span>{t('searchNav')}</span>
          <span>{t('searchHintOpen')}</span>
          <span>{t('searchHintClose')}</span>
        </div>
      </div>
    </div>
  );
}
