// Rückblick eines Abends für die Spielergruppe: was geschah, der
// Cliffhanger, enthüllte Hinweise, Chronik und bewegte persönliche Ziele.
// Gleiche Gliederung wie das Kompendium, damit Markdown und Druck dieselben
// Wege nehmen. Der Fliesstext kommt von der Spielleitung — alles andere nur
// aus Quellen, die ohnehin für die Gruppe sind.

import { leseZiele } from './ziele.js';
import { zeitText } from './kalender.js';

const zeitwert = (s) => {
  const text = String(s ?? '');
  return Date.parse(text.includes('T') ? text : `${text.replace(' ', 'T')}Z`);
};

/**
 * @param {{text?: string, cliffhanger?: string, hinweise?: object[], chronik?: object[], charaktere?: object[], seit?: string|null, t: Function}} d
 * @returns {Array<{titel: string, eintraege: object[]}>}
 */
export function baueRueckblick({ text = '', cliffhanger = '', hinweise = [], chronik = [], charaktere = [], seit = null, t }) {
  const grenze = seit ? zeitwert(seit) : -Infinity;
  const neu = (zeit) => !seit || zeitwert(zeit) > grenze;
  const fliesstext = (wert) => [{ titel: null, untertitel: '', felder: [['', wert]] }];
  const kapitel = [];

  if (text.trim()) kapitel.push({ titel: t('recapWhat'), eintraege: fliesstext(text.trim()) });
  if (cliffhanger.trim()) kapitel.push({ titel: t('recapCliffhanger'), eintraege: fliesstext(cliffhanger.trim()) });

  // revealed_at ist nur ein Datum: alles ab dem Tag der letzten Sitzung.
  const tag = seit ? String(seit).slice(0, 10) : '';
  const enthuellt = hinweise.filter((h) => h.revealed && (!tag || String(h.revealed_at ?? '') >= tag));
  if (enthuellt.length) {
    kapitel.push({ titel: t('recapClues'), eintraege: enthuellt.map((h) => ({ titel: h.title, untertitel: '', felder: h.text ? [['', h.text]] : [] })) });
  }

  const ereignisse = chronik.filter((e) => neu(e.created_at))
    .map((e) => `- ${e.world_minutes != null ? `${zeitText(e.world_minutes, t)}: ` : ''}${e.text}`);
  if (ereignisse.length) kapitel.push({ titel: t('recapChronicle'), eintraege: fliesstext(ereignisse.join('\n')) });

  const ziele = charaktere.filter((c) => c.is_player_character !== 0).flatMap((c) => leseZiele(c.ziele)
    .filter((z) => z.geaendert && neu(z.geaendert))
    .map((z) => `- ${c.name}: ${z.text} (${z.erreicht}/${z.schritte})`));
  if (ziele.length) kapitel.push({ titel: t('goalsTitle'), eintraege: fliesstext(ziele.join('\n')) });

  return kapitel;
}
