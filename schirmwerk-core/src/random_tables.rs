//! Zufallstabellen: Einträge aus Freitext lesen und einen davon ziehen.

use rand::Rng;
use serde::{Deserialize, Serialize};

use crate::dice::roll_die_with;

/// Gegen eingefügte Romane: eine Tabelle ist zum Würfeln da.
pub const MAX_TABLE_ENTRIES: usize = 1000;

/// Eine Zeile je Eintrag; Leerzeilen und Einrückung zählen nicht.
pub fn eintraege_aus_text(text: &str) -> Vec<String> {
    text.lines()
        .map(str::trim)
        .filter(|zeile| !zeile.is_empty())
        .take(MAX_TABLE_ENTRIES)
        .map(str::to_string)
        .collect()
}

/// Nur nicht-leere Texte, egal was in der Datenbank steht.
pub fn gueltige_eintraege<'a>(entries: impl IntoIterator<Item = Option<&'a str>>) -> Vec<String> {
    entries
        .into_iter()
        .flatten()
        .map(str::trim)
        .filter(|e| !e.is_empty())
        .map(str::to_string)
        .collect()
}

/// Hilfsfunktion für `Vec<String>`-Slices.
pub fn gueltige_eintraege_slice(entries: &[String]) -> Vec<String> {
    gueltige_eintraege(entries.iter().map(|s| Some(s.as_str())))
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TabellenWurf {
    pub wurf: u32,
    pub seiten: usize,
    pub text: String,
}

/// Zieht gleichverteilt einen Eintrag (`None` bei leerer Tabelle).
pub fn wuerfle_tabelle<'a>(
    entries: impl IntoIterator<Item = Option<&'a str>>,
) -> Option<TabellenWurf> {
    let mut rng = rand::rng();
    wuerfle_tabelle_with(entries, &mut rng)
}

/// Wie [`wuerfle_tabelle`], aber mit übergebenem RNG.
pub fn wuerfle_tabelle_with<'a>(
    entries: impl IntoIterator<Item = Option<&'a str>>,
    rng: &mut impl Rng,
) -> Option<TabellenWurf> {
    let liste = gueltige_eintraege(entries);
    if liste.is_empty() {
        return None;
    }
    let seiten = liste.len();
    let wurf = roll_die_with(seiten as i64, rng).ok()?;
    let text = liste[(wurf as usize) - 1].clone();
    Some(TabellenWurf { wurf, seiten, text })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TabellenLogEintrag {
    pub roll_result: u32,
    pub formula: String,
    pub outcome: String,
    pub hidden: bool,
}

/// Eintrag fürs Würfel-Log; Tabellenwürfe sind für die Spielleitung.
pub fn tabellen_log_eintrag(name: &str, ergebnis: &TabellenWurf) -> TabellenLogEintrag {
    TabellenLogEintrag {
        roll_result: ergebnis.wurf,
        formula: format!("W{} · {name}", ergebnis.seiten),
        outcome: ergebnis.text.clone(),
        hidden: true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn liest_eine_zeile_je_eintrag_ohne_leerzeilen() {
        assert_eq!(
            eintraege_aus_text("  Regen \n\nNebel\n  \nSturm"),
            vec!["Regen", "Nebel", "Sturm"]
        );
    }

    #[test]
    fn zieht_jeden_gueltigen_eintrag() {
        let mut gesehen = BTreeSet::new();
        for _ in 0..500 {
            let e = wuerfle_tabelle([Some("a"), Some(""), Some("b"), None, Some("c")]).unwrap();
            assert_eq!(e.seiten, 3);
            let erwartet = ["a", "b", "c"][(e.wurf as usize) - 1];
            assert_eq!(e.text, erwartet);
            gesehen.insert(e.text);
        }
        assert_eq!(gesehen.into_iter().collect::<Vec<_>>(), vec!["a", "b", "c"]);
    }

    #[test]
    fn liefert_none_fuer_leere_tabelle() {
        assert_eq!(wuerfle_tabelle([] as [Option<&str>; 0]), None);
        assert_eq!(wuerfle_tabelle([Some("  "), None]), None);
    }

    #[test]
    fn beschreibt_den_wurf_fuers_log() {
        let log = tabellen_log_eintrag(
            "Wetter",
            &TabellenWurf {
                wurf: 2,
                seiten: 6,
                text: "Nebel".to_string(),
            },
        );
        assert_eq!(
            log,
            TabellenLogEintrag {
                roll_result: 2,
                formula: "W6 · Wetter".to_string(),
                outcome: "Nebel".to_string(),
                hidden: true,
            }
        );
    }
}
