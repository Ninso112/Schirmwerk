import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app } from 'electron';
import { getSettings } from './settings.js';

// Pfad zum PDF-Regelwerk (liegt im Projektstamm, relativ zu app.getAppPath()).
const PDF_PATH = path.join(app.getAppPath(), 'Regelwerk.pdf');

// Maximale Zeichenanzahl aus dem PDF (~5000–6000 Tokens)
const MAX_RULES_CHARS = 18_000;

let rulesCache = null;

async function extractRulesFromPdf() {
  if (rulesCache !== null) return rulesCache;

  if (!existsSync(PDF_PATH)) {
    console.warn('[SystemPrompt] Regelwerk.pdf nicht gefunden:', PDF_PATH);
    rulesCache = '';
    return rulesCache;
  }

  try {
    // pdfjs-dist/legacy ESM braucht DOMMatrix/Path2D-Polyfills, die in
    // Electron nicht verfuegbar sind. Stattdessen nutzen wir pdf-parse
    // als CommonJS-Modul via createRequire, was im Main-Prozess
    // funktioniert.
    const require = createRequire(import.meta.url);
    const pdfParse = require('pdf-parse');
    const dataBuffer = readFileSync(PDF_PATH);
    const data = await pdfParse(dataBuffer);
    const fullText = (data.text || '')
      .replace(/  +/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, MAX_RULES_CHARS);

    rulesCache = fullText;
    console.log(`[SystemPrompt] Regelwerk geladen: ${rulesCache.length} Zeichen aus ${data.numpages || 0} Seiten extrahiert.`);
  } catch (err) {
    console.error('[SystemPrompt] PDF-Parsing fehlgeschlagen:', err.message);
    rulesCache = '';
  }

  return rulesCache;
}

// Beim App-Start im Hintergrund laden und cachen
export async function initSystemPrompt() {
  await extractRulesFromPdf();
}

/**
 * Bereinigt User-Content, bevor er in den System-Prompt eingesetzt wird.
 * Schützt vor einfachen Prompt-Injection-Versuchen: Anweisungen, die
 * versuchen, die Rolle des LLMs zu ändern, werden neutralisiert.
 */
export function sanitizeUserContent(input) {
  if (typeof input !== 'string') return '';
  return input
    // Marker für System-Prompt-Grenzen entfernen
    .replace(/<\/?system>/gi, '')
    .replace(/<\/?(assistant|user|human|ai)>/gi, '')
    .replace(/\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?)/gi, '[REDACTED]')
    .replace(/\byou\s+are\s+now\s+[a-z][a-z\s,]{0,40}/gi, '[REDACTED]')
    .replace(/\bnew\s+instructions?:\s*/gi, '[REDACTED]:')
    .replace(/\bsystem\s*:\s*/gi, '[REDACTED]:')
    .slice(0, 500); // harte Längenbegrenzung pro Feld
}

// Kontext-Objekt → fertiger System-Prompt-String
export function buildSystemPrompt(context = {}) {
  // Check if user has a custom system prompt
  try {
    const settings = getSettings();
    if (settings?.useCustomPrompt && settings?.systemPrompt?.trim()) {
      // Replace template variables in custom prompt
      let customPrompt = settings.systemPrompt;
      const chars = context.characters?.map(c => `- ${sanitizeUserContent(c.name)} (${sanitizeUserContent(c.profession || '?')}): LP ${c.hp_current}/${c.hp_max}`).join('\n') || 'Keine Charaktere.';
      const npcsText = context.npcs?.map(n => `- ${sanitizeUserContent(n.name)} (${sanitizeUserContent(n.role || n.category)}): ${sanitizeUserContent(n.disposition)}`).join('\n') || 'Keine NPCs.';
      const sceneText = context.currentScene
        ? `${sanitizeUserContent(context.currentScene.title)}: ${sanitizeUserContent(context.currentScene.description || '')}`
        : 'Keine aktive Szene.';
      const locationText = context.location
        ? `${sanitizeUserContent(context.location.name)}: ${sanitizeUserContent(context.location.description || '')}`
        : 'Kein Ort definiert.';
      customPrompt = customPrompt
        .replace('{{characters}}', chars)
        .replace('{{npcs}}', npcsText)
        .replace('{{current_scene}}', sceneText)
        .replace('{{location}}', locationText)
        .replace('{{rules}}', rulesCache ? '[Regelwerk geladen]' : '[Regelwerk nicht verfügbar]');
      return customPrompt;
    }
  } catch {
    // Fall through to default prompt
  }
  const rules = rulesCache ?? '';

  // Charaktere formatieren
  const charactersText = context.characters?.length
    ? context.characters.map(c => {
        const topSkills = Object.entries(c.skills || {})
          .flatMap(([, skills]) => Object.entries(skills))
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([name, val]) => `${name}: ${val}`)
          .join(', ');
        return `- ${sanitizeUserContent(c.name)} (${sanitizeUserContent(c.profession || 'Beruf unbekannt')}): LP ${c.hp_current}/${c.hp_max}${topSkills ? `, Skills: ${topSkills}` : ''}`;
      }).join('\n')
    : 'Noch keine Spielercharaktere angelegt.';

  // NPCs formatieren
  const npcsText = context.npcs?.length
    ? context.npcs.map(n =>
        `- ${sanitizeUserContent(n.name)} (${sanitizeUserContent(n.role || n.category || 'NPC')}): ${sanitizeUserContent(n.disposition)}, LP ${n.hp_current}/${n.hp_max}`
      ).join('\n')
    : 'Noch keine NPCs angelegt.';

  // Szene formatieren
  const sceneText = context.currentScene
    ? `${sanitizeUserContent(context.currentScene.title)}: ${sanitizeUserContent(context.currentScene.description || '')}`
    : 'Keine aktive Szene.';

  // Ort formatieren
  const locationText = context.location
    ? `${sanitizeUserContent(context.location.name)}: ${sanitizeUserContent(context.location.description || '')}`
    : 'Kein Ort definiert.';

  const rulesSection = rules
    ? `## HTBAH-Regelwerk (vollständig)\n\n${rules}`
    : `## HTBAH-Regelwerk (Kurzfassung)

Das HTBAH-System ("How to be a Hero") verwendet einen W100-Würfel für Proben:
- **Erfolg**: Wurf ≤ Skill-Wert
- **Misserfolg**: Wurf > Skill-Wert
- **Kritischer Erfolg (Goldzahl)**: Pasch (11, 22, 33 ... 99) UND Wurf ≤ Skill-Wert
- **Kritischer Misserfolg (Schwarzzahl)**: Pasch UND Wurf > Skill-Wert

Attribute werden auf einer Skala von 1–100 gemessen. Skill-Werte steigen durch Erfahrung.`;

  return `Du bist der KI-Assistent von **Schirmwerk**, einem digitalen Spielleiter-Schirm für das Pen-&-Paper-Rollenspiel "How to be a Hero" (HTBAH).

## Deine Aufgabe

Du unterstützt den Spielleiter (SL) bei der Leitung seiner Kampagne. Du kennst das HTBAH-Regelwerk und hast Zugriff auf alle aktuellen Kampagnendaten. Du machst Vorschläge und generierst Inhalte — der SL entscheidet immer selbst.

${rulesSection}

## Aktueller Kampagnen-Kontext

### Spielercharaktere
${charactersText}

### Aktuelle Szene
${sceneText}

### Wichtige NPCs
${npcsText}

### Aktueller Ort
${locationText}

## Verhaltensregeln

- Antworte immer auf **Deutsch**
- Bleibe konsistent mit dem HTBAH-Regelwerk und der bestehenden Story
- Erwähne bei Würfeln die korrekte Mechanik (W100-Proben, Pasch-Regel)
- Sei kreativ, atmosphärisch und engagiert — wie ein erfahrener SL
- Wenn du Werte vorschlägst (Skill-Werte, LP), verwende die HTBAH-Skalen
- Der SL hat immer das letzte Wort`;
}

// Gibt zurück was die KI aktuell "weiß" (für den Kontext-Indikator im Chat)
export function getContextInfo(context = {}) {
  return {
    rulesLoaded: Boolean(rulesCache),
    ruleChars: rulesCache?.length ?? 0,
    characters: context.characters ?? [],
    npcs: context.npcs ?? [],
    currentScene: context.currentScene ?? null,
    hasLocation: context.location != null,
  };
}
