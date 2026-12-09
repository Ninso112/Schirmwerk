//! Spielwelt-Kalender: Tag und Uhrzeit der Spielwelt plus Wetter.
//! Gezählt wird in Minuten seit Tag 1, 00:00 — ohne Monate und Jahre,
//! damit er zu jedem Setting passt.

use serde::{Deserialize, Serialize};

use crate::constants::QUEST_STATUS_ACTIVE;

pub const KALENDER_META_KEY: &str = "worldCalendar";

const TAG: i64 = 24 * 60;
const MORGEN: i64 = 7 * 60;
const STANDARD_MINUTEN: i64 = 8 * 60;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Kalender {
    pub enabled: bool,
    pub minuten: i64,
    pub wetter: String,
}

impl Default for Kalender {
    fn default() -> Self {
        Self {
            enabled: false,
            minuten: STANDARD_MINUTEN,
            wetter: String::new(),
        }
    }
}

/// Unlesbares oder Fehlendes wird zu `"aus, Tag 1, 08:00"`.
pub fn lese_kalender(roh: Option<&str>) -> Kalender {
    let Some(text) = roh.filter(|s| !s.is_empty()) else {
        return Kalender::default();
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(text) else {
        return Kalender::default();
    };
    let minuten = val
        .get("minuten")
        .and_then(|v| v.as_i64())
        .filter(|&m| m >= 0)
        .unwrap_or(STANDARD_MINUTEN);
    let enabled = val
        .get("enabled")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let wetter = val
        .get("wetter")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    Kalender {
        enabled,
        minuten,
        wetter,
    }
}

pub fn schreibe_kalender(k: &Kalender) -> String {
    serde_json::to_string(k).unwrap_or_else(|_| "{}".to_string())
}

pub fn vorstellen(k: &Kalender, delta_minuten: i64) -> Kalender {
    Kalender {
        enabled: k.enabled,
        minuten: (k.minuten + delta_minuten).max(0),
        wetter: k.wetter.clone(),
    }
}

/// Zum nächsten 07:00 — heute, falls es noch davor ist.
pub fn naechster_morgen(k: &Kalender) -> Kalender {
    let heute = k.minuten - (k.minuten % TAG);
    let ziel = if k.minuten < heute + MORGEN {
        heute + MORGEN
    } else {
        heute + TAG + MORGEN
    };
    Kalender {
        enabled: k.enabled,
        minuten: ziel,
        wetter: k.wetter.clone(),
    }
}

/// Setzt Tag und Uhrzeit aus Text wie `"3 14:30"` oder `"Tag 3, 14:30"`; `None` bei Unsinn.
pub fn setze_zeit(k: &Kalender, text: &str) -> Option<Kalender> {
    let mut chars = text.char_indices().peekable();

    // Erste Ziffernfolge: Tag
    while let Some(&(_, c)) = chars.peek() {
        if c.is_ascii_digit() {
            break;
        }
        chars.next();
    }
    let tag_start = chars.peek()?.0;
    while let Some(&(_, c)) = chars.peek() {
        if !c.is_ascii_digit() {
            break;
        }
        chars.next();
    }
    let tag_end = chars.peek().map(|&(idx, _)| idx).unwrap_or(text.len());
    let tag: i64 = text[tag_start..tag_end].parse().ok()?;

    // Mindestens ein Trennzeichen bis zur Uhrzeit `HH:MM`
    let mut sep_count = 0usize;
    while let Some(&(_, c)) = chars.peek() {
        if c.is_ascii_digit() {
            break;
        }
        sep_count += 1;
        chars.next();
    }
    if sep_count == 0 {
        return None;
    }

    let stunde_start = chars.peek()?.0;
    let mut stunde_digits = 0usize;
    while let Some(&(_, c)) = chars.peek() {
        if !c.is_ascii_digit() || stunde_digits == 2 {
            break;
        }
        stunde_digits += 1;
        chars.next();
    }
    if stunde_digits == 0 {
        return None;
    }
    let stunde_end = chars.peek().map(|&(idx, _)| idx).unwrap_or(text.len());
    let stunde: i64 = text[stunde_start..stunde_end].parse().ok()?;

    // Erwartet ':'
    if chars.next()?.1 != ':' {
        return None;
    }

    let min_start = chars.peek()?.0;
    let mut min_digits = 0usize;
    while let Some(&(_, c)) = chars.peek() {
        if !c.is_ascii_digit() || min_digits == 2 {
            break;
        }
        min_digits += 1;
        chars.next();
    }
    if min_digits != 2 {
        return None;
    }
    let min_end = chars.peek().map(|&(idx, _)| idx).unwrap_or(text.len());
    let minute: i64 = text[min_start..min_end].parse().ok()?;

    if tag < 1 || stunde > 23 || minute > 59 {
        return None;
    }
    Some(Kalender {
        enabled: k.enabled,
        minuten: (tag - 1) * TAG + stunde * 60 + minute,
        wetter: k.wetter.clone(),
    })
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ZeitTeile {
    pub tag: i64,
    pub uhrzeit: String,
    pub tageszeit: &'static str,
}

/// Anzeigeteile: Tag, Uhrzeit und der Übersetzungsschlüssel der Tageszeit.
pub fn zeit_teile(minuten: i64) -> ZeitTeile {
    let m = minuten.max(0);
    let tag = m / TAG + 1;
    let im_tag = m % TAG;
    let stunde = im_tag / 60;
    let uhrzeit = format!("{stunde:02}:{:02}", im_tag % 60);
    let tageszeit = if stunde < 5 {
        "kalNight"
    } else if stunde < 10 {
        "kalMorning"
    } else if stunde < 14 {
        "kalNoon"
    } else if stunde < 18 {
        "kalAfternoon"
    } else if stunde < 22 {
        "kalEvening"
    } else {
        "kalNight"
    };
    ZeitTeile {
        tag,
        uhrzeit,
        tageszeit,
    }
}

/// Übersetzer-Callback für formatierte Zeittexte.
pub type Uebersetzer<'a> = &'a dyn Fn(&str, &[(&str, &str)]) -> String;

/// Nur die Zeit, z. B. für Chronik-Einträge: `"Tag 3, 14:30 (Nachmittag)"`.
pub fn zeit_text(minuten: i64, t: Uebersetzer<'_>) -> String {
    let teile = zeit_teile(minuten);
    let tageszeit = t(teile.tageszeit, &[]);
    let tag_str = teile.tag.to_string();
    t(
        "kalLine",
        &[
            ("tag", &tag_str),
            ("uhrzeit", &teile.uhrzeit),
            ("tageszeit", &tageszeit),
        ],
    )
}

/// Eine Zeile wie `"Tag 3, 14:30 (Nachmittag) · Regen"`.
pub fn beschreibe_zeit(k: &Kalender, t: Uebersetzer<'_>) -> String {
    let zeit = zeit_text(k.minuten, t);
    if k.wetter.is_empty() {
        zeit
    } else {
        format!("{zeit} · {}", k.wetter)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct QuestFrist<'a> {
    pub id: i64,
    pub title: &'a str,
    pub status: &'a str,
    pub deadline_minutes: Option<i64>,
}

/// Aktive Quests, deren Frist beim Vorstellen von `vorher` auf `nachher`
/// verstrichen ist — genau einmal, beim Überschreiten.
pub fn verstrichene_fristen<'a>(
    quests: &'a [QuestFrist<'a>],
    vorher: i64,
    nachher: i64,
) -> Vec<&'a QuestFrist<'a>> {
    quests
        .iter()
        .filter(|q| {
            q.status == QUEST_STATUS_ACTIVE
                && q.deadline_minutes
                    .is_some_and(|d| d > vorher && d <= nachher)
        })
        .collect()
}

/// Nächste noch offene Frist einer aktiven Quest, oder `None`.
pub fn naechste_frist<'a>(quests: &'a [QuestFrist<'a>], jetzt: i64) -> Option<&'a QuestFrist<'a>> {
    quests
        .iter()
        .filter(|q| {
            q.status == QUEST_STATUS_ACTIVE && q.deadline_minutes.is_some_and(|d| d > jetzt)
        })
        .min_by_key(|q| q.deadline_minutes.unwrap_or(i64::MAX))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn um(tag: i64, h: i64, m: i64) -> Kalender {
        Kalender {
            enabled: true,
            minuten: (tag - 1) * TAG + h * 60 + m,
            wetter: String::new(),
        }
    }

    fn de_t(key: &str, params: &[(&str, &str)]) -> String {
        match key {
            "kalNight" => "Nacht".to_string(),
            "kalMorning" => "Morgen".to_string(),
            "kalNoon" => "Mittag".to_string(),
            "kalAfternoon" => "Nachmittag".to_string(),
            "kalEvening" => "Abend".to_string(),
            "kalLine" => {
                let mut out = "Tag {tag}, {uhrzeit} ({tageszeit})".to_string();
                for (k, v) in params {
                    out = out.replace(&format!("{{{k}}}"), v);
                }
                out
            }
            other => other.to_string(),
        }
    }

    #[test]
    fn ohne_eintrag_aus_und_beginnt_tag_1_08_00() {
        assert_eq!(
            lese_kalender(None),
            Kalender {
                enabled: false,
                minuten: 480,
                wetter: String::new(),
            }
        );
        assert!(!lese_kalender(Some("kaputt")).enabled);
    }

    #[test]
    fn uebersteht_hin_und_rueckweg() {
        let mut k = um(3, 14, 30);
        k.wetter = "Regen".to_string();
        assert_eq!(lese_kalender(Some(&schreibe_kalender(&k))), k);
    }

    #[test]
    fn rechnet_ueber_mitternacht_in_naechsten_tag() {
        assert_eq!(
            zeit_teile(vorstellen(&um(1, 22, 0), 4 * 60).minuten),
            ZeitTeile {
                tag: 2,
                uhrzeit: "02:00".to_string(),
                tageszeit: "kalNight",
            }
        );
        assert_eq!(vorstellen(&um(1, 0, 5), -60).minuten, 0);
    }

    #[test]
    fn springt_zum_naechsten_morgen() {
        assert_eq!(zeit_teile(naechster_morgen(&um(2, 3, 0)).minuten).tag, 2);
        let m2 = zeit_teile(naechster_morgen(&um(2, 7, 0)).minuten);
        assert_eq!(m2.tag, 3);
        assert_eq!(m2.uhrzeit, "07:00");
    }

    #[test]
    fn setzt_zeit_aus_text_und_weist_unsinn_ab() {
        let z = zeit_teile(setze_zeit(&um(1, 0, 0), "Tag 3, 14:30").unwrap().minuten);
        assert_eq!(z.tag, 3);
        assert_eq!(z.uhrzeit, "14:30");
        assert_eq!(setze_zeit(&um(1, 0, 0), "3 25:00"), None);
        assert_eq!(setze_zeit(&um(1, 0, 0), "morgen"), None);
    }

    #[test]
    fn beschreibt_zeit_mit_tageszeit_und_wetter() {
        let mut k = um(3, 14, 30);
        k.wetter = "Regen".to_string();
        assert_eq!(
            beschreibe_zeit(&k, &de_t),
            "Tag 3, 14:30 (Nachmittag) · Regen"
        );
    }

    #[test]
    fn fristen_erkennung() {
        let quests = [
            QuestFrist {
                id: 1,
                title: "Ritual",
                status: "Aktiv",
                deadline_minutes: Some(600),
            },
            QuestFrist {
                id: 2,
                title: "Erledigt",
                status: "Abgeschlossen",
                deadline_minutes: Some(500),
            },
            QuestFrist {
                id: 3,
                title: "Später",
                status: "Aktiv",
                deadline_minutes: Some(2000),
            },
            QuestFrist {
                id: 4,
                title: "Ohne Frist",
                status: "Aktiv",
                deadline_minutes: None,
            },
        ];

        let ids_1: Vec<i64> = verstrichene_fristen(&quests, 480, 720)
            .iter()
            .map(|q| q.id)
            .collect();
        assert_eq!(ids_1, vec![1]);
        assert!(verstrichene_fristen(&quests, 600, 900).is_empty());
        let ids_all: Vec<i64> = verstrichene_fristen(&quests, 0, 5000)
            .iter()
            .map(|q| q.id)
            .collect();
        assert_eq!(ids_all, vec![1, 3]);

        assert_eq!(naechste_frist(&quests, 480).unwrap().id, 1);
        assert_eq!(naechste_frist(&quests, 600).unwrap().id, 3);
        assert!(naechste_frist(&quests, 3000).is_none());
    }
}
