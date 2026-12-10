//! SQLite-Datenbankschicht: Kampagnen-DB, globales Bestiarium, FTS5-Suche,
//! Änderungsprotokoll (Undo/Redo), Ruhmeshalle, Übernahme und Backups.

pub mod bestiary_db;
pub mod changelog;
pub mod context;
pub mod filemanager;
pub mod kampagne;
pub mod models;
pub mod ruhmeshalle;
pub mod schema;
pub mod search;
pub mod uebernahme;

use thiserror::Error;

use crate::pfad_sicherheit::PfadError;

#[derive(Debug, Error)]
pub enum DbError {
    #[error("SQLite-Fehler: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("JSON-Fehler: {0}")]
    Json(#[from] serde_json::Error),
    #[error("Dateifehler: {0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Pfad(#[from] PfadError),
    #[error("{0}")]
    Validierung(String),
    #[error("{0}")]
    NichtGefunden(String),
}

pub type DbResult<T> = Result<T, DbError>;

pub use bestiary_db::{BestiaryDb, BestiaryFilter, ItemVorlageInput};
pub use context::{build_context, CampaignContext};
pub use filemanager::{BackupInfo, CampaignManager, BESTIARY_BACKUP_NAME, MIGRATIONS_KENNUNG};
pub use kampagne::KampagneDb;
pub use models::*;
pub use ruhmeshalle::{
    delete_ruhmeshalle, get_all_ruhmeshalle, hole_zurueck, update_ruhmeshalle, verabschiede,
    RuhmeshalleInput,
};
pub use schema::get_table_for_entity;
pub use search::global_search;
pub use uebernahme::{kopiere_aus_kampagne, liste_aus_kampagne};

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bestiary::BestiaryTemplate;
    use crate::pfad_sicherheit::sanitize_name;
    use crate::session_recap::abend_entwurf;
    use crate::tags::ItemFilter;
    use rusqlite::Connection;
    use serde_json::{json, Map, Value};
    use std::path::PathBuf;

    const MINI_PNG: &str = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "schirmwerk-db-test-{label}-{}",
            rand::random::<u64>()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn obj(pairs: &[(&str, Value)]) -> Map<String, Value> {
        pairs.iter().map(|(k, v)| ((*k).to_string(), v.clone())).collect()
    }

    #[test]
    fn volltextsuche_findet_neuen_nsc_und_bestiarium() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let best = BestiaryDb::open_in_memory().unwrap();
        db.create_npc(&obj(&[
            ("name", json!("Grimwald")),
            ("description", json!("Ein verschrobener Alchemist")),
        ]))
        .unwrap();
        best.create_template(&BestiaryTemplate {
            name: "Alchemisten-Golem".into(),
            setting: "Fantasy".into(),
            ..Default::default()
        })
        .unwrap();

        let treffer = global_search(Some(db.conn()), Some(&best), "Alchemist");
        let titel: Vec<&str> = treffer.iter().map(|t| t.title.as_str()).collect();
        assert!(titel.contains(&"Grimwald"));
        assert!(titel.contains(&"Alchemisten-Golem"));
    }

    #[test]
    fn volltextsuche_findet_skills_inventar_angriffe_und_migriert_altes_fts() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let best = BestiaryDb::open_in_memory().unwrap();
        db.create_character(&obj(&[
            ("name", json!("Klara")),
            (
                "skills",
                json!({"Handeln": {"Schleichen": 65}, "Wissen": {"Alchemie": 40}}),
            ),
            ("inventory", json!(["Enterhaken", "Laterne"])),
        ]))
        .unwrap();
        db.create_npc(&obj(&[
            ("name", json!("Nachtklinge")),
            ("skills", json!({"Gassenwissen": 72})),
            (
                "attacks",
                json!([{"name": "Giftdolch", "damage": "1W10+3"}]),
            ),
        ]))
        .unwrap();
        db.create_note(&obj(&[
            ("title", json!("Hafennotiz")),
            ("tags", json!(["Schmuggelring"])),
        ]))
        .unwrap();
        best.create_template(&BestiaryTemplate {
            name: "Stachelrochen".into(),
            attacks: vec![crate::bestiary::Angriff {
                name: "Stachelschwanz".into(),
                damage: "2W10".into(),
                note: String::new(),
            }],
            ..Default::default()
        })
        .unwrap();

        let treffer_skill = global_search(Some(db.conn()), None, "Schleichen");
        assert_eq!(treffer_skill.len(), 1);
        assert_eq!(treffer_skill[0].title, "Klara");
        assert!(treffer_skill[0].snippet.contains("Schleichen (65)"));
        assert!(!treffer_skill[0].snippet.contains('{'));

        let treffer_inv = global_search(Some(db.conn()), None, "Enterhaken");
        assert_eq!(treffer_inv.len(), 1);
        assert_eq!(treffer_inv[0].title, "Klara");
        assert!(treffer_inv[0].snippet.contains("Enterhaken"));
        assert!(!treffer_inv[0].snippet.contains('['));

        let treffer_angriff = global_search(Some(db.conn()), None, "Giftdolch");
        assert_eq!(treffer_angriff.len(), 1);
        assert_eq!(treffer_angriff[0].title, "Nachtklinge");
        assert!(treffer_angriff[0].snippet.contains("Giftdolch (1W10+3)"));

        let treffer_tag = global_search(Some(db.conn()), None, "Schmuggelring");
        assert_eq!(treffer_tag.len(), 1);
        assert_eq!(treffer_tag[0].title, "Hafennotiz");

        let treffer_best = global_search(None, Some(&best), "Stachelschwanz");
        assert_eq!(treffer_best.len(), 1);
        assert_eq!(treffer_best[0].title, "Stachelrochen");

        // Bestehende ältere FTS5-Tabelle (ohne skills/inventory) wird idempotent migriert:
        db.conn()
            .execute_batch(
                "DROP TRIGGER IF EXISTS characters_ai;
                 DROP TRIGGER IF EXISTS characters_ad;
                 DROP TRIGGER IF EXISTS characters_au;
                 DROP TABLE IF EXISTS characters_fts;
                 CREATE VIRTUAL TABLE characters_fts USING fts5(name, profession, background, notes, content='characters', content_rowid='id');",
            )
            .unwrap();
        schema::setup_fts(db.conn()).unwrap();
        let nach_migration = global_search(Some(db.conn()), None, "Enterhaken");
        assert_eq!(nach_migration.len(), 1);
        assert_eq!(nach_migration[0].title, "Klara");
    }

    #[test]
    fn plot_hook_aufloesen_und_undo() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let id = db.create_plot_hook("Der verschwundene Brief").unwrap();
        db.resolve_plot_hook(id).unwrap();
        let eintrag = &db.list_changelog(1).unwrap()[0];
        assert_eq!(eintrag.entity_type.as_deref(), Some("plot_hook"));
        assert_eq!(db.undo_changelog_entry(eintrag.id).unwrap(), UndoResult::success());
        let hooks = db.get_all_plot_hooks(None).unwrap();
        assert!(!hooks.iter().find(|h| h.id == id).unwrap().resolved);
    }

    #[test]
    fn zufallstabelle_und_loeschen_undo() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let id = db
            .create_random_table("Wetter", &["Regen".into(), "Nebel".into()])
            .unwrap();
        assert_eq!(
            db.get_all_random_tables().unwrap()[0].entries,
            vec!["Regen", "Nebel"]
        );
        db.delete_random_table(id).unwrap();
        let eintrag = &db.list_changelog(1).unwrap()[0];
        assert_eq!(eintrag.entity_type.as_deref(), Some("random_table"));
        assert_eq!(db.undo_changelog_entry(eintrag.id).unwrap(), UndoResult::success());
        assert_eq!(
            db.get_all_random_tables().unwrap()[0].entries,
            vec!["Regen", "Nebel"]
        );
    }

    #[test]
    fn karten_uebernehmen_marker_und_raeumen_auf() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let ort = db
            .create_location(&obj(&[
                ("name", json!("Mühle")),
                ("marker_x", json!(0.5)),
                ("marker_y", json!(0.5)),
            ]))
            .unwrap();
        let erste = db.create_map(" Stadt ", "/karten/stadt.png").unwrap();
        let zweite = db.create_map("Dungeon", "").unwrap();
        let namen: Vec<String> = db.list_maps().unwrap().into_iter().map(|m| m.name).collect();
        assert_eq!(namen, vec!["Stadt", "Dungeon"]);
        let loc = db
            .get_all_locations()
            .unwrap()
            .into_iter()
            .find(|l| l.id == ort)
            .unwrap();
        assert_eq!(loc.map_id, Some(erste));
        assert_eq!(db.get_meta("activeMapId").unwrap().as_deref(), Some("1"));

        db.delete_map(erste).unwrap();
        let muehle = db
            .get_all_locations()
            .unwrap()
            .into_iter()
            .find(|l| l.id == ort)
            .unwrap();
        assert_eq!(muehle.marker_x, None);
        assert_eq!(muehle.marker_y, None);
        assert_eq!(muehle.map_id, None);
        assert_eq!(
            db.get_meta("activeMapId").unwrap(),
            Some(zweite.to_string())
        );
        assert!(db.update_map(zweite, Some("  "), None, None).is_err());
    }

    #[test]
    fn chronik_sortiert_nach_spielwelt_zeit_mit_undo() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        db.create_chronicle_entry("Ohne Zeit", None).unwrap();
        db.create_chronicle_entry("Tag 2", Some(2000)).unwrap();
        db.create_chronicle_entry("Tag 1", Some(600)).unwrap();
        let texte: Vec<String> = db
            .get_all_chronicle()
            .unwrap()
            .into_iter()
            .map(|e| e.text)
            .collect();
        assert_eq!(texte, vec!["Tag 1", "Tag 2", "Ohne Zeit"]);
        assert!(db.create_chronicle_entry("   ", None).is_err());

        let eintrag = &db.list_changelog(1).unwrap()[0];
        assert_eq!(eintrag.entity_type.as_deref(), Some("chronicle_entry"));
        assert_eq!(db.undo_changelog_entry(eintrag.id).unwrap(), UndoResult::success());
        let texte: Vec<String> = db
            .get_all_chronicle()
            .unwrap()
            .into_iter()
            .map(|e| e.text)
            .collect();
        assert_eq!(texte, vec!["Tag 2", "Ohne Zeit"]);
    }

    #[test]
    fn ki_quelle_gemeinsam_zuruecknehmen_und_nur_einmal() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let manuell = db.create_npc(&obj(&[("name", json!("Von Hand"))])).unwrap();
        let (npc, ort) = db
            .mit_quelle("ki:anfrage-1", |d| {
                let n = d.create_npc(&obj(&[("name", json!("Von der KI"))]))?;
                let o = d.create_location(&obj(&[("name", json!("KI-Ort"))]))?;
                d.update_npc(manuell, &obj(&[("role", json!("geändert von der KI"))]))?;
                Ok((n, o))
            })
            .unwrap();

        assert_eq!(db.zaehle_quelle("ki:anfrage-1").unwrap(), 3);
        let res = db.undo_quelle("ki:anfrage-1").unwrap();
        assert_eq!(
            res,
            QuelleUndoResult {
                ok: true,
                anzahl: 3,
                fehler: vec![]
            }
        );
        assert!(!db.get_all_npcs().unwrap().iter().any(|n| n.id == npc));
        assert!(!db.get_all_locations().unwrap().iter().any(|l| l.id == ort));
        assert_eq!(
            db.get_all_npcs()
                .unwrap()
                .into_iter()
                .find(|n| n.id == manuell)
                .unwrap()
                .role,
            ""
        );

        assert_eq!(db.zaehle_quelle("ki:anfrage-1").unwrap(), 0);
        assert_eq!(db.undo_quelle("ki:anfrage-1").unwrap().anzahl, 0);
        assert!(!db.undo_quelle("manual").unwrap().ok);
    }

    #[test]
    fn undo_einer_aelteren_aenderung_schont_spaetere_handarbeit() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let id = db
            .create_npc(&obj(&[
                ("name", json!("Wirt")),
                ("description", json!("alt")),
                ("hp_current", json!(10)),
                ("hp_max", json!(10)),
            ]))
            .unwrap();
        db.mit_quelle("ki:undo-test", |d| {
            d.update_npc(id, &obj(&[("hp_current", json!(3))]))
        })
        .unwrap();

        // Spätere Änderung von Hand, als ganze Zeile wie aus dem Editor:
        let zeile = db.get_all_npcs().unwrap().into_iter().find(|n| n.id == id).unwrap();
        db.update_npc(
            id,
            &obj(&[
                ("name", json!(zeile.name)),
                ("description", json!("neu")),
                ("hp_current", json!(zeile.hp_current)),
                ("hp_max", json!(zeile.hp_max)),
            ]),
        )
        .unwrap();

        db.undo_quelle("ki:undo-test").unwrap();
        let nach_ki_undo = db.get_all_npcs().unwrap().into_iter().find(|n| n.id == id).unwrap();
        assert_eq!(nach_ki_undo.hp_current, 10);
        assert_eq!(nach_ki_undo.description, "neu");

        let hand = db
            .list_changelog(5)
            .unwrap()
            .into_iter()
            .find(|e| e.entity_id == Some(id) && e.source == "manual" && e.action.as_deref() == Some("update"))
            .unwrap();
        db.undo_changelog_entry(hand.id).unwrap();
        let nach_hand_undo = db.get_all_npcs().unwrap().into_iter().find(|n| n.id == id).unwrap();
        assert_eq!(nach_hand_undo.hp_current, 10);
        assert_eq!(nach_hand_undo.description, "alt");

        db.redo_changelog_entry(hand.id).unwrap();
        let nach_redo = db.get_all_npcs().unwrap().into_iter().find(|n| n.id == id).unwrap();
        assert_eq!(nach_redo.hp_current, 10);
        assert_eq!(nach_redo.description, "neu");
    }

    #[test]
    fn update_auf_geloeschten_eintrag_schreibt_keinen_changelog() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let id = db
            .create_character(&obj(&[("name", json!("Gelöscht"))]))
            .unwrap();
        db.delete_character(id).unwrap();
        let vorher = db.list_changelog(100).unwrap().len();
        assert_eq!(
            db.update_character(id, &obj(&[("name", json!("Nachzügler"))]))
                .unwrap(),
            0
        );
        assert_eq!(db.list_changelog(100).unwrap().len(), vorher);
        assert_eq!(db.list_changelog(1).unwrap()[0].action.as_deref(), Some("delete"));
    }

    #[test]
    fn abend_entwurf_speichert_sauber_ohne_hilfsfelder() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let entwurf = abend_entwurf(&[], &[], &[], &[], &|k, _| k.to_string(), Some("2026-09-25"));
        let id = db
            .create_session(&obj(&[
                ("session_number", json!(entwurf.session_number)),
                ("date", json!(entwurf.date)),
                ("summary", json!(entwurf.summary)),
                ("decisions", json!(entwurf.decisions)),
                ("cliffhanger", json!("Ein Schuss fällt.")),
                ("aus_protokoll", json!(entwurf.aus_protokoll)),
            ]))
            .unwrap();
        let s = db.get_all_sessions().unwrap().into_iter().find(|x| x.id == id).unwrap();
        assert_eq!(s.session_number, Some(1));
        assert_eq!(s.cliffhanger, "Ein Schuss fällt.");
    }

    #[test]
    fn bekannte_standardwerte_und_bilder_einbetten() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let npc_id = db.create_npc(&obj(&[("name", json!("Neu"))])).unwrap();
        let ort_id = db.create_location(&obj(&[("name", json!("Versteck"))])).unwrap();
        let frak_id = db.create_faction(&obj(&[("name", json!("Kult"))])).unwrap();
        assert!(!db.get_all_npcs().unwrap().into_iter().find(|n| n.id == npc_id).unwrap().bekannt);
        assert!(!db.get_all_locations().unwrap().into_iter().find(|l| l.id == ort_id).unwrap().bekannt);
        assert!(!db.get_all_factions().unwrap().into_iter().find(|f| f.id == frak_id).unwrap().bekannt);

        assert!(db.speichere_bild("data:text/html;base64,PHNjcmlwdD4=").is_err());
        let karte = db.create_map("Alt", "/karten/alt.png").unwrap();
        let bild = db.speichere_bild(MINI_PNG).unwrap();
        db.bette_pfad_ein("maps", karte, bild).unwrap();
        assert_eq!(db.hole_bild(bild).unwrap().as_deref(), Some(MINI_PNG));
        assert!(db.bilder_mit_dateipfad().unwrap().is_empty());

        // Verwaiste Bilder bereinigen, aber Changelog-referenzierte verschonen:
        let verwaist = db.speichere_bild(MINI_PNG).unwrap();
        assert_eq!(db.bild_statistik().unwrap().verwaist, 1);
        assert_eq!(db.entferne_verwaiste_bilder().unwrap(), 1);
        assert_eq!(db.hole_bild(verwaist).unwrap(), None);
        assert_eq!(db.hole_bild(bild).unwrap().as_deref(), Some(MINI_PNG));
    }

    #[test]
    fn hinweise_mit_enthuellungsdatum() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let id = db
            .create_clue(&obj(&[
                ("title", json!("Blutiger Handschuh")),
                ("text", json!("Im Hafenbecken")),
                ("linked_location_id", json!("x")),
            ]))
            .unwrap();
        let c = db.get_all_clues().unwrap().into_iter().find(|x| x.id == id).unwrap();
        assert!(!c.revealed);
        assert_eq!(c.revealed_at, None);
        assert_eq!(c.linked_location_id, None);

        db.update_clue(id, &obj(&[("revealed", json!(true))])).unwrap();
        let c = db.get_all_clues().unwrap().into_iter().find(|x| x.id == id).unwrap();
        assert!(c.revealed);
        assert!(c.revealed_at.is_some());

        db.conn()
            .execute("UPDATE clues SET revealed_at = '2026-01-01' WHERE id = ?1", [id])
            .unwrap();
        db.update_clue(id, &obj(&[("revealed", json!(true)), ("text", json!("geändert"))]))
            .unwrap();
        assert_eq!(
            db.get_all_clues().unwrap().into_iter().find(|x| x.id == id).unwrap().revealed_at.as_deref(),
            Some("2026-01-01")
        );

        db.update_clue(id, &obj(&[("revealed", json!(false))])).unwrap();
        assert_eq!(
            db.get_all_clues().unwrap().into_iter().find(|x| x.id == id).unwrap().revealed_at,
            None
        );
    }

    #[test]
    fn mehrstufiges_undo_redo_und_bestiarium() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let id = db.create_note(&obj(&[("title", json!("v1"))])).unwrap();
        db.update_note(id, &obj(&[("title", json!("v2"))])).unwrap();
        db.update_note(id, &obj(&[("title", json!("v3"))])).unwrap();
        let log = db.list_changelog(3).unwrap();
        let (neu3, neu2, anlage) = (&log[0], &log[1], &log[2]);

        db.undo_changelog_entry(neu3.id).unwrap();
        db.undo_changelog_entry(neu2.id).unwrap();
        assert_eq!(db.get_all_notes().unwrap()[0].title, "v1");
        db.undo_changelog_entry(anlage.id).unwrap();
        assert!(db.get_all_notes().unwrap().is_empty());

        db.redo_changelog_entry(anlage.id).unwrap();
        assert_eq!(db.get_all_notes().unwrap()[0].title, "v1");
        db.redo_changelog_entry(neu2.id).unwrap();
        assert_eq!(db.get_all_notes().unwrap()[0].title, "v2");
        db.redo_changelog_entry(neu3.id).unwrap();
        assert_eq!(db.get_all_notes().unwrap()[0].title, "v3");

        let mut best = BestiaryDb::open_in_memory().unwrap();
        let tid = best
            .create_template(&BestiaryTemplate {
                name: "Ghul".into(),
                tags: "untot, nacht".into(),
                ..Default::default()
            })
            .unwrap();
        best.set_template_portrait(tid, MINI_PNG).unwrap();
        assert_eq!(best.get_template_portrait(tid).unwrap().as_deref(), Some(MINI_PNG));
        assert_eq!(best.list_facets().unwrap().tags[0].wert, "nacht");
        best.delete_template(tid).unwrap();
        assert_eq!(best.get_template_portrait(tid).unwrap(), None);
    }

    #[test]
    fn ruhmeshalle_verabschieden_und_zurueckholen() {
        let mut db = KampagneDb::open_in_memory("test").unwrap();
        let cid = db
            .create_character(&obj(&[("name", json!("Alden")), ("profession", json!("Schmied"))]))
            .unwrap();
        db.set_portrait("character", cid, MINI_PNG).unwrap();

        let hid = verabschiede(
            &mut db,
            cid,
            &RuhmeshalleInput {
                art: Some("tot".into()),
                datum: Some("2026-09-25".into()),
                letzte_worte: Some("Für die Gilde!".into()),
                taten: Some("Brücke gehalten".into()),
            },
        )
        .unwrap();
        assert!(db.get_all_characters().unwrap().is_empty());
        assert_eq!(db.get_portrait("hall", hid).unwrap().as_deref(), Some(MINI_PNG));
        assert_eq!(get_all_ruhmeshalle(&db).unwrap().len(), 1);

        let zurueck_id = hole_zurueck(&mut db, hid).unwrap();
        assert_eq!(zurueck_id, cid);
        assert!(get_all_ruhmeshalle(&db).unwrap().is_empty());
        assert_eq!(db.get_portrait("character", zurueck_id).unwrap().as_deref(), Some(MINI_PNG));
        assert_eq!(db.get_all_characters().unwrap()[0].name, "Alden");
    }

    #[test]
    fn uebernahme_und_vorlage_und_backups_mit_wal() {
        let dir = temp_dir("fm");
        let fm = CampaignManager::new(&dir);
        let c1 = fm.create_campaign("Hafen").unwrap();
        let c2 = fm.create_campaign("Hafen-2").unwrap();

        {
            let mut db1 = KampagneDb::open(&fm.db_path(&c1), &c1).unwrap();
            assert!(db1.spiele_vorlage_ein("fantasy").unwrap());
            assert!(!db1.get_all_random_tables().unwrap().is_empty());
            let nid = db1.create_npc(&obj(&[("name", json!("Schmuggler")), ("bekannt", json!(1))])).unwrap();
            db1.set_portrait("npc", nid, MINI_PNG).unwrap();
            db1.create_note(&obj(&[("title", json!("Nur im WAL"))])).unwrap();

            // Online-Backup zieht WAL-Daten mit:
            let b1 = fm.create_backup(&c1, Some(db1.conn())).unwrap().unwrap();
            let check = Connection::open(&b1).unwrap();
            let note_title: String = check
                .query_row("SELECT title FROM notes LIMIT 1", [], |r| r.get(0))
                .unwrap();
            assert_eq!(note_title, "Nur im WAL");
        }

        {
            let mut db2 = KampagneDb::open(&fm.db_path(&c2), &c2).unwrap();
            let q = fm.oeffne_kampagne_lesend(&c1).unwrap();
            let npcs = liste_aus_kampagne(&q, "npcs").unwrap();
            assert_eq!(npcs.len(), 1);
            let copied = kopiere_aus_kampagne(&q, &mut db2, "npcs", &[npcs[0].id]).unwrap();
            assert_eq!(copied, 1);
            let ziel_npc = &db2.get_all_npcs().unwrap()[0];
            assert_eq!(ziel_npc.name, "Schmuggler");
            // In Zielkampagne wieder unbekannt:
            assert!(!ziel_npc.bekannt);
            assert_eq!(db2.get_portrait("npc", ziel_npc.id).unwrap().as_deref(), Some(MINI_PNG));

            fm.create_backup(&c2, Some(db2.conn())).unwrap();
        }

        // list_backups("Hafen") darf "Hafen-2" nicht einschließen:
        assert_eq!(fm.list_backups(Some("Hafen")).len(), 1);
        assert_eq!(fm.list_backups(Some("Hafen-2")).len(), 1);
        assert_eq!(sanitize_name("Hafen", "K").unwrap(), "Hafen");

        // Item-Vorlagen + Filter:
        let best = BestiaryDb::open(&fm.bestiary_path()).unwrap();
        best.create_item_vorlage(&ItemVorlageInput {
            name: Some("Laserpistole".into()),
            tags: Some("sci-fi, schusswaffe".into()),
            ..Default::default()
        })
        .unwrap();
        best.create_item_vorlage(&ItemVorlageInput {
            name: Some("Langschwert".into()),
            tags: Some("nahkampf, fantasy".into()),
            ..Default::default()
        })
        .unwrap();
        let filter = ItemFilter {
            ausgeschlossen: vec!["sci-fi".into()],
        };
        let vorlagen = best.list_item_vorlagen("", Some(&filter)).unwrap();
        assert_eq!(vorlagen.len(), 1);
        assert_eq!(vorlagen[0].name, "Langschwert");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn get_table_for_entity_schuetzt_vor_injection() {
        assert_eq!(get_table_for_entity("scene"), Some("story_scenes"));
        assert_eq!(get_table_for_entity("robert\"; DROP TABLE npcs; --"), None);
    }

    #[test]
    fn chat_und_context_arbeiten_sauber() {
        let db = KampagneDb::open_in_memory("Ravenna").unwrap();
        db.append_chat_message("user", "Hallo", "spiel", None).unwrap();
        db.append_chat_message("assistant", "Hi!", "spiel", Some("req-1"))
            .unwrap();
        db.append_chat_message("error", "Fehler", "spiel", None).unwrap();
        db.append_chat_message("user", "Prep", "vorbereitung", None)
            .unwrap();

        let spiel = db.list_chat_messages("spiel", 50).unwrap();
        assert_eq!(spiel.len(), 2);
        assert_eq!(spiel[1].request_id.as_deref(), Some("req-1"));
        assert_eq!(db.list_chat_messages("vorbereitung", 50).unwrap().len(), 1);

        let ctx = build_context(&db).unwrap();
        assert_eq!(ctx.active_campaign, "Ravenna");
    }
}
