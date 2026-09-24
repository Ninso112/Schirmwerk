// Aufträge an den KI-Chat von ausserhalb des Chatfensters. Läuft über ein
// Fenster-Event wie Encounter und Handout: der Chat hält seinen Verlauf
// selbst, und App klappt ihn dabei auf.

export const KI_AUFTRAG_EVENT = 'schirmwerk:chatPrompt';

export function frageKi(prompt) {
  window.dispatchEvent(new CustomEvent(KI_AUFTRAG_EVENT, { detail: { prompt } }));
}

/**
 * Auftrag für einen improvisierten NSC. Mit Ort soll die KI ihn gleich
 * dort verknüpfen, damit er in Karte und Ortsliste auftaucht.
 * @param {(key: string, params?: object) => string} t
 * @param {{szene?: string, ort?: string}} wo
 */
export function schnellNscAuftrag(t, { szene, ort } = {}) {
  const wo = szene ? t('quickNpcWhereScene', { name: szene }) : t('quickNpcWhereLocation', { name: ort });
  return [t('quickNpcPrompt', { wo }), ort ? t('quickNpcLink', { ort }) : ''].filter(Boolean).join(' ');
}
