//! Folgen eines kritischen Misserfolgs, je Begabung. Hat die
//! Kampagne eine Zufallstabelle `"Patzer: Handeln"` (bzw. Wissen, Soziales),
//! gilt diese — so lassen sich die Folgen ans eigene Setting anpassen.

use crate::constants::Begabung;
use crate::random_tables::gueltige_eintraege_slice;

const EINGEBAUT_HANDELN: &[&str] = &[
    "Die Waffe oder das Werkzeug rutscht aus der Hand und landet ausser Reichweite.",
    "Ein Fehltritt: hingefallen, die nächste Handlung dauert doppelt so lange.",
    "Etwas geht zu Bruch — ein Gegenstand der Figur ist beschädigt.",
    "Der Lärm zieht ungebetene Aufmerksamkeit auf sich.",
    "Eine verbündete Person wird behindert oder gefährdet.",
    "Die Figur verletzt sich selbst leicht (1W10 LP).",
    "Die Aktion gelingt nicht nur nicht — sie verschlimmert die Lage spürbar.",
    "Ein Muskel zerrt: bis zur nächsten Rast −10 auf körperliche Proben.",
];

const EINGEBAUT_WISSEN: &[&str] = &[
    "Die Figur ist sich sicher — und liegt vollkommen falsch.",
    "Eine wichtige Einzelheit wird übersehen und rächt sich später.",
    "Die Figur verwechselt zwei Dinge mit ähnlichem Namen.",
    "Die Unterlagen oder Hilfsmittel sind danach unbrauchbar.",
    "Die Figur verrennt sich: die Sache kostet viel mehr Zeit als gedacht.",
    "Ein Irrtum führt die Gruppe an den falschen Ort.",
    "Die Figur verrät unbeabsichtigt, was sie vorhat.",
    "Kopfschmerz: bis zur nächsten Rast −10 auf Wissensproben.",
];

const EINGEBAUT_SOZIALES: &[&str] = &[
    "Ein Satz fällt völlig falsch — das Gegenüber ist ernsthaft beleidigt.",
    "Die Figur verplappert sich und gibt ein Geheimnis preis.",
    "Das Gegenüber durchschaut die Absicht und wird misstrauisch.",
    "Ein Gerücht über die Figur macht die Runde.",
    "Die Figur verspricht etwas, das sie kaum halten kann.",
    "Umstehende werden auf die Gruppe aufmerksam.",
    "Das Gegenüber holt Verstärkung oder ruft die Wache.",
    "Die Figur wird zum Gespött — −10 auf soziale Proben hier.",
];

fn eingebaut_fuer(begabung: Begabung) -> &'static [&'static str] {
    match begabung {
        Begabung::Wissen => EINGEBAUT_WISSEN,
        Begabung::Soziales => EINGEBAUT_SOZIALES,
        Begabung::Handeln => EINGEBAUT_HANDELN,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PatzerTabelle<'a> {
    pub name: &'a str,
    pub entries: &'a [String],
}

fn quellen_fuer_begabung(begabung: Begabung, tabellen: &[PatzerTabelle<'_>]) -> Vec<String> {
    let gesucht = format!("patzer: {}", begabung.as_str()).to_lowercase();
    if let Some(tab) = tabellen
        .iter()
        .find(|t| t.name.trim().to_lowercase() == gesucht)
    {
        let eigene = gueltige_eintraege_slice(tab.entries);
        if !eigene.is_empty() {
            return eigene;
        }
    }
    eingebaut_fuer(begabung)
        .iter()
        .map(|s| (*s).to_string())
        .collect()
}

/// Wählt eine Patzerfolge aus. Ohne bekannte Begabung aus allen dreien.
/// `zufall` liefert eine Zahl im Bereich `[0.0, 1.0)`.
pub fn patzer_folge_mit(
    kategorie: Option<Begabung>,
    tabellen: &[PatzerTabelle<'_>],
    zufall: impl FnOnce() -> f64,
) -> String {
    let quelle: Vec<String> = match kategorie {
        Some(b) => quellen_fuer_begabung(b, tabellen),
        None => Begabung::ALLE
            .into_iter()
            .flat_map(|b| quellen_fuer_begabung(b, tabellen))
            .collect(),
    };
    let z = zufall().clamp(0.0, 0.999_999_999);
    let idx = (z * quelle.len() as f64).floor() as usize;
    quelle[idx.min(quelle.len() - 1)].clone()
}

/// Wie [`patzer_folge_mit`], aber mit dem globalen Zufallsgenerator.
pub fn patzer_folge(kategorie: Option<Begabung>, tabellen: &[PatzerTabelle<'_>]) -> String {
    patzer_folge_mit(kategorie, tabellen, rand::random::<f64>)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nimmt_kampagnentabelle_vor_eingebauten_folgen() {
        let eigene = vec!["Eigener Patzer".to_string()];
        let tabellen = [PatzerTabelle {
            name: "Patzer: Handeln",
            entries: &eigene,
        }];
        assert_eq!(
            patzer_folge(Some(Begabung::Handeln), &tabellen),
            "Eigener Patzer"
        );
        assert!(patzer_folge_mit(Some(Begabung::Wissen), &tabellen, || 0.0).contains("falsch"));
        let allgemein = patzer_folge_mit(None, &[], || 0.99);
        assert!(!allgemein.is_empty());
    }
}
