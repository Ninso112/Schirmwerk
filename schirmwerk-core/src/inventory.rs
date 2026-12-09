//! Brücke zwischen dem Gegenstands-Katalog des Abenteuers und dem
//! Inventar einer Spielfigur.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

/// Vergleichsform eines Namens: Groß-/Kleinschreibung und doppelte
/// Leerzeichen machen keinen Unterschied.
pub fn vergleichs_name(name: &str) -> String {
    name.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn sauberer_name(name: &str) -> String {
    name.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KatalogEintragRef<'a> {
    pub id: i64,
    pub name: &'a str,
}

/// Sucht den Katalog-Eintrag zu einem Inventar-Namen (`None` bei frei eingetipptem Eintrag).
pub fn finde_im_katalog<'a>(
    name: &str,
    items: &'a [KatalogEintragRef<'a>],
) -> Option<&'a KatalogEintragRef<'a>> {
    let gesucht = vergleichs_name(name);
    if gesucht.is_empty() {
        return None;
    }
    items.iter().find(|i| vergleichs_name(i.name) == gesucht)
}

/// Hängt einen Gegenstand an ein Inventar an. Doppelte sind erlaubt; leere Namen werden abgewiesen.
pub fn inventar_ergaenzen(inventar: &[String], name: &str) -> Vec<String> {
    let mut liste = inventar.to_vec();
    let sauber = sauberer_name(name);
    if !sauber.is_empty() {
        liste.push(sauber);
    }
    liste
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EntfernenErgebnis {
    pub inventar: Vec<String>,
    pub entfernt: Option<String>,
}

/// Entfernt EIN Exemplar aus einem Inventar (exakter Treffer vor Teiltreffer).
pub fn inventar_entfernen(inventar: &[String], name: &str) -> EntfernenErgebnis {
    let gesucht = vergleichs_name(name);
    if gesucht.is_empty() {
        return EntfernenErgebnis {
            inventar: inventar.to_vec(),
            entfernt: None,
        };
    }

    let index = inventar
        .iter()
        .position(|e| vergleichs_name(e) == gesucht)
        .or_else(|| {
            inventar
                .iter()
                .position(|e| vergleichs_name(e).contains(&gesucht))
        });

    let Some(idx) = index else {
        return EntfernenErgebnis {
            inventar: inventar.to_vec(),
            entfernt: None,
        };
    };

    let mut neu = inventar.to_vec();
    let entfernt = neu.remove(idx);
    EntfernenErgebnis {
        inventar: neu,
        entfernt: Some(entfernt),
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InventarFigur<'a> {
    pub id: i64,
    pub name: &'a str,
    pub inventory: &'a [String],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GegenstandsTraeger {
    pub name: String,
    pub anzahl: usize,
}

/// Zählt, wie oft jeder Katalog-Gegenstand in den Inventaren der Gruppe steckt.
/// Schlüssel ist [`vergleichs_name`].
pub fn traeger_nach_gegenstand(
    characters: &[InventarFigur<'_>],
) -> BTreeMap<String, Vec<GegenstandsTraeger>> {
    let mut karte: BTreeMap<String, Vec<GegenstandsTraeger>> = BTreeMap::new();
    for figur in characters {
        let mut gezaehlt: BTreeMap<String, usize> = BTreeMap::new();
        for eintrag in figur.inventory {
            let schluessel = vergleichs_name(eintrag);
            if schluessel.is_empty() {
                continue;
            }
            *gezaehlt.entry(schluessel).or_insert(0) += 1;
        }
        for (schluessel, anzahl) in gezaehlt {
            karte
                .entry(schluessel)
                .or_default()
                .push(GegenstandsTraeger {
                    name: figur.name.to_string(),
                    anzahl,
                });
        }
    }
    karte
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BeuteZuteilung<'a> {
    pub name: &'a str,
    pub an: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CharakterInventarUpdate {
    pub id: i64,
    pub inventory: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BeuteErgebnis {
    pub inventare: Vec<CharakterInventarUpdate>,
    pub neue_im_katalog: Vec<String>,
}

/// Verteilt Beute an Charaktere und meldet Namen, die noch im Katalog fehlen.
pub fn verteile_beute(
    beute: &[BeuteZuteilung<'_>],
    charaktere: &[InventarFigur<'_>],
    katalog: &[KatalogEintragRef<'_>],
) -> BeuteErgebnis {
    let mut inventare: BTreeMap<i64, Vec<String>> = BTreeMap::new();
    let mut reihenfolge: Vec<i64> = Vec::new();
    let mut neu_gesehen = BTreeSet::new();
    let mut neue_im_katalog = Vec::new();

    for zuteilung in beute {
        let sauber = sauberer_name(zuteilung.name);
        let Some(empfaenger_id) = zuteilung.an else {
            continue;
        };
        let Some(figur) = charaktere.iter().find(|c| c.id == empfaenger_id) else {
            continue;
        };
        if sauber.is_empty() {
            continue;
        }
        inventare.entry(figur.id).or_insert_with(|| {
            reihenfolge.push(figur.id);
            figur.inventory.to_vec()
        });
        if let Some(liste) = inventare.get_mut(&figur.id) {
            *liste = inventar_ergaenzen(liste, &sauber);
        }
        let schluessel = vergleichs_name(&sauber);
        if finde_im_katalog(&sauber, katalog).is_none() && neu_gesehen.insert(schluessel) {
            neue_im_katalog.push(sauber);
        }
    }

    BeuteErgebnis {
        inventare: reihenfolge
            .into_iter()
            .filter_map(|id| {
                inventare
                    .remove(&id)
                    .map(|inventory| CharakterInventarUpdate { id, inventory })
            })
            .collect(),
        neue_im_katalog,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn katalog() -> [KatalogEintragRef<'static>; 2] {
        [
            KatalogEintragRef {
                id: 1,
                name: "Laterne des Hafenmeisters",
            },
            KatalogEintragRef {
                id: 2,
                name: "Rostiger Dietrich",
            },
        ]
    }

    #[test]
    fn vergleichsname_ignoriert_schreibweise_und_leerzeichen() {
        assert_eq!(
            vergleichs_name("  Laterne   DES Hafenmeisters "),
            "laterne des hafenmeisters"
        );
    }

    #[test]
    fn finde_im_katalog_unabhaengig_von_schreibweise() {
        let k = katalog();
        assert_eq!(
            finde_im_katalog("laterne des hafenmeisters", &k)
                .unwrap()
                .id,
            1
        );
        assert_eq!(finde_im_katalog("  Rostiger  Dietrich ", &k).unwrap().id, 2);
        assert_eq!(finde_im_katalog("Zwei Kupfermünzen", &k), None);
        assert_eq!(finde_im_katalog("Laterne", &[]), None);
        assert_eq!(finde_im_katalog("", &k), None);
    }

    #[test]
    fn inventar_ergaenzen_erlaubt_doppelte_und_weist_leeres_ab() {
        assert_eq!(
            inventar_ergaenzen(&["Seil".to_string()], "Laterne"),
            vec!["Seil", "Laterne"]
        );
        assert_eq!(
            inventar_ergaenzen(&["Dolch".to_string()], "Dolch"),
            vec!["Dolch", "Dolch"]
        );
        assert_eq!(
            inventar_ergaenzen(&["Seil".to_string()], "   "),
            vec!["Seil"]
        );
        assert_eq!(
            inventar_ergaenzen(&[], "  Laterne   des  Hafenmeisters "),
            vec!["Laterne des Hafenmeisters"]
        );
    }

    #[test]
    fn traeger_nach_gegenstand_zaehlt_alle() {
        let i1 = vec![
            "Laterne des Hafenmeisters".to_string(),
            "Seil".to_string(),
            "Seil".to_string(),
        ];
        let i2 = vec!["laterne  des hafenmeisters".to_string()];
        let figuren = [
            InventarFigur {
                id: 1,
                name: "Alrik",
                inventory: &i1,
            },
            InventarFigur {
                id: 2,
                name: "Bela",
                inventory: &i2,
            },
            InventarFigur {
                id: 3,
                name: "Cara",
                inventory: &[],
            },
        ];
        let karte = traeger_nach_gegenstand(&figuren);
        assert_eq!(
            karte
                .get(&vergleichs_name("Laterne des Hafenmeisters"))
                .unwrap(),
            &vec![
                GegenstandsTraeger {
                    name: "Alrik".to_string(),
                    anzahl: 1,
                },
                GegenstandsTraeger {
                    name: "Bela".to_string(),
                    anzahl: 1,
                },
            ]
        );
        assert_eq!(
            karte.get("seil").unwrap(),
            &vec![GegenstandsTraeger {
                name: "Alrik".to_string(),
                anzahl: 2,
            }]
        );
        assert!(!karte.contains_key("dietrich"));
    }

    #[test]
    fn inventar_entfernen_exakt_vor_teiltreffer_und_nur_eins() {
        let r1 = inventar_entfernen(
            &[
                "Dolch".to_string(),
                "Dolch".to_string(),
                "Dolch".to_string(),
            ],
            "Dolch",
        );
        assert_eq!(r1.inventar, vec!["Dolch", "Dolch"]);
        assert_eq!(r1.entfernt.as_deref(), Some("Dolch"));

        let r2 = inventar_entfernen(
            &["Dolch des Verräters".to_string(), "Dolch".to_string()],
            "Dolch",
        );
        assert_eq!(r2.entfernt.as_deref(), Some("Dolch"));
        assert_eq!(r2.inventar, vec!["Dolch des Verräters"]);

        let r3 = inventar_entfernen(
            &["Dolch des Verräters".to_string(), "Seil".to_string()],
            "verräter",
        );
        assert_eq!(r3.entfernt.as_deref(), Some("Dolch des Verräters"));
        assert_eq!(r3.inventar, vec!["Seil"]);

        let r4 = inventar_entfernen(
            &[
                "Roter Trank".to_string(),
                "Blauer Trank".to_string(),
                "Grüner Trank".to_string(),
            ],
            "trank",
        );
        assert_eq!(r4.inventar, vec!["Blauer Trank", "Grüner Trank"]);

        let r5 = inventar_entfernen(
            &["Laterne des Hafenmeisters".to_string()],
            "  laterne   DES hafenmeisters ",
        );
        assert_eq!(r5.entfernt.as_deref(), Some("Laterne des Hafenmeisters"));

        let r6 = inventar_entfernen(&["Seil".to_string()], "Schwert");
        assert_eq!(r6.entfernt, None);
        assert_eq!(r6.inventar, vec!["Seil"]);
    }

    #[test]
    fn verteile_beute_und_meldet_neues_fuer_katalog() {
        let i1 = vec!["Seil".to_string()];
        let charaktere = [
            InventarFigur {
                id: 1,
                name: "Alrik",
                inventory: &i1,
            },
            InventarFigur {
                id: 2,
                name: "Bela",
                inventory: &[],
            },
        ];
        let katalog = [KatalogEintragRef {
            id: 1,
            name: "Heiltrank",
        }];
        let ergebnis = verteile_beute(
            &[
                BeuteZuteilung {
                    name: "Heiltrank",
                    an: Some(1),
                },
                BeuteZuteilung {
                    name: " Goldring ",
                    an: Some(1),
                },
                BeuteZuteilung {
                    name: "goldring",
                    an: Some(2),
                },
                BeuteZuteilung {
                    name: "Liegt rum",
                    an: None,
                },
                BeuteZuteilung {
                    name: "  ",
                    an: Some(2),
                },
            ],
            &charaktere,
            &katalog,
        );
        assert_eq!(
            ergebnis.inventare,
            vec![
                CharakterInventarUpdate {
                    id: 1,
                    inventory: vec![
                        "Seil".to_string(),
                        "Heiltrank".to_string(),
                        "Goldring".to_string(),
                    ],
                },
                CharakterInventarUpdate {
                    id: 2,
                    inventory: vec!["goldring".to_string()],
                },
            ]
        );
        assert_eq!(ergebnis.neue_im_katalog, vec!["Goldring"]);

        let leer = verteile_beute(
            &[BeuteZuteilung {
                name: "X",
                an: Some(99),
            }],
            &charaktere,
            &katalog,
        );
        assert!(leer.inventare.is_empty());
        assert!(leer.neue_im_katalog.is_empty());
    }
}
