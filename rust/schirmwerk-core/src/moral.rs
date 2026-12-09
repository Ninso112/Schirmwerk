//! Moral der Gegner im Kampf. Fällt die Hälfte der Gegner oder ihr
//! Anführer, wird eine Moralprobe (W100 gegen Moralwert) vorgeschlagen.

use crate::dice::{ProbeKind, evaluate_w100_detailed};

pub const MORAL_STANDARD: i64 = 50;
/// Abzug, wenn der Anführer gefallen ist.
pub const MORAL_ANFUEHRER_ABZUG: i64 = 20;

const ANFUEHRER_SCHLUESSELWOERTER: &[&str] = &[
    "anführer",
    "anfuehrer",
    "hauptmann",
    "boss",
    "leader",
    "kommandant",
    "häuptling",
];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KampfTeilnehmer<'a> {
    pub id: i64,
    pub is_player: bool,
    pub hp_current: i64,
    pub hp_max: i64,
    pub role: Option<&'a str>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NpcRolle<'a> {
    pub id: i64,
    pub role: &'a str,
}

fn steht_noch(p: &KampfTeilnehmer<'_>) -> bool {
    p.hp_max <= 0 || p.hp_current > 0
}

/// Ist dieser Gegner ein Anführer? Über die Rolle des Teilnehmers oder des NSC.
pub fn ist_anfuehrer(teilnehmer: &KampfTeilnehmer<'_>, npcs: &[NpcRolle<'_>]) -> bool {
    let rolle = teilnehmer
        .role
        .or_else(|| npcs.iter().find(|n| n.id == teilnehmer.id).map(|n| n.role))
        .unwrap_or("");
    let lower = rolle.to_lowercase();
    ANFUEHRER_SCHLUESSELWOERTER
        .iter()
        .any(|wort| lower.contains(wort))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MoralGrund {
    Haelfte,
    Anfuehrer,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MoralAnlass {
    pub grund: MoralGrund,
    pub wert: i64,
}

/// Prüft, ob eine LP-Änderung einen Anlass für eine Moral-Probe geschaffen hat.
/// Nur Übergänge zählen.
pub fn moral_anlass(
    vorher: &[KampfTeilnehmer<'_>],
    nachher: &[KampfTeilnehmer<'_>],
    npcs: &[NpcRolle<'_>],
) -> Option<MoralAnlass> {
    let alt: Vec<&KampfTeilnehmer<'_>> = vorher.iter().filter(|p| !p.is_player).collect();
    let neu: Vec<&KampfTeilnehmer<'_>> = nachher.iter().filter(|p| !p.is_player).collect();
    if neu.len() < 2 {
        return None;
    }

    let gefallener_anfuehrer = neu.iter().any(|p| {
        let frueher = alt.iter().find(|a| a.id == p.id);
        frueher.is_some_and(|a| steht_noch(a)) && !steht_noch(p) && ist_anfuehrer(p, npcs)
    });
    if gefallener_anfuehrer {
        return Some(MoralAnlass {
            grund: MoralGrund::Anfuehrer,
            wert: MORAL_STANDARD - MORAL_ANFUEHRER_ABZUG,
        });
    }

    let haelfte = |liste: &[&KampfTeilnehmer<'_>]| {
        liste.iter().filter(|p| steht_noch(p)).count() * 2 <= liste.len()
    };
    if !haelfte(&alt) && haelfte(&neu) && neu.iter().any(|p| steht_noch(p)) {
        return Some(MoralAnlass {
            grund: MoralGrund::Haelfte,
            wert: MORAL_STANDARD,
        });
    }
    None
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MoralErgebnis {
    pub wurf: i64,
    pub kind: ProbeKind,
    pub haelt: bool,
}

/// Wertet eine Moral-Probe aus: Erfolg bedeutet, die Gegner halten stand.
pub fn moral_probe(wert: i64, wurf: i64) -> MoralErgebnis {
    let kind = evaluate_w100_detailed(wurf, wert, false).kind;
    MoralErgebnis {
        wurf,
        kind,
        haelt: matches!(kind, ProbeKind::Success | ProbeKind::CriticalSuccess),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gegner(id: i64, hp: i64) -> KampfTeilnehmer<'static> {
        KampfTeilnehmer {
            id,
            is_player: false,
            hp_current: hp,
            hp_max: 10,
            role: None,
        }
    }

    fn held() -> KampfTeilnehmer<'static> {
        KampfTeilnehmer {
            id: 1,
            is_player: true,
            hp_current: 50,
            hp_max: 100,
            role: None,
        }
    }

    #[test]
    fn schlaegt_probe_vor_sobald_haelfte_gefallen_und_nur_beim_uebergang() {
        let vorher = [
            held(),
            gegner(1, 10),
            gegner(2, 10),
            gegner(3, 0),
            gegner(4, 10),
        ];
        let nachher = [
            held(),
            gegner(1, 10),
            gegner(2, 0),
            gegner(3, 0),
            gegner(4, 10),
        ];
        assert_eq!(
            moral_anlass(&vorher, &nachher, &[]),
            Some(MoralAnlass {
                grund: MoralGrund::Haelfte,
                wert: 50,
            })
        );
        let danach = [
            held(),
            gegner(1, 0),
            gegner(2, 0),
            gegner(3, 0),
            gegner(4, 10),
        ];
        assert_eq!(moral_anlass(&nachher, &danach, &[]), None);
    }

    #[test]
    fn meldet_gefallenen_anfuehrer_mit_abzug() {
        let npcs = [NpcRolle {
            id: 2,
            role: "Anführer",
        }];
        let vorher = [gegner(1, 10), gegner(2, 10), gegner(3, 10), gegner(4, 10)];
        let nachher = [gegner(1, 10), gegner(2, 0), gegner(3, 10), gegner(4, 10)];
        assert!(ist_anfuehrer(&nachher[1], &npcs));
        assert_eq!(
            moral_anlass(&vorher, &nachher, &npcs),
            Some(MoralAnlass {
                grund: MoralGrund::Anfuehrer,
                wert: 30,
            })
        );
    }

    #[test]
    fn braucht_mindestens_zwei_gegner_und_ueberlebende() {
        assert_eq!(moral_anlass(&[gegner(1, 10)], &[gegner(1, 0)], &[]), None);
        assert_eq!(
            moral_anlass(
                &[gegner(1, 10), gegner(2, 10)],
                &[gegner(1, 0), gegner(2, 0)],
                &[]
            ),
            None
        );
    }

    #[test]
    fn wertet_probe_aus() {
        assert!(moral_probe(50, 30).haelt);
        assert_eq!(
            moral_probe(50, 77),
            MoralErgebnis {
                wurf: 77,
                kind: ProbeKind::Failure,
                haelt: false,
            }
        );
        assert_eq!(
            moral_probe(50, 96),
            MoralErgebnis {
                wurf: 96,
                kind: ProbeKind::CriticalFailure,
                haelt: false,
            }
        );
    }
}
