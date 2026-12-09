//! Gemeinsamer Kompendium- und Rückblick-Export (Markdown + druckbares HTML).

use std::fs;

use schirmwerk_core::db::{get_all_ruhmeshalle, KampagneDb};
use schirmwerk_core::i18n::{get_locale, t_params, t_with};
use schirmwerk_core::kompendium::{
    baue_kompendium, kompendium_als_html, kompendium_als_markdown, KompCharakter, KompChronik,
    KompFraktion, KompHinweis, KompItem, KompNotiz, KompNpc, KompOrt, KompPlotHook, KompQuest,
    KompRuhmeshalle, KompSitzung, KompSzene, KompZufallstabelle, KompendiumDaten,
    KompendiumKapitel,
};
use schirmwerk_core::zeit::heute_lokal;

pub fn save_kapitel_as(
    titel: &str,
    stand: &str,
    kapitel: &[KompendiumKapitel],
    html: bool,
) -> Result<Option<String>, String> {
    let ext = if html { "html" } else { "md" };
    let default_name = format!("{titel}.{ext}");
    let Some(path) = rfd::FileDialog::new()
        .set_file_name(&default_name)
        .add_filter(if html { "HTML" } else { "Markdown" }, &[ext])
        .save_file()
    else {
        return Ok(None);
    };
    let content = if html {
        kompendium_als_html(titel, stand, kapitel)
    } else {
        kompendium_als_markdown(titel, stand, kapitel)
    };
    fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(Some(path.display().to_string()))
}

pub fn export_kampagnen_kompendium(
    db: &KampagneDb,
    fuer_spieler: bool,
    html: bool,
) -> Result<Option<String>, String> {
    let scenes_raw = db.get_all_story_scenes().unwrap_or_default();
    let hooks_raw = db.get_all_plot_hooks(None).unwrap_or_default();
    let chars_raw = db.get_all_characters().unwrap_or_default();
    let hall_raw = get_all_ruhmeshalle(db).unwrap_or_default();
    let npcs_raw = db.get_all_npcs().unwrap_or_default();
    let locs_raw = db.get_all_locations().unwrap_or_default();
    let facs_raw = db.get_all_factions().unwrap_or_default();
    let quests_raw = db.get_all_quests().unwrap_or_default();
    let items_raw = db.get_all_items().unwrap_or_default();
    let clues_raw = db.get_all_clues().unwrap_or_default();
    let chronik_raw = db.get_all_chronicle().unwrap_or_default();
    let sessions_raw = db.get_all_sessions().unwrap_or_default();
    let notes_raw = db.get_all_notes().unwrap_or_default();
    let tables_raw = db.get_all_random_tables().unwrap_or_default();

    let scenes: Vec<KompSzene<'_>> = scenes_raw
        .iter()
        .map(|s| KompSzene {
            title: &s.title,
            act: s.act,
            chapter: s.chapter,
            sort_order: s.sort_order,
            status: &s.status,
            description: &s.description,
            dm_notes: &s.dm_notes,
        })
        .collect();
    let plot_hooks: Vec<KompPlotHook<'_>> = hooks_raw
        .iter()
        .map(|h| KompPlotHook {
            description: &h.description,
            resolved: h.resolved,
        })
        .collect();
    let characters: Vec<KompCharakter<'_>> = chars_raw
        .iter()
        .map(|c| KompCharakter {
            id: c.id,
            name: &c.name,
            profession: &c.profession,
            age: c.age,
            hp_current: Some(c.hp_current),
            hp_max: c.hp_max,
            background: &c.background,
            skills: &c.skills,
            inventory: &c.inventory,
            relationships: &c.relationships,
            notes: &c.notes,
        })
        .collect();
    let hall_professions: Vec<String> = hall_raw
        .iter()
        .map(|h| {
            h.charakter
                .get("profession")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string()
        })
        .collect();
    let hall: Vec<KompRuhmeshalle<'_>> = hall_raw
        .iter()
        .zip(hall_professions.iter())
        .map(|(h, prof)| KompRuhmeshalle {
            name: &h.name,
            art: &h.art,
            profession: prof,
            datum: &h.datum,
            letzte_worte: &h.letzte_worte,
            taten: &h.taten,
        })
        .collect();
    let npcs: Vec<KompNpc<'_>> = npcs_raw
        .iter()
        .map(|n| KompNpc {
            id: n.id,
            name: &n.name,
            role: &n.role,
            faction: &n.faction,
            description: &n.description,
            disposition: &n.disposition,
            motivation: &n.motivation,
            hp_current: Some(n.hp_current),
            hp_max: n.hp_max,
            specials: &n.specials,
            relationships: &n.relationships,
            notes: &n.notes,
            bekannt: n.bekannt,
        })
        .collect();
    let locations: Vec<KompOrt<'_>> = locs_raw
        .iter()
        .map(|l| KompOrt {
            id: l.id,
            name: &l.name,
            typ: &l.loc_type,
            description: &l.description,
            atmosphere: &l.atmosphere,
            secrets: &l.secrets,
            bekannt: l.bekannt,
        })
        .collect();
    let factions: Vec<KompFraktion<'_>> = facs_raw
        .iter()
        .map(|f| KompFraktion {
            id: f.id,
            name: &f.name,
            alignment: &f.alignment,
            description: &f.description,
            goals: &f.goals,
            secrets: &f.secrets,
            bekannt: f.bekannt,
        })
        .collect();
    let quests: Vec<KompQuest<'_>> = quests_raw
        .iter()
        .map(|q| KompQuest {
            title: &q.title,
            status: &q.status,
            priority: &q.priority,
            description: &q.description,
            reward: &q.reward,
        })
        .collect();
    let items: Vec<KompItem<'_>> = items_raw
        .iter()
        .map(|i| KompItem {
            name: &i.name,
            quantity: i.quantity,
            category: &i.category,
            rarity: &i.rarity,
            value: &i.value,
            description: &i.description,
            effect: &i.effect,
            notes: &i.notes,
        })
        .collect();
    let clues: Vec<KompHinweis<'_>> = clues_raw
        .iter()
        .map(|c| KompHinweis {
            title: &c.title,
            text: &c.text,
            notes: &c.notes,
            revealed: c.revealed,
        })
        .collect();
    let chronicle: Vec<KompChronik<'_>> = chronik_raw
        .iter()
        .map(|c| KompChronik {
            text: &c.text,
            world_minutes: c.world_minutes,
        })
        .collect();
    let sessions: Vec<KompSitzung<'_>> = sessions_raw
        .iter()
        .map(|s| KompSitzung {
            session_number: s.session_number,
            date: s.date.as_deref().unwrap_or(""),
            players_present: &s.players_present,
            summary: &s.summary,
            decisions: &s.decisions,
            cliffhanger: &s.cliffhanger,
        })
        .collect();
    let notes: Vec<KompNotiz<'_>> = notes_raw
        .iter()
        .map(|n| KompNotiz {
            title: &n.title,
            folder: &n.folder,
            content: &n.content,
        })
        .collect();
    let random_tables: Vec<KompZufallstabelle<'_>> = tables_raw
        .iter()
        .map(|rt| KompZufallstabelle {
            name: &rt.name,
            entries: &rt.entries,
        })
        .collect();

    let daten = KompendiumDaten {
        scenes: &scenes,
        plot_hooks: &plot_hooks,
        characters: &characters,
        hall: &hall,
        npcs: &npcs,
        locations: &locations,
        factions: &factions,
        quests: &quests,
        items: &items,
        clues: &clues,
        chronicle: &chronicle,
        sessions: &sessions,
        notes: &notes,
        random_tables: &random_tables,
    };

    let loc = get_locale();
    let ui_t = |key: &str, params: &[(&str, &str)]| t_with(key, params, loc);
    let kapitel = baue_kompendium(&daten, fuer_spieler, &ui_t);
    let titel = if fuer_spieler {
        t_params("kompTitlePlayers", &[("name", db.name())])
    } else {
        db.name().to_string()
    };
    let stand = t_params("kompAsOf", &[("datum", &heute_lokal())]);
    save_kapitel_as(&titel, &stand, &kapitel, html)
}
