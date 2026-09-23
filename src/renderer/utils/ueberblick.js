// Der Stand der Kampagne auf einen Blick — für Dashboard und den
// Vorbereitungs-Reiter, die vorher je eine eigene Kopie dieses Ladens hatten.

/**
 * Die Szene, an der es weitergeht: eine laufende vor der ersten geplanten.
 * Vorher gewann die erste geplante *oder* aktive in Story-Reihenfolge —
 * lag eine geplante Szene weiter vorn, verdrängte sie die laufende.
 */
export function naechsteSzene(szenen) {
  const liste = Array.isArray(szenen) ? szenen : [];
  return liste.find((s) => s.status === 'Aktiv') ?? liste.find((s) => s.status === 'Geplant') ?? null;
}

/**
 * @returns {Promise<{letzteSitzung: object|null, aktiveQuests: object[], offeneHooks: object[], naechsteSzene: object|null}>}
 */
export async function ladeUeberblick(ipc) {
  const hole = (kanal, arg) => ipc.invoke(kanal, arg).catch(() => []);
  const [sitzungen, quests, hooks, szenen] = await Promise.all([
    // Kommt neueste zuerst (sessions.js).
    hole('sessions:getAll'),
    hole('quests:getAll', { status: 'Aktiv' }),
    hole('plotHooks:getAll', { resolved: false }),
    hole('story:getAll'),
  ]);
  return {
    letzteSitzung: sitzungen?.[0] ?? null,
    aktiveQuests: quests || [],
    offeneHooks: hooks || [],
    naechsteSzene: naechsteSzene(szenen),
  };
}
