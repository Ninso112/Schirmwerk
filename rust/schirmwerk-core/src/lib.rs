//! Kernlogik für Schirmwerk (How to be a Hero).
//!
//! Enthält die Spielregeln, Würfelauswertung, Welt-Hilfsmittel, Übersetzungen,
//! Datenbank- sowie KI-Werkzeuglogik — komplett ohne UI-Abhängigkeiten.

pub mod abenteuer_import;
pub mod ansehen;
pub mod begegnungen;
pub mod bestiary;
pub mod beziehungsnetz;
pub mod bilder;
pub mod chat_links;
pub mod combat;
pub mod constants;
pub mod db;
pub mod dice;
pub mod fog;
pub mod i18n;
pub mod inventory;
pub mod kalender;
pub mod kampagnen_vorlagen;
pub mod ki_client;
pub mod kompendium;
pub mod konsistenz;
pub mod moral;
pub mod namen;
pub mod patzer;
pub mod pfad_sicherheit;
pub mod pinnwand;
pub mod portraits;
pub mod prompt_template;
pub mod providers;
pub mod random_tables;
pub mod regelsuche;
pub mod regelwerk;
pub mod regelwerk_text;
pub mod rueckblick;
pub mod session_recap;
pub mod sicherheit;
pub mod settings;
pub mod spotlight;
pub mod steigerung;
pub mod stimmung;
pub mod system_prompt;
pub mod tags;
pub mod tool_executor;
pub mod tools;
pub mod verlauf;
pub mod vorbereitung;
pub mod wiki_abenteuer;
pub mod zeit;
pub mod ziele;
