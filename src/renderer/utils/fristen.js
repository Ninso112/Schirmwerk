// Fristen in Spielwelt-Zeit: nach dem Vorstellen des Kalenders prüfen,
// welche Quest-Fristen gerade verstrichen sind, und anbieten, das in der
// Chronik festzuhalten.

import { confirmDialog } from '../components/ConfirmDialog.jsx';
import { verstricheneFristen, zeitText } from '../../shared/kalender.js';

export async function pruefeFristen(vorher, nachher, t) {
  const ipc = window?.electron?.ipc;
  if (!ipc?.invoke || !(nachher > vorher)) return;
  const quests = await ipc.invoke('quests:getAll').catch(() => []);
  const verstrichen = verstricheneFristen(Array.isArray(quests) ? quests : [], vorher, nachher);
  if (verstrichen.length === 0) return;

  const liste = verstrichen.map((q) => `• ${q.title} (${zeitText(q.deadline_minutes, t)})`).join('\n');
  const festhalten = await confirmDialog({
    title: t('deadlineTitle'),
    message: t('deadlineMsg', { liste }),
    confirmLabel: t('deadlineToChronicle'),
    cancelLabel: t('close'),
  });
  if (!festhalten) return;
  for (const q of verstrichen) {
    await ipc.invoke('chronicle:create', { text: t('deadlineChronicle', { titel: q.title }), world_minutes: q.deadline_minutes }).catch(() => {});
  }
}
