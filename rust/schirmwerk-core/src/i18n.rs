//! Übersetzungen (`locales/*.toml`) und Enum-Anzeige-Schlüssel.

use std::collections::HashMap;
use std::sync::{LazyLock, RwLock};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Locale {
    De,
    En,
}

impl Locale {
    pub fn code(self) -> &'static str {
        match self {
            Locale::De => "de",
            Locale::En => "en",
        }
    }

    pub fn from_code(code: &str) -> Option<Self> {
        match code.trim().to_ascii_lowercase().as_str() {
            "de" => Some(Locale::De),
            "en" => Some(Locale::En),
            _ => None,
        }
    }
}

pub const SUPPORTED_LOCALES: &[Locale] = &[Locale::De, Locale::En];

static DE_DICT: LazyLock<HashMap<String, String>> = LazyLock::new(|| {
    toml::from_str(include_str!("../locales/de.toml")).expect("locales/de.toml ungültig")
});

static EN_DICT: LazyLock<HashMap<String, String>> = LazyLock::new(|| {
    toml::from_str(include_str!("../locales/en.toml")).expect("locales/en.toml ungültig")
});

static CURRENT_LOCALE: RwLock<Locale> = RwLock::new(Locale::De);

pub fn get_locale() -> Locale {
    *CURRENT_LOCALE.read().expect("Locale-Lock vergiftet")
}

pub fn set_locale(locale: Locale) {
    *CURRENT_LOCALE.write().expect("Locale-Lock vergiftet") = locale;
}

pub fn set_locale_code(code: &str) -> bool {
    if let Some(loc) = Locale::from_code(code) {
        set_locale(loc);
        true
    } else {
        false
    }
}

fn dict_for(locale: Locale) -> &'static HashMap<String, String> {
    match locale {
        Locale::De => &DE_DICT,
        Locale::En => &EN_DICT,
    }
}

/// Übersetzt einen Key mit der aktuellen Sprache (mit Rückfall auf Deutsch und Key-Name).
pub fn t(key: &str) -> String {
    t_with(key, &[], get_locale())
}

/// Übersetzt einen Key mit Platzhaltern (`{name}`) und aktueller Sprache.
pub fn t_params(key: &str, params: &[(&str, &str)]) -> String {
    t_with(key, params, get_locale())
}

/// Übersetzt einen Key explizit für eine bestimmte Sprache.
pub fn t_with(key: &str, params: &[(&str, &str)], locale: Locale) -> String {
    let mut text = dict_for(locale)
        .get(key)
        .or_else(|| DE_DICT.get(key))
        .cloned()
        .unwrap_or_else(|| key.to_string());
    for (k, v) in params {
        text = text.replace(&format!("{{{k}}}"), v);
    }
    text
}

/// Bildet gespeicherte deutsche DB-Enum-Werte auf Anzeige-Keys ab, ohne die DB zu verändern.
pub fn enum_key(value: &str) -> &str {
    match value {
        // Szenen- und Quest-Status
        "Geplant" => "statusGeplant",
        "Aktiv" => "statusAktiv",
        "Abgeschlossen" => "statusAbgeschlossen",
        "Übersprungen" => "statusUebersprungen",
        "Fehlgeschlagen" => "statusFehlgeschlagen",
        "Pausiert" => "statusPausiert",
        // NPC-Disposition
        "Freundlich" => "dispFreundlich",
        "Neutral" => "dispNeutral",
        "Feindlich" => "dispFeindlich",
        "Unbekannt" => "dispUnbekannt",
        // NPC-Kategorie
        "Story-NPC" => "catStoryNpc",
        "Gegner" => "catGegner",
        "Statist" => "catStatist",
        // Quest-Priorität
        "Niedrig" => "prioNiedrig",
        "Normal" => "prioNormal",
        "Kritisch" => "prioKritisch",
        // Fraktions-Gesinnung
        "Gut" => "alignGut",
        "Böse" => "alignBoese",
        // Kampf-Statuseffekte
        "Vergiftet" => "buffVergiftet",
        "Betäubt" => "buffBetaeubt",
        "Blutend" => "buffBlutend",
        "Verlangsamt" => "buffVerlangsamt",
        "Geblendet" => "buffGeblendet",
        "Bewusstlos" => "buffBewusstlos",
        // Skill-Kategorien
        "Wissen" => "skillWissen",
        "Soziales" => "skillSoziales",
        "Handeln" => "skillHandeln",
        // Gegenstands-Art
        "Waffe" => "catWaffe",
        "Rüstung" => "catRuestung",
        "Ausrüstung" => "catAusruestung",
        "Verbrauchsgut" => "catVerbrauchsgut",
        "Schriftstück" => "catSchriftstueck",
        "Wertgegenstand" => "catWertgegenstand",
        // Seltenheit
        "Gewöhnlich" => "rarGewoehnlich",
        "Ungewöhnlich" => "rarUngewoehnlich",
        "Selten" => "rarSelten",
        "Einzigartig" => "rarEinzigartig",
        // Ortstypen
        "Ort" => "locOrt",
        "Stadt" => "locStadt",
        "Dorf" => "locDorf",
        "Dungeon" => "locDungeon",
        "Wildnis" => "locWildnis",
        "Gebäude" => "locGebaeude",
        "Taverne" => "locTaverne",
        "Burg" => "locBurg",
        "Ruine" => "locRuine",
        "Sonstiges" => "locSonstiges",
        _ => value,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::constants::{
        NPC_CATEGORIES, NPC_DISPOSITIONS, QUEST_STATUSES, SCENE_STATUSES, SKILL_CATEGORIES,
    };

    #[test]
    fn uebersetzt_de_und_en_mit_platzhaltern() {
        assert_eq!(t_with("save", &[], Locale::De), "Speichern");
        assert_eq!(t_with("save", &[], Locale::En), "Save");
        assert_eq!(
            t_with("activeCampaign", &[("name", "Default")], Locale::De),
            "Aktive Kampagne: Default"
        );
        assert_eq!(t_with("nonExistentKey", &[], Locale::De), "nonExistentKey");
    }

    #[test]
    fn deckt_alle_enum_werte_ab() {
        for w in SCENE_STATUSES
            .iter()
            .chain(QUEST_STATUSES)
            .chain(NPC_DISPOSITIONS)
            .chain(NPC_CATEGORIES)
            .chain(SKILL_CATEGORIES)
        {
            assert_ne!(enum_key(w), *w, "kein Anzeige-Key für {w}");
        }
        assert_eq!(t_with(enum_key("Feindlich"), &[], Locale::En), "Hostile");
        assert_eq!(t_with(enum_key("Eigener Status"), &[], Locale::En), "Eigener Status");
    }

    #[test]
    fn de_und_en_sind_deckungsgleich() {
        let mut nur_de: Vec<&str> = DE_DICT
            .keys()
            .filter(|k| !EN_DICT.contains_key(*k))
            .map(String::as_str)
            .collect();
        let mut nur_en: Vec<&str> = EN_DICT
            .keys()
            .filter(|k| !DE_DICT.contains_key(*k))
            .map(String::as_str)
            .collect();
        nur_de.sort();
        nur_en.sort();
        assert!(nur_de.is_empty(), "fehlt in en.toml: {nur_de:?}");
        assert!(nur_en.is_empty(), "fehlt in de.toml: {nur_en:?}");
        assert!(DE_DICT.len() > 1000);
    }
}
