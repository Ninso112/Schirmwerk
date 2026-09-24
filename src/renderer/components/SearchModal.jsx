import React, { useEffect, useRef, useState, useCallback } from 'react';
import { swallow } from '../hooks/useSwallowError.js';
import { useT } from '../hooks/useT.js';
import { TYPE_TABS } from '../utils/springe.js';
import { markiereTreffer } from '../../shared/regelsuche.js';
import { PIN_TYPEN } from '../../shared/pinnwand.js';
import PinKnopf from './PinKnopf.jsx';
import '../styles/search.css';

export default function SearchModal({ open, onClose, onNavigate, startAnfrage = '' }) {
  const t = useT();
  const [query, setQuery] = useState(startAnfrage);
  const [results, setResults] = useState([]);
  // Stellen aus dem Regelwerk; eigene Liste, sie führen in keinen Tab.
  const [regeln, setRegeln] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const debounceRef = useRef(null);
  const anfrageRef = useRef(0);

  // App hängt den Dialog nur ein, solange er offen ist — jeder Aufruf
  // beginnt damit leer. Beim Schliessen die ausstehende Suche verwerfen.
  useEffect(() => () => clearTimeout(debounceRef.current), []);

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
      setRegeln([]);
      setLoading(false);
      return;
    }
    // Nur die jüngste Anfrage zählt: eine langsamere ältere Antwort
    // überschrieb sonst die Treffer zum aktuellen Suchbegriff.
    const nummer = ++anfrageRef.current;
    setLoading(true);
    const [res, regelwerk] = await Promise.all([
      swallow(() => window?.electron?.ipc?.invoke('search:global', q), []),
      swallow(() => window?.electron?.ipc?.invoke('rules:search', q), null),
    ]);
    if (nummer !== anfrageRef.current) return;
    setResults(Array.isArray(res) ? res : []);
    setRegeln(Array.isArray(regelwerk?.treffer) ? regelwerk.treffer.slice(0, 8) : []);
    setActiveIndex(0);
    setLoading(false);
  }, []);

  // Mit Suchbegriff geöffnet (Befehlspalette): gleich suchen.
  useEffect(() => {
    if (startAnfrage.trim().length < 2) return undefined;
    const timer = setTimeout(() => runSearch(startAnfrage.trim()), 0);
    return () => clearTimeout(timer);
  }, [startAnfrage, runSearch]);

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
            autoFocus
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
          {query.length >= 2 && !loading && results.length === 0 && regeln.length === 0 && (
            <div className="search-modal-empty">{t('noResults')}</div>
          )}
          {results.map((r, idx) => (
            <div key={`${r.type}-${r.id}`} className="search-modal-result-row" onMouseEnter={() => setActiveIndex(idx)}>
            <button
              type="button"
              className={`search-modal-result ${idx === activeIndex ? 'is-active' : ''}`}
              onClick={() => selectResult(r)}
            >
              <span className="search-modal-result-body">
                <span className="search-modal-result-title">{r.title || '(ohne Titel)'}</span>
                <span className="search-modal-result-meta">{r.typeLabel}</span>
                {r.snippet && (
                  <span className="search-modal-result-snippet">{r.snippet}</span>
                )}
              </span>
            </button>
            {PIN_TYPEN.includes(r.type) && <PinKnopf type={r.type} id={r.id} className="search-modal-pin" />}
            </div>
          ))}
          {regeln.length > 0 && (
            <div className="search-modal-regeln">
              <div className="search-modal-section">{t('rulesSearchSection')}</div>
              {regeln.map((r) => (
                <p key={r.position} className="search-modal-regel">
                  {markiereTreffer(r.ausschnitt, query).map((teil, i) => (teil.treffer ? <mark key={i}>{teil.text}</mark> : teil.text))}
                </p>
              ))}
            </div>
          )}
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
