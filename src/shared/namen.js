// Namensgenerator, offline. Fantasy-Völker setzen Silben zusammen, die
// übrigen Kulturen kombinieren Vor- und Nachnamen aus festen Listen.

const w = (liste, zufall) => liste[Math.floor(zufall() * liste.length)];

const KULTUREN_DEF = {
  mittelalter: (z) => {
    const vor = w(['Albrecht', 'Adelheid', 'Bertold', 'Gisela', 'Konrad', 'Hildegard', 'Eberhard', 'Mechthild', 'Gottfried', 'Irmgard', 'Heinrich', 'Kunigunde', 'Ulrich', 'Agnes', 'Wolfram', 'Richardis', 'Dietrich', 'Walburga', 'Rupert', 'Elsbeth'], z);
    const nach = w(['Schmied', 'Müller', 'Gerber', 'Fassbinder', 'vom Bach', 'von Eichenau', 'Krummbein', 'Rotbart', 'Weber', 'Seiler', 'von der Mühle', 'Hasenfuß', 'Kessler', 'Brenner', 'Steinhauer', 'von Falkenried'], z);
    return `${vor} ${nach}`;
  },
  elfisch: (z) => {
    const name = w(['Ae', 'Ca', 'Ela', 'Fae', 'Gil', 'Ith', 'Lae', 'Mir', 'Nae', 'Syl', 'Tha', 'Ely', 'Ara', 'Vae'], z)
      + w(['lan', 'ri', 'thal', 'wen', 'dir', 'ras', 'mir', 'nor', 'lith', 'ria', 'vel', 'nis'], z)
      + w(['', '', 'iel', 'ael', 'wyn', 'is'], z);
    return `${name} ${w(['Mondblatt', 'Silberquell', 'Sternenweh', 'Nebelsang', 'Tauglanz', 'Windflüstern'], z)}`;
  },
  zwergisch: (z) => {
    const name = w(['Bal', 'Dur', 'Grim', 'Thor', 'Brok', 'Kaz', 'Dwal', 'Mor', 'Hrun', 'Gund', 'Bof', 'Thra'], z)
      + w(['in', 'ak', 'ur', 'grim', 'dur', 'rik', 'olf', 'nar', 'bor', 'li'], z);
    return `${name} ${w(['Eisenfaust', 'Steinbart', 'Hammerschlag', 'Erzbrecher', 'Glutesse', 'Felsgrund', 'Kupferzopf'], z)}`;
  },
  orkisch: (z) => w(['Gr', 'Ur', 'Mog', 'Snag', 'Kr', 'Zug', 'Bol', 'Gor', 'Raz', 'Thok', 'Dur', 'Mak'], z)
    + w(['ash', 'uk', 'ok', 'gul', 'nak', 'zag', 'rok', 'ug', 'ath', 'ush'], z)
    + w(['', '', ' der Schlächter', ' Knochenbeißer', ' Einohr', ' Schädelspalter', ' der Stinkende'], z),
  modern: (z) => `${w(['Lukas', 'Lena', 'Jonas', 'Mia', 'Felix', 'Hannah', 'Tim', 'Sophie', 'Paul', 'Laura', 'Niklas', 'Emma', 'David', 'Lea', 'Kevin', 'Jana', 'Sven', 'Katrin', 'Dieter', 'Renate'], z)} ${w(['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Schulz', 'Hoffmann', 'Koch', 'Richter', 'Klein', 'Wolf', 'Neumann', 'Schwarz', 'Zimmermann', 'Krüger'], z)}`,
  englisch: (z) => `${w(['James', 'Olivia', 'Jack', 'Emily', 'Harry', 'Grace', 'Liam', 'Chloe', 'Noah', 'Ava', 'Ethan', 'Ruby', 'Mason', 'Ella', 'Logan', 'Zoe', 'Owen', 'Megan'], z)} ${w(['Smith', 'Johnson', 'Brown', 'Taylor', 'Miller', 'Wilson', 'Davis', 'Clark', 'Hughes', 'Walker', 'Wright', 'Turner', 'Carter', 'Parker', 'Evans', 'Baker'], z)}`,
  endzeit: (z) => `${w(['Rost', 'Asche', 'Schrott', 'Funken', 'Staub', 'Blech', 'Diesel', 'Knochen', 'Glas', 'Ratten', 'Geiger', 'Kabel'], z)}-${w(['Jonas', 'Mara', 'Zeke', 'Kira', 'Otto', 'Nell', 'Brutus', 'Ivy', 'Rex', 'Lotte', 'Hank', 'Juna'], z)}`,
};

export const KULTUREN = Object.freeze(Object.keys(KULTUREN_DEF));

export function erzeugeName(kultur, zufall = Math.random) {
  const bau = KULTUREN_DEF[kultur] ?? KULTUREN_DEF.mittelalter;
  return bau(zufall);
}

/** Mehrere Namen ohne Doppelte (bei kleinen Listen notfalls weniger). */
export function erzeugeNamen(kultur, anzahl = 6, zufall = Math.random) {
  const namen = new Set();
  for (let versuch = 0; namen.size < anzahl && versuch < anzahl * 10; versuch++) namen.add(erzeugeName(kultur, zufall));
  return [...namen];
}
