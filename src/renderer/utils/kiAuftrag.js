// Aufträge an den KI-Chat von ausserhalb des Chatfensters. Läuft über ein
// Fenster-Event wie Encounter und Handout: der Chat hält seinen Verlauf
// selbst, und App klappt ihn dabei auf.

export const KI_AUFTRAG_EVENT = 'schirmwerk:chatPrompt';

/**
 * @param {string} prompt
 * @param {{thread?: 'spiel'|'vorbereitung'}} [optionen] Verlauf, in den der
 *   Chat dafür wechselt; ohne Angabe der gerade offene.
 */
export function frageKi(prompt, { thread } = {}) {
  window.dispatchEvent(new CustomEvent(KI_AUFTRAG_EVENT, { detail: { prompt, thread } }));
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

/**
 * "Was bisher geschah" zum Vorlesen: aus Protokollen, Chronik und
 * enthüllten Hinweisen, ohne was hinter den Schirm gehört — und danach
 * ins Spielerfenster (show_to_players, mit Bestätigung).
 * @param {(key: string, params?: object) => string} t
 * @param {'Neutral'|'Episch'|'NPC-Perspektive'} [stil]
 */
export const recapAuftrag = (t, stil = 'Neutral') => t('recapPrompt', { stil });
