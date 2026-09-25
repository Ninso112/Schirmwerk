// Folgen eines kritischen Misserfolgs (Schwarzzahl), je Begabung. Hat die
// Kampagne eine Zufallstabelle "Patzer: Handeln" (bzw. Wissen, Soziales),
// gilt die — so lassen sich die Folgen ans eigene Setting anpassen.

import { SKILL_CATEGORIES } from './constants.js';
import { gueltigeEintraege } from './randomTables.js';

const EINGEBAUT = {
  Handeln: [
    'Die Waffe oder das Werkzeug rutscht aus der Hand und landet ausser Reichweite.',
    'Ein Fehltritt: hingefallen, die nächste Handlung dauert doppelt so lange.',
    'Etwas geht zu Bruch — ein Gegenstand der Figur ist beschädigt.',
    'Der Lärm zieht ungebetene Aufmerksamkeit auf sich.',
    'Eine verbündete Person wird behindert oder gefährdet.',
    'Die Figur verletzt sich selbst leicht (1W10 LP).',
    'Die Aktion gelingt nicht nur nicht — sie verschlimmert die Lage spürbar.',
    'Ein Muskel zerrt: bis zur nächsten Rast −10 auf körperliche Proben.',
  ],
  Wissen: [
    'Die Figur ist sich sicher — und liegt vollkommen falsch.',
    'Eine wichtige Einzelheit wird übersehen und rächt sich später.',
    'Die Figur verwechselt zwei Dinge mit ähnlichem Namen.',
    'Die Unterlagen oder Hilfsmittel sind danach unbrauchbar.',
    'Die Figur verrennt sich: die Sache kostet viel mehr Zeit als gedacht.',
    'Ein Irrtum führt die Gruppe an den falschen Ort.',
    'Die Figur verrät unbeabsichtigt, was sie vorhat.',
    'Kopfschmerz: bis zur nächsten Rast −10 auf Wissensproben.',
  ],
  Soziales: [
    'Ein Satz fällt völlig falsch — das Gegenüber ist ernsthaft beleidigt.',
    'Die Figur verplappert sich und gibt ein Geheimnis preis.',
    'Das Gegenüber durchschaut die Absicht und wird misstrauisch.',
    'Ein Gerücht über die Figur macht die Runde.',
    'Die Figur verspricht etwas, das sie kaum halten kann.',
    'Umstehende werden auf die Gruppe aufmerksam.',
    'Das Gegenüber holt Verstärkung oder ruft die Wache.',
    'Die Figur wird zum Gespött — −10 auf soziale Proben hier.',
  ],
};

/**
 * Eine Patzerfolge. Ohne bekannte Begabung aus allen dreien.
 * @param {string|null} kategorie
 * @param {Array<{name: string, entries: string[]}>} [tabellen] Zufallstabellen der Kampagne
 */
export function patzerFolge(kategorie, tabellen = [], zufall = Math.random) {
  const bekannt = SKILL_CATEGORIES.includes(kategorie) ? kategorie : null;
  const eigene = (k) => gueltigeEintraege(tabellen.find((tab) => String(tab.name).trim().toLowerCase() === `patzer: ${k}`.toLowerCase())?.entries);
  const quelle = bekannt
    ? (eigene(bekannt).length ? eigene(bekannt) : EINGEBAUT[bekannt])
    : SKILL_CATEGORIES.flatMap((k) => (eigene(k).length ? eigene(k) : EINGEBAUT[k]));
  return quelle[Math.floor(zufall() * quelle.length)];
}
