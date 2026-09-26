// Regeln aus dem HTBAH-Grundregelwerk (Regelwerk.pdf), an einer Stelle:
// Charaktererschaffung, Geistesblitzpunkte, Lebenspunkte.

import { SKILL_CATEGORIES } from './constants.js';

export const BEGABUNGEN = SKILL_CATEGORIES; // Wissen, Soziales, Handeln
export const START_PUNKTE = 400;
export const MAX_FAEHIGKEIT = 100;
export const START_LP = 100;
/** Unter diesem Wert wird ein Charakter bewusstlos. */
export const BEWUSSTLOS_UNTER = 10;
/** Wer auf einen Schlag MEHR als so viele LP verliert, wird bewusstlos. */
export const SCHWER_VERWUNDET_UEBER = 60;

/** "Kaufmännisch runden": .5 immer auf. */
export const kaufmaennisch = (x) => Math.floor(x + 0.5);

/**
 * Charaktererschaffung nach Regelwerk.
 *
 * @param {{faehigkeiten: Record<string, Array<{name: string, punkte: number, ohneBonus?: boolean}>>,
 *          vorNachteile?: Array<{art: 'vorteil'|'nachteil', text: string, punkte: number}>}} entwurf
 * @returns {{begabungen: Record<string, number>, geistesblitz: Record<string, number>,
 *            skills: Record<string, Record<string, number>>, budget: number, ausgegeben: number,
 *            rest: number, fehler: string[]}}
 *   fehler: Schlüssel für die Oberfläche ('budget', 'ueber100:<Name>', 'doppelt:<Name>')
 */
export function berechneCharakter({ faehigkeiten = {}, vorNachteile = [] }) {
  const fehler = [];
  const budget = START_PUNKTE
    - vorNachteile.filter((v) => v.art === 'vorteil').reduce((a, v) => a + Math.max(0, Number(v.punkte) || 0), 0)
    + vorNachteile.filter((v) => v.art === 'nachteil').reduce((a, v) => a + Math.max(0, Number(v.punkte) || 0), 0);

  const begabungen = {};
  const geistesblitz = {};
  const skills = {};
  const gesehen = new Set();
  let ausgegeben = 0;

  for (const begabung of BEGABUNGEN) {
    const liste = (faehigkeiten[begabung] || []).filter((f) => String(f.name ?? '').trim());
    const summe = liste.reduce((a, f) => a + Math.max(0, Number(f.punkte) || 0), 0);
    ausgegeben += summe;
    begabungen[begabung] = kaufmaennisch(summe / 10);
    geistesblitz[begabung] = kaufmaennisch(begabungen[begabung] / 10);
    skills[begabung] = {};
    for (const f of liste) {
      const name = f.name.trim();
      if (gesehen.has(name.toLowerCase())) fehler.push(`doppelt:${name}`);
      gesehen.add(name.toLowerCase());
      const wert = Math.max(0, Number(f.punkte) || 0) + (f.ohneBonus ? 0 : begabungen[begabung]);
      if (wert > MAX_FAEHIGKEIT) fehler.push(`ueber100:${name}`);
      skills[begabung][name] = wert;
    }
  }
  if (ausgegeben > budget) fehler.push('budget');
  return { begabungen, geistesblitz, skills, budget, ausgegeben, rest: budget - ausgegeben, fehler };
}

/** Geistesblitzpunkte je Begabung aus den Begabungswerten. */
export function geistesblitzMax(begabungen) {
  return Object.fromEntries(BEGABUNGEN.map((b) => [b, kaufmaennisch((Number(begabungen?.[b]) || 0) / 10)]));
}

/** Noch verfügbare Geistesblitzpunkte je Begabung. */
export function geistesblitzRest(begabungen, verbraucht) {
  const max = geistesblitzMax(begabungen);
  return Object.fromEntries(BEGABUNGEN.map((b) => [b, Math.max(0, max[b] - (Number(verbraucht?.[b]) || 0))]));
}

/** In welcher Begabung ein Skill steht (Schreibweise egal), sonst null. */
export function begabungVon(skills, name) {
  const gesucht = String(name ?? '').trim().toLowerCase();
  for (const b of BEGABUNGEN) {
    if (Object.keys(skills?.[b] || {}).some((k) => k.trim().toLowerCase() === gesucht)) return b;
  }
  return null;
}

/**
 * Begabung einer Probe: die des Skills, oder die Begabung selbst, wenn auf
 * sie gewürfelt wird ("Handeln"). Für Geistesblitzpunkte und Patzerfolgen.
 */
export function begabungDerProbe(skills, name) {
  const gesucht = String(name ?? '').trim().toLowerCase();
  return begabungVon(skills, name) ?? BEGABUNGEN.find((b) => b.toLowerCase() === gesucht) ?? null;
}

/**
 * Folgen eines Treffers für einen Spielercharakter: bewusstlos, wenn er
 * mehr als 60 LP auf einmal verliert oder unter 10 fällt (bei 0 ist er
 * tot — das zeigt der Tracker ohnehin).
 * @returns {'schwer'|'unter10'|null}
 */
export function bewusstlosDurch(vorher, nachher) {
  if (nachher <= 0) return null;
  if (vorher - nachher > SCHWER_VERWUNDET_UEBER) return 'schwer';
  if (nachher < BEWUSSTLOS_UNTER && vorher >= BEWUSSTLOS_UNTER) return 'unter10';
  return null;
}
