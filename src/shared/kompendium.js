// Kompendium: die ganze Kampagne als lesbares Dokument. Baut eine
// neutrale Gliederung (Kapitel → Einträge → Felder), aus der Markdown
// (hier) und druckbares HTML (renderer/utils/export.js) entstehen.
//
// Die Spielerfassung lässt alles weg, was hinter den Schirm gehört:
// SL-Notizen, Geheimnisse, Motive, Werte der NSCs, noch nicht gespielte
// Szenen, Plot-Hooks, Notizen und Zufallstabellen.

import { SCENE_STATUS } from './constants.js';
import { leseBeziehungen, beziehungsZielName } from './beziehungsnetz.js';
import { zeitText } from './kalender.js';
import { traegerNachGegenstand, vergleichsName } from './inventory.js';

const text = (wert) => (wert == null ? '' : String(wert).trim());
const liste = (wert) => (Array.isArray(wert) ? wert.map(text).filter(Boolean) : []);

/** Felder ohne Inhalt fallen weg, ebenso SL-Felder in der Spielerfassung. */
function felder(fuerSpieler, eintraege) {
  return eintraege
    .filter(([, wert, nurSl]) => !(fuerSpieler && nurSl) && text(wert))
    .map(([label, wert]) => [label, text(wert)]);
}

function skillsText(skills) {
  if (!skills || typeof skills !== 'object') return '';
  return Object.entries(skills)
    .flatMap(([kategorie, werte]) => (werte && typeof werte === 'object'
      ? Object.entries(werte).map(([name, wert]) => `${kategorie}/${name}: ${wert}`)
      : []))
    .join(', ');
}

function beziehungenText(roh, d) {
  return leseBeziehungen(roh)
    .map((b) => ({ name: beziehungsZielName(b, d), text: b.text }))
    .filter((b) => b.name) // Ziel gelöscht: ein Satz ohne Gegenüber hilft niemandem
    .map((b) => (b.text ? `${b.name} — ${b.text}` : b.name))
    .join('\n');
}

/**
 * @param {object} daten Listen je Domäne, wie die getAll-Kanäle sie liefern
 * @param {{fuerSpieler?: boolean, t: (key: string, params?: object) => string}} optionen
 * @returns {Array<{titel: string, eintraege: Array<{titel: string, untertitel: string, felder: Array<[string, string]>}>}>}
 */
export function baueKompendium(daten, { fuerSpieler = false, t }) {
  const d = daten || {};
  const sp = fuerSpieler;
  const kapitel = [];
  const kapitelMit = (titel, eintraege) => {
    const gefuellt = eintraege.filter(Boolean);
    if (gefuellt.length) kapitel.push({ titel, eintraege: gefuellt });
  };

  // NSCs, Orte und Fraktionen: in der Spielerfassung nur, was die Gruppe
  // schon kennt (Schalter "Den Spielern bekannt").
  const bekannt = (e) => !sp || Boolean(e.bekannt);
  // Beziehungsziele: in der Spielerfassung nur Bekanntes — sonst nannte
  // "Alrik — wird beschattet von …" den unbekannten Schurken beim Namen.
  const ziele = sp
    ? { ...d, npcs: (d.npcs || []).filter(bekannt), factions: (d.factions || []).filter(bekannt), locations: (d.locations || []).filter(bekannt) }
    : d;
  // Fraktion eines NSC: nicht nennen, wenn es sie als unbekannte Fraktion gibt
  // (der bekannte Wirt, heimlich im Kult).
  const unbekannteFraktionen = new Set((d.factions || []).filter((f) => !bekannt(f)).map((f) => text(f.name).toLowerCase()));
  const fraktionVon = (n) => (unbekannteFraktionen.has(text(n.faction).toLowerCase()) ? '' : text(n.faction));

  const szenen = (d.scenes || [])
    .filter((s) => !sp || s.status === SCENE_STATUS.ACTIVE || s.status === SCENE_STATUS.DONE)
    .sort((a, b) => (a.act - b.act) || (a.chapter - b.chapter) || ((a.sort_order ?? 0) - (b.sort_order ?? 0)));
  kapitelMit(t('netzScenes'), szenen.map((s) => ({
    titel: text(s.title),
    untertitel: t('kompActChapter', { akt: s.act ?? 1, kapitel: s.chapter ?? 1 }) + (sp ? '' : ` · ${text(s.status)}`),
    felder: felder(sp, [
      [t('kompDescription'), s.description],
      [t('kompDmNotes'), s.dm_notes, true],
    ]),
  })));

  if (!sp) {
    kapitelMit(t('kompPlotHooks'), (d.plotHooks || []).map((h) => ({
      titel: text(h.description),
      untertitel: h.resolved ? t('kompResolved') : t('kompOpen'),
      felder: [],
    })));
  }

  kapitelMit(t('tabCharacters'), (d.characters || []).map((c) => ({
    titel: text(c.name),
    untertitel: [text(c.profession), c.age ? t('kompAge', { n: c.age }) : ''].filter(Boolean).join(' · '),
    felder: felder(sp, [
      [t('kompHp'), c.hp_max ? `${c.hp_current ?? c.hp_max}/${c.hp_max}` : ''],
      [t('kompBackground'), c.background],
      [t('kompSkills'), skillsText(c.skills)],
      [t('kompInventory'), liste(c.inventory).join(', ')],
      [t('charRelations'), beziehungenText(c.relationships, ziele)],
      [t('kompNotes'), c.notes, true],
    ]),
  })));

  // Wer gefallen oder abgetreten ist, darf auch die Gruppe nachlesen.
  kapitelMit(t('hallTitleShort'), (d.hall || []).map((h) => ({
    titel: text(h.name),
    untertitel: [t(`hallKind_${h.art === 'ruhestand' ? 'ruhestand' : 'tot'}`), text(h.charakter?.profession), text(h.datum)].filter(Boolean).join(' · '),
    felder: felder(sp, [
      [t('hallLastWords'), h.letzte_worte],
      [t('hallDeeds'), h.taten],
    ]),
  })));

  kapitelMit(t('netzNpcs'), (d.npcs || []).filter(bekannt).map((n) => ({
    titel: text(n.name),
    untertitel: [text(n.role), fraktionVon(n)].filter(Boolean).join(' · '),
    felder: felder(sp, [
      [t('kompDescription'), n.description],
      [t('kompDisposition'), n.disposition, true],
      [t('kompMotivation'), n.motivation, true],
      [t('kompHp'), n.hp_max ? `${n.hp_current ?? n.hp_max}/${n.hp_max}` : '', true],
      [t('kompSpecials'), n.specials, true],
      // Wer mit wem verbandelt ist, gehört bei NSCs hinter den Schirm.
      [t('charRelations'), beziehungenText(n.relationships, d), true],
      [t('kompNotes'), n.notes, true],
    ]),
  })));

  kapitelMit(t('netzLocations'), (d.locations || []).filter(bekannt).map((l) => ({
    titel: text(l.name),
    untertitel: text(l.type),
    felder: felder(sp, [
      [t('kompDescription'), l.description],
      [t('kompAtmosphere'), l.atmosphere],
      [t('kompSecrets'), l.secrets, true],
    ]),
  })));

  kapitelMit(t('netzFactions'), (d.factions || []).filter(bekannt).map((f) => ({
    titel: text(f.name),
    untertitel: text(f.alignment),
    felder: felder(sp, [
      [t('kompDescription'), f.description],
      [t('kompGoals'), f.goals, true],
      [t('kompSecrets'), f.secrets, true],
    ]),
  })));

  kapitelMit(t('kompQuests'), (d.quests || []).map((q) => ({
    titel: text(q.title),
    untertitel: [text(q.status), text(q.priority)].filter(Boolean).join(' · '),
    felder: felder(sp, [
      [t('kompDescription'), q.description],
      [t('kompReward'), q.reward],
    ]),
  })));

  // Der Katalog ist der Bestand des Abenteuers, auch noch Unentdecktes.
  // Die Gruppe kennt nur, was sie trägt.
  const getragen = traegerNachGegenstand(d.characters);
  const gegenstaende = (d.items || []).filter((i) => !sp || getragen.has(vergleichsName(i.name)));
  kapitelMit(t('tabItems'), gegenstaende.map((i) => ({
    titel: text(i.name) + (i.quantity > 1 ? ` (${i.quantity}×)` : ''),
    untertitel: [text(i.category), text(i.rarity), text(i.value)].filter(Boolean).join(' · '),
    felder: felder(sp, [
      [t('kompDescription'), i.description],
      [t('kompEffect'), i.effect],
      [t('kompNotes'), i.notes, true],
    ]),
  })));

  // Hinweise: die Spielerfassung nimmt nur, was die Gruppe schon weiss.
  kapitelMit(t('cluesTitle'), (d.clues || [])
    .filter((h) => !sp || h.revealed)
    .map((h) => ({
      titel: text(h.title),
      untertitel: sp ? '' : (h.revealed ? t('clueRevealed') : t('clueHidden')),
      felder: felder(sp, [
        [t('kompContent'), h.text],
        [t('kompNotes'), h.notes, true],
      ]),
    })));

  // Was in der Spielwelt geschah, ist auch für die Spieler Geschichte.
  kapitelMit(t('chronikTitle'), (d.chronicle || []).map((e) => ({
    titel: text(e.text),
    untertitel: e.world_minutes != null ? zeitText(e.world_minutes, t) : '',
    felder: [],
  })));

  const sitzungen = [...(d.sessions || [])].sort((a, b) => (a.session_number ?? 0) - (b.session_number ?? 0));
  kapitelMit(t('tabSessions'), sitzungen.map((s) => ({
    titel: t('kompSession', { n: s.session_number ?? '?' }),
    untertitel: [text(s.date), liste(s.players_present).join(', ')].filter(Boolean).join(' · '),
    felder: felder(sp, [
      [t('kompSummary'), s.summary],
      [t('kompDecisions'), s.decisions],
      [t('kompCliffhanger'), s.cliffhanger],
    ]),
  })));

  if (!sp) {
    kapitelMit(t('tabNotes'), (d.notes || []).map((n) => ({
      titel: text(n.title),
      untertitel: text(n.folder),
      felder: felder(sp, [[t('kompContent'), n.content]]),
    })));
    kapitelMit(t('randomTablesTitle'), (d.randomTables || []).map((r) => ({
      titel: text(r.name),
      untertitel: '',
      felder: [[t('kompEntries'), liste(r.entries).map((e, i) => `${i + 1}. ${e}`).join('\n')]].filter(([, w]) => w),
    })));
  }

  return kapitel;
}

/** Markdown aus der Gliederung. Texte bleiben, wie sie sind — sie sind in der App ohnehin Markdown. */
export function kompendiumAlsMarkdown(titel, stand, kapitel) {
  const teile = [`# ${titel}`, `_${stand}_`];
  for (const k of kapitel) {
    teile.push(`## ${k.titel}`);
    for (const e of k.eintraege) {
      // titel null = Fliesstext ohne Überschrift (Rückblick). Ein leerer
      // Name ist etwas anderes und bekommt wie immer "—".
      if (e.titel !== null) teile.push(`### ${e.titel || '—'}`);
      if (e.untertitel) teile.push(`_${e.untertitel}_`);
      for (const [label, wert] of e.felder) teile.push(label ? `**${label}**\n\n${wert}` : wert);
    }
  }
  return `${teile.join('\n\n')}\n`;
}
