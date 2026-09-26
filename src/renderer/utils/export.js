// Druck-Export: rendert einen Druck-stilisierten HTML-String,
// der in einem neuen Fenster geöffnet oder als .html-Datei gespeichert
// werden kann. Verwendet Inline-Styles für maximale Kompatibilität.

// Zahlen mitnehmen: vorher wurde alles Nicht-Text zu '', das Alter (eine
// Zahl) fehlte so im Export.
export function escapeHtml(wert) {
  if (wert == null) return '';
  return String(wert)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pageShell(title, body) {
  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(title)}</title>
<style>
  @media print { @page { margin: 1.5cm; } body { font-size: 11pt; } }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 900px; margin: 0 auto; padding: 20px; color: #222; }
  h1 { color: #1a1a2e; border-bottom: 2px solid #16213e; padding-bottom: 8px; }
  h2 { color: #16213e; margin-top: 24px; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; }
  th, td { border: 1px solid #ddd; padding: 6px 10px; text-align: left; }
  th { background: #f4f4f4; }
  .meta { color: #666; font-size: 0.9em; }
  .empty { color: #999; font-style: italic; }
</style>
</head>
<body>
${body}
</body>
</html>`;
}

/**
 * Würfel-Log als HTML exportieren.
 * @param {Array<Object>} entries DiceLogEntry[]
 */
export function exportDiceLog(entries) {
  const rows = (entries || [])
    .map((e) => {
      const time = (e.timestamp || '').slice(11, 16);
      const who = e.character_name ? `${e.character_name}${e.skill_name ? ' · ' + e.skill_name : ''}` : '';
      return `<tr>
        <td>${escapeHtml(time)}</td>
        <td>${escapeHtml(e.formula || '')}</td>
        <td>${escapeHtml(String(e.roll_result))}</td>
        <td>${escapeHtml(e.outcome || '')}</td>
        <td>${escapeHtml(who)}</td>
      </tr>`;
    })
    .join('');

  const body = `
<h1>Würfel-Log</h1>
<p class="meta">Exportiert am ${new Date().toLocaleString('de-DE')}</p>
${entries && entries.length > 0
  ? `<table><thead><tr><th>Zeit</th><th>Formel</th><th>Ergebnis</th><th>Auswertung</th><th>Charakter / Skill</th></tr></thead><tbody>${rows}</tbody></table>`
  : '<p class="empty">Keine Würfe im Log.</p>'}`;

  return pageShell('Würfel-Log', body);
}

/**
 * Charakter-Sheet als HTML exportieren.
 * @param {Object} character
 */
export function exportCharacter(character) {
  if (!character) return pageShell('Charakter', '<p>Kein Charakter.</p>');
  const skills = character.skills || {};
  const skillsHtml = Object.entries(skills)
    .filter(([, v]) => v && typeof v === 'object')
    .map(([cat, items]) => {
      const rows = Object.entries(items)
        .map(([name, val]) => `<tr><td>${escapeHtml(name)}</td><td>${escapeHtml(String(val))}</td></tr>`)
        .join('');
      return `<h3>${escapeHtml(cat)}</h3><table><thead><tr><th>Skill</th><th>Wert</th></tr></thead><tbody>${rows}</tbody></table>`;
    })
    .join('') || '<p class="empty">Keine Skills.</p>';

  const invHtml = (character.inventory || [])
    .map((it) => `<li>${escapeHtml(String(it))}</li>`)
    .join('') || '<li class="empty">Kein Inventar.</li>';

  const body = `
<h1>${escapeHtml(character.name || 'Unbenannt')}</h1>
<p class="meta">${escapeHtml(character.profession || 'Kein Beruf')} · Alter: ${escapeHtml(character.age ?? '?')}</p>

<h2>Status</h2>
<table>
  <tr><th>LP</th><td>${escapeHtml(character.hp_current ?? 0)} / ${escapeHtml(character.hp_max ?? 0)}</td></tr>
  <tr><th>Hintergrund</th><td>${escapeHtml(character.background || '—')}</td></tr>
</table>

<h2>Skills</h2>
${skillsHtml}

<h2>Inventar</h2>
<ul>${invHtml}</ul>

${character.notes ? `<h2>Notizen</h2><p>${escapeHtml(character.notes)}</p>` : ''}
`;

  return pageShell(character.name || 'Charakter', body);
}

/**
 * Kompendium (siehe shared/kompendium.js) als druckbares HTML. Aus dem
 * Druckdialog wird bei Bedarf ein PDF.
 * @param {string} titel
 * @param {string} stand
 * @param {ReturnType<typeof import('../../shared/kompendium.js').baueKompendium>} kapitel
 */
export function exportKompendium(titel, stand, kapitel) {
  const inhalt = kapitel.map((k, i) => `<li><a href="#k${i}">${escapeHtml(k.titel)}</a></li>`).join('');
  const teile = kapitel.map((k, i) => `
<h2 id="k${i}">${escapeHtml(k.titel)}</h2>
${k.eintraege.map((e) => `<section class="eintrag">
  ${e.titel === null ? '' : `<h3>${escapeHtml(e.titel || '—')}</h3>`}
  ${e.untertitel ? `<p class="meta">${escapeHtml(e.untertitel)}</p>` : ''}
  ${e.felder.map(([label, wert]) => `<p>${label ? `<strong>${escapeHtml(label)}:</strong><br>` : ''}<span class="text">${escapeHtml(wert)}</span></p>`).join('')}
</section>`).join('')}`).join('');

  const body = `
<style>
  .text { white-space: pre-wrap; }
  .eintrag { break-inside: avoid; margin-bottom: 14px; }
  h2 { break-before: page; }
  nav + h2 { break-before: auto; }
</style>
<h1>${escapeHtml(titel)}</h1>
<p class="meta">${escapeHtml(stand)}</p>
<nav><ul>${inhalt}</ul></nav>
${teile || '<p class="empty">—</p>'}`;

  return pageShell(titel, body);
}

/** Bietet einen Text als Datei zum Speichern an. */
export function speichereTextdatei(dateiname, text, typ = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([text], { type: `${typ};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = dateiname;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Öffnet einen Druck-fähigen HTML-String in einem neuen Browser-Tab.
 * @param {string} html
 */
export function openPrintableHtml(html) {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
  // Auto-Print-Dialog nach kurzer Verzögerung
  setTimeout(() => { try { w.print(); } catch { /* ignore */ } }, 250);
}
