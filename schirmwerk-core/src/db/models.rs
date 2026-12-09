//! Datenmodelle der Kampagnen- und Bestiarium-Datenbank.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::begegnungen::Begegnung;
use crate::bestiary::Angriff;
use crate::beziehungsnetz::Beziehung;
use crate::regelwerk::{BegabungWerte, SkillKategorien, VorNachteil};
use crate::ziele::PersoenlichesZiel;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Character {
    pub id: i64,
    pub name: String,
    pub age: Option<i64>,
    pub profession: String,
    pub background: String,
    pub hp_current: i64,
    pub hp_max: i64,
    pub skills: SkillKategorien,
    pub inventory: Vec<String>,
    pub relationships: Vec<Beziehung>,
    pub notes: String,
    pub is_player_character: bool,
    pub begabungen: BegabungWerte,
    pub geistesblitz_verbraucht: BegabungWerte,
    pub vor_nachteile: Vec<VorNachteil>,
    pub ziele: Vec<PersoenlichesZiel>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Npc {
    pub id: i64,
    pub name: String,
    pub role: String,
    pub description: String,
    pub motivation: String,
    pub disposition: String,
    pub faction: String,
    pub category: String,
    pub hp_current: i64,
    pub hp_max: i64,
    pub skills: BTreeMap<String, Value>,
    pub attacks: Vec<Angriff>,
    pub specials: String,
    pub location_id: Option<i64>,
    pub notes: String,
    pub relationships: Vec<Beziehung>,
    pub bekannt: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StoryScene {
    pub id: i64,
    pub title: String,
    pub description: String,
    pub act: i64,
    pub chapter: i64,
    pub sort_order: i64,
    pub status: String,
    pub dm_notes: String,
    pub linked_npc_ids: Vec<i64>,
    pub linked_location_id: Option<i64>,
    pub reminder: String,
    pub mood: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlotHook {
    pub id: i64,
    pub description: String,
    pub resolved: bool,
    pub linked_scene_ids: Vec<i64>,
    pub sort_order: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Location {
    pub id: i64,
    pub name: String,
    pub description: String,
    pub atmosphere: String,
    #[serde(rename = "type")]
    pub loc_type: String,
    pub marker_x: Option<f64>,
    pub marker_y: Option<f64>,
    pub secrets: String,
    pub linked_npc_ids: Vec<i64>,
    pub map_id: Option<i64>,
    pub encounters: Vec<Begegnung>,
    pub bekannt: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Session {
    pub id: i64,
    pub session_number: Option<i64>,
    pub date: Option<String>,
    pub players_present: Vec<String>,
    pub summary: String,
    pub decisions: String,
    pub cliffhanger: String,
    pub linked_scene_ids: Vec<i64>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Note {
    pub id: i64,
    pub folder: String,
    pub title: String,
    pub content: String,
    pub tags: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Quest {
    pub id: i64,
    pub title: String,
    pub description: String,
    pub status: String,
    pub reward: String,
    pub priority: String,
    pub sort_order: i64,
    pub deadline_minutes: Option<i64>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Faction {
    pub id: i64,
    pub name: String,
    pub description: String,
    pub alignment: String,
    pub goals: String,
    pub secrets: String,
    pub related_npc_ids: Vec<i64>,
    pub sort_order: i64,
    pub reputation: i64,
    pub bekannt: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Item {
    pub id: i64,
    pub name: String,
    pub category: String,
    pub rarity: String,
    pub description: String,
    pub effect: String,
    pub value: String,
    pub quantity: i64,
    pub location_id: Option<i64>,
    pub notes: String,
    pub tags: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Clue {
    pub id: i64,
    pub title: String,
    pub text: String,
    pub revealed: bool,
    pub revealed_at: Option<String>,
    pub linked_scene_id: Option<i64>,
    pub linked_location_id: Option<i64>,
    pub notes: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Handout {
    pub id: i64,
    pub title: String,
    pub text: String,
    pub image_path: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ChronicleEntry {
    pub id: i64,
    pub text: String,
    pub world_minutes: Option<i64>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RandomTable {
    pub id: i64,
    pub name: String,
    pub entries: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct MapEntry {
    pub id: i64,
    pub name: String,
    pub image_path: String,
    pub fog: String,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HallOfFameEntry {
    pub id: i64,
    pub name: String,
    pub art: String,
    pub datum: String,
    pub letzte_worte: String,
    pub taten: String,
    pub charakter: Value,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DiceLogEntry {
    pub id: i64,
    pub session_id: Option<i64>,
    pub timestamp: String,
    pub character_name: String,
    pub skill_name: String,
    pub skill_value: Option<i64>,
    pub roll_result: i64,
    pub formula: String,
    pub outcome: String,
    pub hidden: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ChatMessage {
    pub id: i64,
    pub role: String,
    pub content: String,
    pub thread: String,
    pub request_id: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ChangelogEntry {
    pub id: i64,
    pub timestamp: String,
    pub entity_type: Option<String>,
    pub entity_id: Option<i64>,
    pub action: Option<String>,
    pub old_value: Option<String>,
    pub new_value: Option<String>,
    pub source: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SearchResult {
    #[serde(rename = "type")]
    pub entity_type: String,
    #[serde(rename = "typeLabel")]
    pub type_label: String,
    pub id: i64,
    pub title: String,
    pub snippet: String,
    pub score: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ItemTemplate {
    pub id: i64,
    pub name: String,
    pub category: String,
    pub rarity: String,
    pub value: String,
    pub description: String,
    pub effect: String,
    pub tags: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FacetCount {
    pub wert: String,
    pub anzahl: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct BestiaryFacets {
    pub settings: Vec<FacetCount>,
    pub species: Vec<FacetCount>,
    pub combat_roles: Vec<FacetCount>,
    pub environments: Vec<FacetCount>,
    pub occurrences: Vec<FacetCount>,
    pub tags: Vec<FacetCount>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BildStatistik {
    pub bilder: usize,
    pub bilder_bytes: usize,
    pub verwaist: usize,
    pub verwaist_bytes: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BildDateipfadEintrag {
    pub tabelle: String,
    pub id: i64,
    pub image_path: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UndoResult {
    pub ok: bool,
    pub message: Option<String>,
}

impl UndoResult {
    pub fn success() -> Self {
        Self { ok: true, message: None }
    }

    pub fn err(msg: impl Into<String>) -> Self {
        Self { ok: false, message: Some(msg.into()) }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct QuelleUndoResult {
    pub ok: bool,
    pub anzahl: usize,
    pub fehler: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UebernahmeEintrag {
    pub id: i64,
    pub titel: String,
}
