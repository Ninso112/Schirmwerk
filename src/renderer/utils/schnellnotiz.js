// Schnellnotiz am Spieltisch (Strg+N): eine Zeile mit echter Uhrzeit und,
// wenn der Kalender läuft, Spielwelt-Zeit. Landet als Notiz im Ordner
// Schnellnotizen und von dort im nächsten Sitzungsentwurf (sessionRecap.js).

import { promptDialog } from '../components/ConfirmDialog.jsx';
import { showToast, zeigeFehler } from '../hooks/useToast.js';
import { SCHNELLNOTIZ_ORDNER } from '../../shared/sessionRecap.js';
import { zeitText } from '../../shared/kalender.js';

export async function schnellnotiz(t, kalender) {
  const text = (await promptDialog({ title: t('quickNoteTitle'), label: t('quickNoteLabel'), confirmLabel: t('save') }))?.trim();
  if (!text) return;
  const uhr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const welt = kalender?.enabled ? ` · ${zeitText(kalender.minuten, t)}` : '';
  try {
    await window.electron.ipc.invoke('notes:create', {
      title: text.slice(0, 60), content: `${uhr}${welt} — ${text}`, folder: SCHNELLNOTIZ_ORDNER, tags: [],
    });
    showToast(t('quickNoteSaved'), 'success');
  } catch (err) {
    zeigeFehler(err);
  }
}
