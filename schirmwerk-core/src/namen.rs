//! Namensgenerator, offline. Fantasy-Völker setzen Silben zusammen, die
//! übrigen Kulturen kombinieren Vor- und Nachnamen aus festen Listen.

use std::collections::BTreeSet;

pub const KULTUREN: &[&str] = &[
    "mittelalter",
    "elfisch",
    "zwergisch",
    "orkisch",
    "modern",
    "englisch",
    "endzeit",
];

fn waehle<'a>(liste: &'a [&'a str], zufall: &mut dyn FnMut() -> f64) -> &'a str {
    let z = zufall().clamp(0.0, 0.999_999_999);
    let idx = (z * liste.len() as f64).floor() as usize;
    liste[idx.min(liste.len() - 1)]
}

/// Erzeugt einen Namen für `kultur` mit übergebenem Zufallsgenerator `[0.0, 1.0)`.
/// Unbekannte Kulturen fallen auf `"mittelalter"` zurück.
pub fn erzeuge_name_mit(kultur: &str, mut zufall: impl FnMut() -> f64) -> String {
    match kultur {
        "elfisch" => {
            let s1 = waehle(
                &[
                    "Ae", "Ca", "Ela", "Fae", "Gil", "Ith", "Lae", "Mir", "Nae", "Syl", "Tha",
                    "Ely", "Ara", "Vae",
                ],
                &mut zufall,
            );
            let s2 = waehle(
                &[
                    "lan", "ri", "thal", "wen", "dir", "ras", "mir", "nor", "lith", "ria", "vel",
                    "nis",
                ],
                &mut zufall,
            );
            let s3 = waehle(&["", "", "iel", "ael", "wyn", "is"], &mut zufall);
            let nach = waehle(
                &[
                    "Mondblatt",
                    "Silberquell",
                    "Sternenweh",
                    "Nebelsang",
                    "Tauglanz",
                    "Windflüstern",
                ],
                &mut zufall,
            );
            format!("{s1}{s2}{s3} {nach}")
        }
        "zwergisch" => {
            let s1 = waehle(
                &[
                    "Bal", "Dur", "Grim", "Thor", "Brok", "Kaz", "Dwal", "Mor", "Hrun", "Gund",
                    "Bof", "Thra",
                ],
                &mut zufall,
            );
            let s2 = waehle(
                &[
                    "in", "ak", "ur", "grim", "dur", "rik", "olf", "nar", "bor", "li",
                ],
                &mut zufall,
            );
            let nach = waehle(
                &[
                    "Eisenfaust",
                    "Steinbart",
                    "Hammerschlag",
                    "Erzbrecher",
                    "Glutesse",
                    "Felsgrund",
                    "Kupferzopf",
                ],
                &mut zufall,
            );
            format!("{s1}{s2} {nach}")
        }
        "orkisch" => {
            let s1 = waehle(
                &[
                    "Gr", "Ur", "Mog", "Snag", "Kr", "Zug", "Bol", "Gor", "Raz", "Thok", "Dur",
                    "Mak",
                ],
                &mut zufall,
            );
            let s2 = waehle(
                &[
                    "ash", "uk", "ok", "gul", "nak", "zag", "rok", "ug", "ath", "ush",
                ],
                &mut zufall,
            );
            let beiname = waehle(
                &[
                    "",
                    "",
                    " der Schlächter",
                    " Knochenbeißer",
                    " Einohr",
                    " Schädelspalter",
                    " der Stinkende",
                ],
                &mut zufall,
            );
            format!("{s1}{s2}{beiname}")
        }
        "modern" => {
            let vor = waehle(
                &[
                    "Lukas", "Lena", "Jonas", "Mia", "Felix", "Hannah", "Tim", "Sophie", "Paul",
                    "Laura", "Niklas", "Emma", "David", "Lea", "Kevin", "Jana", "Sven", "Katrin",
                    "Dieter", "Renate",
                ],
                &mut zufall,
            );
            let nach = waehle(
                &[
                    "Müller",
                    "Schmidt",
                    "Schneider",
                    "Fischer",
                    "Weber",
                    "Meyer",
                    "Wagner",
                    "Becker",
                    "Schulz",
                    "Hoffmann",
                    "Koch",
                    "Richter",
                    "Klein",
                    "Wolf",
                    "Neumann",
                    "Schwarz",
                    "Zimmermann",
                    "Krüger",
                ],
                &mut zufall,
            );
            format!("{vor} {nach}")
        }
        "englisch" => {
            let vor = waehle(
                &[
                    "James", "Olivia", "Jack", "Emily", "Harry", "Grace", "Liam", "Chloe", "Noah",
                    "Ava", "Ethan", "Ruby", "Mason", "Ella", "Logan", "Zoe", "Owen", "Megan",
                ],
                &mut zufall,
            );
            let nach = waehle(
                &[
                    "Smith", "Johnson", "Brown", "Taylor", "Miller", "Wilson", "Davis", "Clark",
                    "Hughes", "Walker", "Wright", "Turner", "Carter", "Parker", "Evans", "Baker",
                ],
                &mut zufall,
            );
            format!("{vor} {nach}")
        }
        "endzeit" => {
            let vor = waehle(
                &[
                    "Rost", "Asche", "Schrott", "Funken", "Staub", "Blech", "Diesel", "Knochen",
                    "Glas", "Ratten", "Geiger", "Kabel",
                ],
                &mut zufall,
            );
            let nach = waehle(
                &[
                    "Jonas", "Mara", "Zeke", "Kira", "Otto", "Nell", "Brutus", "Ivy", "Rex",
                    "Lotte", "Hank", "Juna",
                ],
                &mut zufall,
            );
            format!("{vor}-{nach}")
        }
        _ => {
            let vor = waehle(
                &[
                    "Albrecht",
                    "Adelheid",
                    "Bertold",
                    "Gisela",
                    "Konrad",
                    "Hildegard",
                    "Eberhard",
                    "Mechthild",
                    "Gottfried",
                    "Irmgard",
                    "Heinrich",
                    "Kunigunde",
                    "Ulrich",
                    "Agnes",
                    "Wolfram",
                    "Richardis",
                    "Dietrich",
                    "Walburga",
                    "Rupert",
                    "Elsbeth",
                ],
                &mut zufall,
            );
            let nach = waehle(
                &[
                    "Schmied",
                    "Müller",
                    "Gerber",
                    "Fassbinder",
                    "vom Bach",
                    "von Eichenau",
                    "Krummbein",
                    "Rotbart",
                    "Weber",
                    "Seiler",
                    "von der Mühle",
                    "Hasenfuß",
                    "Kessler",
                    "Brenner",
                    "Steinhauer",
                    "von Falkenried",
                ],
                &mut zufall,
            );
            format!("{vor} {nach}")
        }
    }
}

pub fn erzeuge_name(kultur: &str) -> String {
    erzeuge_name_mit(kultur, rand::random::<f64>)
}

/// Mehrere Namen ohne Doppelte (bei kleinen Listen notfalls weniger).
pub fn erzeuge_namen_mit(
    kultur: &str,
    anzahl: usize,
    mut zufall: impl FnMut() -> f64,
) -> Vec<String> {
    let mut gesehen = BTreeSet::new();
    let mut ergebnis = Vec::new();
    for _ in 0..(anzahl * 10) {
        if ergebnis.len() >= anzahl {
            break;
        }
        let name = erzeuge_name_mit(kultur, &mut zufall);
        if gesehen.insert(name.clone()) {
            ergebnis.push(name);
        }
    }
    ergebnis
}

pub fn erzeuge_namen(kultur: &str, anzahl: usize) -> Vec<String> {
    erzeuge_namen_mit(kultur, anzahl, rand::random::<f64>)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn baut_fuer_jede_kultur_einen_namen() {
        for &k in KULTUREN {
            assert!(erzeuge_name(k).len() > 2);
        }
    }

    #[test]
    fn liefert_verschiedene_namen() {
        let namen = erzeuge_namen("modern", 6);
        assert_eq!(namen.len(), 6);
        let unique: BTreeSet<_> = namen.iter().collect();
        assert_eq!(unique.len(), 6);
    }

    #[test]
    fn mit_festem_zufall_reproduzierbar_und_fallback() {
        assert_eq!(
            erzeuge_name_mit("elfisch", || 0.0),
            erzeuge_name_mit("elfisch", || 0.0)
        );
        assert_eq!(
            erzeuge_name_mit("gibtsnicht", || 0.0),
            erzeuge_name_mit("mittelalter", || 0.0)
        );
    }
}
