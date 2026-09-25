// Beziehungsliste für Charakter- und NSC-Bogen (Spalte relationships).

import React, { useState } from 'react';
import { useT } from '../hooks/useT.js';
import { beziehungsZielName } from '../../shared/beziehungsnetz.js';

/**
 * Beziehungen einer Figur (Spielercharakter oder NSC) zu NSCs,
 * Spielercharakteren, Fraktionen und Orten.
 * Erscheinen im Beziehungsnetz und im Kompendium. Bewusst ohne Sprung
 * zum Ziel: der Bogen speichert nicht automatisch, ein Sprung verwürfe
 * ungespeicherte Änderungen. Springen geht über das Beziehungsnetz.
 */
export default function BeziehungenFeld({ beziehungen, onChange, ziele, eigenerTyp, eigeneId }) {
  const t = useT();
  const [ziel, setZiel] = useState('');
  const [text, setText] = useState('');

  const gruppen = [
    ['character', t('netzCharacters'), ziele.characters],
    ['npc', t('netzNpcs'), ziele.npcs],
    ['faction', t('netzFactions'), ziele.factions],
    ['location', t('netzLocations'), ziele.locations],
  ].map(([typ, label, liste]) => [typ, label, typ === eigenerTyp ? liste.filter((e) => e.id !== eigeneId) : liste]);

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
