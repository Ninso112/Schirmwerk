//! Kampagnen-Kontext für den KI-System-Prompt.

use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};

use crate::bestiary::parse_skills_json;
use crate::constants::SCENE_STATUS_ACTIVE;
use crate::kalender::{lese_kalender, Kalender, KALENDER_META_KEY};
use crate::regelwerk::SkillKategorien;
use crate::sicherheit::{lese_sicherheit, Sicherheit, SICHERHEIT_META_KEY};
use crate::tags::{lese_item_filter, ItemFilter, ITEM_FILTER_META_KEY};

use super::kampagne::KampagneDb;
use super::models::StoryScene;
use super::DbResult;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContextCharacter {
    pub id: i64,
    pub name: String,
    pub profession: String,
    pub hp_current: i64,
    pub hp_max: i64,
    pub skills: SkillKategorien,
    pub ziele: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContextNpc {
    pub id: i64,
    pub name: String,
    pub role: String,
    pub category: String,
    pub disposition: String,
    pub faction: String,
    pub hp_current: i64,
    pub hp_max: i64,
    pub bekannt: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContextLocation {
    pub id: i64,
    pub name: String,
    pub description: String,
    pub atmosphere: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContextSession {
    pub id: i64,
    pub session_number: Option<i64>,
    pub date: Option<String>,
    pub summary: String,
    pub cliffhanger: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContextFrist {
    pub title: String,
    pub deadline_minutes: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContextFaction {
    pub name: String,
    pub alignment: String,
    pub reputation: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CampaignContext {
    pub active_campaign: String,
    pub characters: Vec<ContextCharacter>,
    pub npcs: Vec<ContextNpc>,
    pub current_scene: Option<StoryScene>,
    pub location: Option<ContextLocation>,
    pub last_session: Option<ContextSession>,
    pub kalender: Kalender,
    pub fristen: Vec<ContextFrist>,
    pub factions: Vec<ContextFaction>,
    pub sicherheit: Sicherheit,
    pub item_filter: ItemFilter,
}

pub fn build_context(db: &KampagneDb) -> DbResult<CampaignContext> {
    let conn = db.conn();

    let characters = {
        let mut stmt = conn.prepare(
            "SELECT id, name, COALESCE(profession, ''), COALESCE(hp_current, 100),
                    COALESCE(hp_max, 100), COALESCE(skills, '{}'), COALESCE(ziele, '[]')
             FROM characters",
        )?;
        stmt.query_map([], |row| {
            let skills_raw: String = row.get(5)?;
            Ok(ContextCharacter {
                id: row.get(0)?,
                name: row.get(1)?,
                profession: row.get(2)?,
                hp_current: row.get(3)?,
                hp_max: row.get(4)?,
                skills: parse_skills_json(&skills_raw),
                ziele: row.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?
    };

    let npcs = {
        let mut stmt = conn.prepare(
            "SELECT id, name, COALESCE(role, ''), COALESCE(category, 'Story-NPC'),
                    COALESCE(disposition, 'Neutral'), COALESCE(faction, ''),
                    COALESCE(hp_current, 10), COALESCE(hp_max, 10), COALESCE(bekannt, 0)
             FROM npcs",
        )?;
        stmt.query_map([], |row| {
            Ok(ContextNpc {
                id: row.get(0)?,
                name: row.get(1)?,
                role: row.get(2)?,
                category: row.get(3)?,
                disposition: row.get(4)?,
                faction: row.get(5)?,
                hp_current: row.get(6)?,
                hp_max: row.get(7)?,
                bekannt: row.get::<_, i64>(8)? != 0,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?
    };

    let current_scene = db
        .get_all_story_scenes()?
        .into_iter()
        .find(|s| s.status == SCENE_STATUS_ACTIVE);

    let location = if let Some(ref sc) = current_scene {
        if let Some(loc_id) = sc.linked_location_id {
            conn.query_row(
                "SELECT id, name, COALESCE(description, ''), COALESCE(atmosphere, '')
                 FROM locations WHERE id = ?1",
                [loc_id],
                |row| {
                    Ok(ContextLocation {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        description: row.get(2)?,
                        atmosphere: row.get(3)?,
                    })
                },
            )
            .optional()?
        } else {
            None
        }
    } else {
        None
    };

    let last_session = conn
        .query_row(
            "SELECT id, session_number, date, COALESCE(summary, ''), COALESCE(cliffhanger, '')
             FROM sessions ORDER BY created_at DESC, id DESC LIMIT 1",
            [],
            |row| {
                Ok(ContextSession {
                    id: row.get(0)?,
                    session_number: row.get(1)?,
                    date: row.get(2)?,
                    summary: row.get(3)?,
                    cliffhanger: row.get(4)?,
                })
            },
        )
        .optional()?;

    let fristen = {
        let mut stmt = conn.prepare(
            "SELECT title, deadline_minutes FROM quests
             WHERE status = 'Aktiv' AND deadline_minutes IS NOT NULL
             ORDER BY deadline_minutes ASC",
        )?;
        stmt.query_map([], |row| {
            Ok(ContextFrist {
                title: row.get(0)?,
                deadline_minutes: row.get(1)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?
    };

    let factions = {
        let mut stmt = conn.prepare(
            "SELECT name, COALESCE(alignment, 'Unbekannt'), COALESCE(reputation, 0)
             FROM factions ORDER BY sort_order ASC, name ASC",
        )?;
        stmt.query_map([], |row| {
            Ok(ContextFaction {
                name: row.get(0)?,
                alignment: row.get(1)?,
                reputation: row.get(2)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?
    };

    Ok(CampaignContext {
        active_campaign: db.name().to_string(),
        characters,
        npcs,
        current_scene,
        location,
        last_session,
        kalender: lese_kalender(db.get_meta(KALENDER_META_KEY)?.as_deref()),
        fristen,
        factions,
        sicherheit: lese_sicherheit(db.get_meta(SICHERHEIT_META_KEY)?.as_deref()),
        item_filter: lese_item_filter(db.get_meta(ITEM_FILTER_META_KEY)?.as_deref()),
    })
}
