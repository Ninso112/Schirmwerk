//! Beziehungsnetz: baut aus den vorhandenen Verknüpfungen Knoten und
//! ungerichtete Kanten und berechnet deterministisch ein Kräftelayout.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BeziehungsTyp {
    Character,
    Npc,
    Faction,
    Location,
}

impl BeziehungsTyp {
    pub const fn as_str(self) -> &'static str {
        match self {
            BeziehungsTyp::Character => "character",
            BeziehungsTyp::Npc => "npc",
            BeziehungsTyp::Faction => "faction",
            BeziehungsTyp::Location => "location",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum KnotenTyp {
    Character,
    Npc,
    Location,
    Faction,
    Scene,
}

impl KnotenTyp {
    pub const fn as_str(self) -> &'static str {
        match self {
            KnotenTyp::Character => "character",
            KnotenTyp::Npc => "npc",
            KnotenTyp::Location => "location",
            KnotenTyp::Faction => "faction",
            KnotenTyp::Scene => "scene",
        }
    }

    pub const fn such_tabelle(self) -> &'static str {
        match self {
            KnotenTyp::Character => "characters",
            KnotenTyp::Npc => "npcs",
            KnotenTyp::Location => "locations",
            KnotenTyp::Faction => "factions",
            KnotenTyp::Scene => "story_scenes",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Beziehung {
    pub typ: BeziehungsTyp,
    pub id: i64,
    #[serde(default)]
    pub text: String,
}

/// Liest Beziehungen robust aus JSON (`characters.relationships` / `npcs.relationships`).
pub fn lese_beziehungen_json(roh: &str) -> Vec<Beziehung> {
    let Ok(serde_json::Value::Array(arr)) = serde_json::from_str(roh) else {
        return Vec::new();
    };
    arr.into_iter()
        .filter_map(|v| {
            let obj = v.as_object()?;
            let typ = match obj.get("typ")?.as_str()? {
                "character" => BeziehungsTyp::Character,
                "npc" => BeziehungsTyp::Npc,
                "faction" => BeziehungsTyp::Faction,
                "location" => BeziehungsTyp::Location,
                _ => return None,
            };
            let id = obj.get("id")?.as_i64()?;
            let text = obj
                .get("text")
                .and_then(|t| t.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            Some(Beziehung { typ, id, text })
        })
        .collect()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NetzZielEintrag<'a> {
    pub id: i64,
    pub name: &'a str,
}

#[derive(Debug, Clone, Default)]
pub struct NetzZiele<'a> {
    pub characters: &'a [NetzZielEintrag<'a>],
    pub npcs: &'a [NetzZielEintrag<'a>],
    pub factions: &'a [NetzZielEintrag<'a>],
    pub locations: &'a [NetzZielEintrag<'a>],
}

/// Name des Ziels einer Beziehung, oder `None`, wenn es nicht (mehr) existiert.
pub fn beziehungs_ziel_name<'a>(b: &Beziehung, ziele: &'a NetzZiele<'a>) -> Option<&'a str> {
    let liste = match b.typ {
        BeziehungsTyp::Character => ziele.characters,
        BeziehungsTyp::Npc => ziele.npcs,
        BeziehungsTyp::Faction => ziele.factions,
        BeziehungsTyp::Location => ziele.locations,
    };
    liste.iter().find(|e| e.id == b.id).map(|e| e.name)
}

#[derive(Debug, Clone)]
pub struct NetzCharakter<'a> {
    pub id: i64,
    pub name: &'a str,
    pub relationships: &'a [Beziehung],
}

#[derive(Debug, Clone)]
pub struct NetzNpc<'a> {
    pub id: i64,
    pub name: &'a str,
    pub location_id: Option<i64>,
    pub faction: &'a str,
    pub relationships: &'a [Beziehung],
}

#[derive(Debug, Clone)]
pub struct NetzOrt<'a> {
    pub id: i64,
    pub name: &'a str,
    pub linked_npc_ids: &'a [i64],
}

#[derive(Debug, Clone)]
pub struct NetzFraktion<'a> {
    pub id: i64,
    pub name: &'a str,
    pub related_npc_ids: &'a [i64],
}

#[derive(Debug, Clone)]
pub struct NetzSzene<'a> {
    pub id: i64,
    pub title: &'a str,
    pub linked_npc_ids: &'a [i64],
    pub linked_location_id: Option<i64>,
}

#[derive(Debug, Clone, Default)]
pub struct NetzDaten<'a> {
    pub characters: &'a [NetzCharakter<'a>],
    pub npcs: &'a [NetzNpc<'a>],
    pub locations: &'a [NetzOrt<'a>],
    pub factions: &'a [NetzFraktion<'a>],
    pub scenes: &'a [NetzSzene<'a>],
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NetzKnoten {
    pub id: String,
    pub typ: KnotenTyp,
    pub name: String,
    pub eintrag_id: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NetzGraph {
    pub knoten: Vec<NetzKnoten>,
    pub kanten: Vec<(String, String)>,
}

pub fn baue_netz(daten: &NetzDaten<'_>) -> NetzGraph {
    let mut knoten = Vec::new();
    for c in daten.characters {
        knoten.push(NetzKnoten {
            id: format!("character:{}", c.id),
            typ: KnotenTyp::Character,
            name: c.name.to_string(),
            eintrag_id: c.id,
        });
    }
    for n in daten.npcs {
        knoten.push(NetzKnoten {
            id: format!("npc:{}", n.id),
            typ: KnotenTyp::Npc,
            name: n.name.to_string(),
            eintrag_id: n.id,
        });
    }
    for l in daten.locations {
        knoten.push(NetzKnoten {
            id: format!("location:{}", l.id),
            typ: KnotenTyp::Location,
            name: l.name.to_string(),
            eintrag_id: l.id,
        });
    }
    for f in daten.factions {
        knoten.push(NetzKnoten {
            id: format!("faction:{}", f.id),
            typ: KnotenTyp::Faction,
            name: f.name.to_string(),
            eintrag_id: f.id,
        });
    }
    for s in daten.scenes {
        knoten.push(NetzKnoten {
            id: format!("scene:{}", s.id),
            typ: KnotenTyp::Scene,
            name: s.title.to_string(),
            eintrag_id: s.id,
        });
    }

    let vorhanden: HashSet<&str> = knoten.iter().map(|k| k.id.as_str()).collect();
    let mut kanten_set: BTreeSet<(String, String)> = BTreeSet::new();

    let mut verbinde = |a: String, b: String| {
        if a == b || !vorhanden.contains(a.as_str()) || !vorhanden.contains(b.as_str()) {
            return;
        }
        if a < b {
            kanten_set.insert((a, b));
        } else {
            kanten_set.insert((b, a));
        }
    };

    let fraktion_nach_name: HashMap<String, i64> = daten
        .factions
        .iter()
        .map(|f| (f.name.trim().to_lowercase(), f.id))
        .collect();

    for n in daten.npcs {
        if let Some(loc_id) = n.location_id {
            verbinde(format!("npc:{}", n.id), format!("location:{loc_id}"));
        }
        if let Some(&fac_id) = fraktion_nach_name.get(&n.faction.trim().to_lowercase()) {
            verbinde(format!("npc:{}", n.id), format!("faction:{fac_id}"));
        }
        for b in n.relationships {
            verbinde(
                format!("npc:{}", n.id),
                format!("{}:{}", b.typ.as_str(), b.id),
            );
        }
    }
    for l in daten.locations {
        for &npc_id in l.linked_npc_ids {
            verbinde(format!("location:{}", l.id), format!("npc:{npc_id}"));
        }
    }
    for f in daten.factions {
        for &npc_id in f.related_npc_ids {
            verbinde(format!("faction:{}", f.id), format!("npc:{npc_id}"));
        }
    }
    for c in daten.characters {
        for b in c.relationships {
            verbinde(
                format!("character:{}", c.id),
                format!("{}:{}", b.typ.as_str(), b.id),
            );
        }
    }
    for s in daten.scenes {
        for &npc_id in s.linked_npc_ids {
            verbinde(format!("scene:{}", s.id), format!("npc:{npc_id}"));
        }
        if let Some(loc_id) = s.linked_location_id {
            verbinde(format!("scene:{}", s.id), format!("location:{loc_id}"));
        }
    }

    NetzGraph {
        knoten,
        kanten: kanten_set.into_iter().collect(),
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct NetzPunkt {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Copy)]
pub struct LayoutOptionen {
    pub breite: f64,
    pub hoehe: f64,
    pub schritte: usize,
}

impl Default for LayoutOptionen {
    fn default() -> Self {
        Self {
            breite: 1000.0,
            hoehe: 700.0,
            schritte: 300,
        }
    }
}

/// Kräftebasiertes Layout (Fruchterman-Reingold), deterministisch ausgehend
/// von einer Kreisanordnung.
pub fn layout_netz(
    knoten: &[NetzKnoten],
    kanten: &[(String, String)],
    opt: LayoutOptionen,
) -> BTreeMap<String, NetzPunkt> {
    let n = knoten.len();
    if n == 0 {
        return BTreeMap::new();
    }

    let mut x = vec![0.0_f64; n];
    let mut y = vec![0.0_f64; n];
    for i in 0..n {
        let winkel = (2.0 * std::f64::consts::PI * i as f64) / n as f64;
        x[i] = opt.breite / 2.0 + (opt.breite / 3.0) * winkel.cos();
        y[i] = opt.hoehe / 2.0 + (opt.hoehe / 3.0) * winkel.sin();
    }

    let ergebnis = |xs: &[f64], ys: &[f64]| -> BTreeMap<String, NetzPunkt> {
        knoten
            .iter()
            .enumerate()
            .map(|(i, k)| (k.id.clone(), NetzPunkt { x: xs[i], y: ys[i] }))
            .collect()
    };

    if n == 1 {
        return ergebnis(&x, &y);
    }

    let index: HashMap<&str, usize> = knoten
        .iter()
        .enumerate()
        .map(|(i, k)| (k.id.as_str(), i))
        .collect();
    let paare: Vec<(usize, usize)> = kanten
        .iter()
        .filter_map(|(von, zu)| Some((*index.get(von.as_str())?, *index.get(zu.as_str())?)))
        .collect();

    let ideal = ((opt.breite * opt.hoehe) / n as f64).sqrt() * 0.8;
    let ideal = ideal.min(160.0);
    let ideal2 = ideal * ideal;
    let mut temperatur = opt.breite / 10.0;
    let rand = 40.0_f64;
    let mut vx = vec![0.0_f64; n];
    let mut vy = vec![0.0_f64; n];

    for _ in 0..opt.schritte {
        vx.fill(0.0);
        vy.fill(0.0);
        for i in 0..n {
            for j in (i + 1)..n {
                let mut dx = x[i] - x[j];
                let mut dy = y[i] - y[j];
                if dx == 0.0 && dy == 0.0 {
                    dx = 0.01 * (i as f64 - j as f64);
                    dy = 0.01;
                }
                let f = ideal2 / (dx * dx + dy * dy);
                vx[i] += dx * f;
                vy[i] += dy * f;
                vx[j] -= dx * f;
                vy[j] -= dy * f;
            }
        }
        for &(a, b) in &paare {
            let dx = x[a] - x[b];
            let dy = y[a] - y[b];
            let f = (dx * dx + dy * dy).sqrt().max(0.01) / ideal;
            vx[a] -= dx * f;
            vy[a] -= dy * f;
            vx[b] += dx * f;
            vy[b] += dy * f;
        }
        for i in 0..n {
            let laenge = (vx[i] * vx[i] + vy[i] * vy[i]).sqrt().max(0.01);
            let schrittweite = laenge.min(temperatur) / laenge;
            x[i] = (x[i] + vx[i] * schrittweite).clamp(rand, opt.breite - rand);
            y[i] = (y[i] + vy[i] * schrittweite).clamp(rand, opt.hoehe - rand);
        }
        temperatur = (temperatur * 0.98).max(1.0);
    }

    ergebnis(&x, &y)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verbindet_ohne_doppel_und_ignoriert_geloeschtes() {
        let npcs = [
            NetzNpc {
                id: 1,
                name: "Bela",
                location_id: Some(10),
                faction: " krämergilde ",
                relationships: &[],
            },
            NetzNpc {
                id: 2,
                name: "Bram",
                location_id: Some(99),
                faction: "",
                relationships: &[],
            },
        ];
        let locations = [NetzOrt {
            id: 10,
            name: "Ravenna",
            linked_npc_ids: &[1, 2],
        }];
        let factions = [NetzFraktion {
            id: 20,
            name: "Krämergilde",
            related_npc_ids: &[1],
        }];
        let scenes = [NetzSzene {
            id: 30,
            title: "Hafen",
            linked_npc_ids: &[2],
            linked_location_id: Some(10),
        }];

        let graph = baue_netz(&NetzDaten {
            characters: &[],
            npcs: &npcs,
            locations: &locations,
            factions: &factions,
            scenes: &scenes,
        });
        assert_eq!(graph.knoten.len(), 5);
        let kanten_text: Vec<String> = graph
            .kanten
            .iter()
            .map(|(a, b)| format!("{a} {b}"))
            .collect();
        assert_eq!(
            kanten_text,
            vec![
                "faction:20 npc:1",
                "location:10 npc:1",
                "location:10 npc:2",
                "location:10 scene:30",
                "npc:2 scene:30",
            ]
        );
    }

    #[test]
    fn layout_ist_deterministisch_und_innerhalb_der_flaeche() {
        let knoten = vec![
            NetzKnoten {
                id: "a".to_string(),
                typ: KnotenTyp::Npc,
                name: "A".to_string(),
                eintrag_id: 1,
            },
            NetzKnoten {
                id: "b".to_string(),
                typ: KnotenTyp::Npc,
                name: "B".to_string(),
                eintrag_id: 2,
            },
            NetzKnoten {
                id: "c".to_string(),
                typ: KnotenTyp::Npc,
                name: "C".to_string(),
                eintrag_id: 3,
            },
        ];
        let kanten = vec![("a".to_string(), "b".to_string())];
        let opt = LayoutOptionen {
            breite: 800.0,
            hoehe: 600.0,
            schritte: 300,
        };
        let a = layout_netz(&knoten, &kanten, opt);
        let b = layout_netz(&knoten, &kanten, opt);
        assert_eq!(a, b);
        for p in a.values() {
            assert!((40.0..=760.0).contains(&p.x));
            assert!((40.0..=560.0).contains(&p.y));
        }
        let dist = |p: &str, q: &str| {
            let pa = a[p];
            let pb = a[q];
            (pa.x - pb.x).hypot(pa.y - pb.y)
        };
        assert!(dist("a", "b") < dist("a", "c"));
    }

    #[test]
    fn beziehungen_lesen_verbinden_und_benennen() {
        let roh = r#"[{"typ":"npc","id":1,"text":" schuldet Geld "},{"typ":"item","id":2},"Freitext",{"typ":"npc","id":"3"}]"#;
        assert_eq!(
            lese_beziehungen_json(roh),
            vec![Beziehung {
                typ: BeziehungsTyp::Npc,
                id: 1,
                text: "schuldet Geld".to_string(),
            }]
        );
        assert!(lese_beziehungen_json("kaputt").is_empty());

        let npcs = [NetzNpc {
            id: 1,
            name: "Bela",
            location_id: None,
            faction: "",
            relationships: &[],
        }];
        let rels_a = [
            Beziehung {
                typ: BeziehungsTyp::Npc,
                id: 1,
                text: String::new(),
            },
            Beziehung {
                typ: BeziehungsTyp::Character,
                id: 8,
                text: String::new(),
            },
            Beziehung {
                typ: BeziehungsTyp::Faction,
                id: 99,
                text: String::new(),
            },
        ];
        let chars = [
            NetzCharakter {
                id: 7,
                name: "Alrik",
                relationships: &rels_a,
            },
            NetzCharakter {
                id: 8,
                name: "Bela",
                relationships: &[],
            },
        ];
        let graph = baue_netz(&NetzDaten {
            characters: &chars,
            npcs: &npcs,
            ..Default::default()
        });
        let von_alrik: Vec<String> = graph
            .kanten
            .iter()
            .filter(|(a, b)| a == "character:7" || b == "character:7")
            .map(|(a, b)| format!("{a} {b}"))
            .collect();
        assert_eq!(
            von_alrik,
            vec!["character:7 character:8", "character:7 npc:1"]
        );

        let npc_ziele = [NetzZielEintrag {
            id: 1,
            name: "Bela",
        }];
        let ziele = NetzZiele {
            npcs: &npc_ziele,
            ..Default::default()
        };
        assert_eq!(
            beziehungs_ziel_name(
                &Beziehung {
                    typ: BeziehungsTyp::Npc,
                    id: 1,
                    text: String::new()
                },
                &ziele
            ),
            Some("Bela")
        );
        assert_eq!(
            beziehungs_ziel_name(
                &Beziehung {
                    typ: BeziehungsTyp::Npc,
                    id: 42,
                    text: String::new()
                },
                &ziele
            ),
            None
        );
    }
}
