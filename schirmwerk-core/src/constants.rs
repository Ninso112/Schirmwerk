//! Geteilte Fachkonstanten für Schirmwerk.

use serde::{Deserialize, Serialize};
use std::fmt;

/// Die drei Grundbegabungen im „How to be a Hero“-Regelwerk.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Begabung {
    Wissen,
    Soziales,
    Handeln,
}

impl Begabung {
    /// Alle drei Begabungen in kanonischer Reihenfolge.
    pub const ALLE: [Begabung; 3] = [Begabung::Wissen, Begabung::Soziales, Begabung::Handeln];

    /// Deutscher Anzeigename (gleichzeitig Schlüssel in JSON/DB).
    pub const fn as_str(self) -> &'static str {
        match self {
            Begabung::Wissen => "Wissen",
            Begabung::Soziales => "Soziales",
            Begabung::Handeln => "Handeln",
        }
    }

    /// Erkennt eine Begabung unabhängig von Groß-/Kleinschreibung und Leerzeichen.
    pub fn parse(input: &str) -> Option<Self> {
        match input.trim().to_lowercase().as_str() {
            "wissen" => Some(Begabung::Wissen),
            "soziales" => Some(Begabung::Soziales),
            "handeln" => Some(Begabung::Handeln),
            _ => None,
        }
    }
}

impl fmt::Display for Begabung {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

pub const SCENE_STATUS_PLANNED: &str = "Geplant";
pub const SCENE_STATUS_ACTIVE: &str = "Aktiv";
pub const SCENE_STATUS_DONE: &str = "Abgeschlossen";
pub const SCENE_STATUS_SKIPPED: &str = "Übersprungen";

pub const SCENE_STATUSES: &[&str] = &[
    SCENE_STATUS_PLANNED,
    SCENE_STATUS_ACTIVE,
    SCENE_STATUS_DONE,
    SCENE_STATUS_SKIPPED,
];

pub const QUEST_STATUS_ACTIVE: &str = "Aktiv";
pub const QUEST_STATUS_COMPLETED: &str = "Abgeschlossen";
pub const QUEST_STATUS_FAILED: &str = "Fehlgeschlagen";
pub const QUEST_STATUS_PAUSED: &str = "Pausiert";

pub const QUEST_STATUSES: &[&str] = &[
    QUEST_STATUS_ACTIVE,
    QUEST_STATUS_COMPLETED,
    QUEST_STATUS_FAILED,
    QUEST_STATUS_PAUSED,
];

pub const NPC_DISPOSITION_FRIENDLY: &str = "Freundlich";
pub const NPC_DISPOSITION_NEUTRAL: &str = "Neutral";
pub const NPC_DISPOSITION_HOSTILE: &str = "Feindlich";
pub const NPC_DISPOSITION_UNKNOWN: &str = "Unbekannt";

pub const NPC_DISPOSITIONS: &[&str] = &[
    NPC_DISPOSITION_FRIENDLY,
    NPC_DISPOSITION_NEUTRAL,
    NPC_DISPOSITION_HOSTILE,
    NPC_DISPOSITION_UNKNOWN,
];

pub const NPC_CATEGORY_STORY: &str = "Story-NPC";
pub const NPC_CATEGORY_ENEMY: &str = "Gegner";
pub const NPC_CATEGORY_EXTRA: &str = "Statist";

pub const NPC_CATEGORIES: &[&str] = &[NPC_CATEGORY_STORY, NPC_CATEGORY_ENEMY, NPC_CATEGORY_EXTRA];

pub const SKILL_CATEGORIES: &[&str] = &["Wissen", "Soziales", "Handeln"];

pub const QUEST_PRIORITIES: &[&str] = &["Niedrig", "Normal", "Kritisch"];

pub const ITEM_CATEGORIES: &[&str] = &[
    "Waffe",
    "Rüstung",
    "Ausrüstung",
    "Verbrauchsgut",
    "Schriftstück",
    "Wertgegenstand",
    "Sonstiges",
];

pub const ITEM_RARITIES: &[&str] = &["Gewöhnlich", "Ungewöhnlich", "Selten", "Einzigartig"];

pub const TEMPLATE_DIFFICULTIES: &[&str] = &["Harmlos", "Leicht", "Mittel", "Schwer", "Tödlich"];

pub const SETTING_SUGGESTIONS: &[&str] = &[
    "Allgemein",
    "Fantasy",
    "Mittelalter",
    "Gegenwart",
    "Horror",
    "Science-Fiction",
    "Cyberpunk",
    "Endzeit",
    "Steampunk",
    "Western",
];

pub const SPECIES_SUGGESTIONS: &[&str] = &[
    "Mensch",
    "Ork",
    "Elf",
    "Zwerg",
    "Tier",
    "Bestie",
    "Untot",
    "Dämon",
    "Konstrukt",
    "Roboter",
    "Mutant",
    "Pflanze",
    "Geist",
    "Unbekannt",
];

pub const COMBAT_ROLE_SUGGESTIONS: &[&str] = &[
    "Anführer",
    "Handlanger",
    "Nahkämpfer",
    "Schütze",
    "Späher",
    "Bestie",
    "Unterstützer",
    "Belagerer",
    "Unbestimmt",
];

pub const ENVIRONMENT_SUGGESTIONS: &[&str] = &[
    "Überall",
    "Stadt",
    "Wald",
    "Gebirge",
    "Untergrund",
    "Wasser",
    "Sumpf",
    "Wüste",
    "Ödland",
    "Ruinen",
    "Innenräume",
];

pub const OCCURRENCE_SUGGESTIONS: &[&str] =
    &["Einzelgänger", "Paar", "Kleine Gruppe", "Rudel", "Horde"];

pub const FACTION_ALIGNMENTS: &[&str] = &["Gut", "Neutral", "Böse", "Unbekannt"];

pub const LOCATION_TYPES: &[&str] = &[
    "Ort",
    "Stadt",
    "Dorf",
    "Dungeon",
    "Wildnis",
    "Gebäude",
    "Taverne",
    "Burg",
    "Ruine",
    "Sonstiges",
];

/// Maximale Werkzeug-Durchläufe pro KI-Antwort.
pub const MAX_TOOL_ITERATIONS: usize = 5;

/// Wie viele Nachrichten des Chatverlaufs das Modell je Anfrage sieht.
pub const MAX_VERLAUF_NACHRICHTEN: usize = 40;
