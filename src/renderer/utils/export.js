// Druck-Export: rendert einen Druck-stilisierten HTML-String,
// der in einem neuen Fenster geöffnet oder als .html-Datei gespeichert
// werden kann. Verwendet Inline-Styles für maximale Kompatibilität.

function escapeHtml(s) {
  if (typeof s !== 'string') return '';
  return s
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
  <tr><th>LP</th><td>${character.hp_current ?? 0} / ${character.hp_max ?? 0}</td></tr>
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
 * Session-Zusammenfassung als HTML exportieren.
 * @param {Object} session
 */
export function exportSession(session) {
  if (!session) return pageShell('Session', '<p>Keine Session.</p>');
  const body = `
<h1>Session #${escapeHtml(String(session.session_number ?? '?'))}</h1>
<p class="meta">${escapeHtml(session.date || '')}</p>

${session.summary ? `<h2>Zusammenfassung</h2><p>${escapeHtml(session.summary).replace(/\n/g, '<br>')}</p>` : ''}
${session.decisions ? `<h2>Entscheidungen</h2><p>${escapeHtml(session.decisions).replace(/\n/g, '<br>')}</p>` : ''}
${session.cliffhanger ? `<h2>Cliffhanger</h2><p>${escapeHtml(session.cliffhanger).replace(/\n/g, '<br>')}</p>` : ''}
`;

  return pageShell(`Session #${session.session_number}`, body);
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
