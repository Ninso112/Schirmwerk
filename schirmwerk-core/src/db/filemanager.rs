//! Kampagnen-Dateiverwaltung und SQLite-Online-Backups.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use chrono::Utc;
use rusqlite::{backup::Backup, Connection, OpenFlags};
use serde::{Deserialize, Serialize};

use crate::pfad_sicherheit::{ensure_within, sanitize_name};

use super::{DbError, DbResult};

pub const MIGRATIONS_KENNUNG: &str = "vor-migration";
pub const BESTIARY_BACKUP_NAME: &str = "bestiarium.global";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BackupInfo {
    pub name: String,
    pub path: PathBuf,
    pub mtime_ms: u64,
}

#[derive(Debug, Clone)]
pub struct CampaignManager {
    user_data_dir: PathBuf,
}

impl CampaignManager {
    pub fn new(user_data_dir: impl Into<PathBuf>) -> Self {
        Self {
            user_data_dir: user_data_dir.into(),
        }
    }

    pub fn user_data_dir(&self) -> &Path {
        &self.user_data_dir
    }

    pub fn campaigns_base(&self) -> PathBuf {
        self.user_data_dir.join("kampagnen")
    }

    pub fn campaign_dir(&self, name: &str) -> PathBuf {
        self.campaigns_base().join(name)
    }

    pub fn db_path(&self, name: &str) -> PathBuf {
        self.campaign_dir(name).join("kampagne.db")
    }

    pub fn bestiary_path(&self) -> PathBuf {
        self.user_data_dir.join("bestiarium.db")
    }

    pub fn backup_dir(&self) -> PathBuf {
        self.user_data_dir.join("backups")
    }

    pub fn list_campaigns(&self) -> Vec<String> {
        let base = self.campaigns_base();
        let Ok(entries) = fs::read_dir(&base) else {
            return Vec::new();
        };
        let mut names = Vec::new();
        for entry in entries.flatten() {
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if !ft.is_dir() {
                continue;
            }
            let Some(name) = entry.file_name().to_str().map(str::to_string) else {
                continue;
            };
            if sanitize_name(&name, "Kampagnenname").is_ok_and(|s| s == name)
                && self.db_path(&name).is_file()
            {
                names.push(name);
            }
        }
        names.sort();
        names
    }

    pub fn create_campaign(&self, name: &str) -> DbResult<String> {
        let safe = sanitize_name(name, "Kampagnenname")?;
        if self.list_campaigns().contains(&safe) {
            return Err(DbError::Validierung(format!(
                "Eine Kampagne „{safe}“ existiert bereits."
            )));
        }
        fs::create_dir_all(self.campaign_dir(&safe))?;
        Ok(safe)
    }

    pub fn delete_campaign(&self, name: &str) -> DbResult<String> {
        let safe = sanitize_name(name, "Kampagnenname")?;
        let dir = self.campaign_dir(&safe);
        ensure_within(&self.campaigns_base(), &dir)?;
        if dir.exists() {
            fs::remove_dir_all(&dir)?;
        }
        Ok(safe)
    }

    pub fn kampagnen_groesse(&self, name: &str) -> DbResult<u64> {
        let safe = sanitize_name(name, "Kampagnenname")?;
        let pfad = self.db_path(&safe);
        let wal = PathBuf::from(format!("{}-wal", pfad.display()));
        let mut summe = 0u64;
        for p in [pfad, wal] {
            if let Ok(meta) = fs::metadata(p) {
                summe = summe.saturating_add(meta.len());
            }
        }
        Ok(summe)
    }

    pub fn oeffne_kampagne_lesend(&self, name: &str) -> DbResult<Connection> {
        let safe = sanitize_name(name, "Kampagnenname")?;
        let pfad = self.db_path(&safe);
        pruefe_kampagnen_datei(&pfad)?;
        let conn = Connection::open_with_flags(
            &pfad,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        Ok(conn)
    }

    pub fn export_campaign(
        &self,
        campaign_name: &str,
        dest_path: &Path,
        offene_db: Option<&Connection>,
    ) -> DbResult<PathBuf> {
        let safe = sanitize_name(campaign_name, "Kampagnenname")?;
        let src = self.db_path(&safe);
        if !src.exists() {
            return Err(DbError::NichtGefunden(format!(
                "Kampagnendatei nicht gefunden: {}",
                src.display()
            )));
        }
        kopiere_db(&src, dest_path, offene_db)?;
        Ok(dest_path.to_path_buf())
    }

    pub fn import_campaign(&self, src_path: &Path, campaign_name: &str) -> DbResult<String> {
        pruefe_kampagnen_datei(src_path)?;
        let basis = sanitize_name(campaign_name, "Kampagnenname")?;
        let vorhanden: std::collections::HashSet<String> =
            self.list_campaigns().into_iter().collect();
        let mut safe = basis.clone();
        let mut i = 2usize;
        while vorhanden.contains(&safe) {
            safe = format!("{basis} {i}");
            i += 1;
        }
        let dir = self.campaign_dir(&safe);
        fs::create_dir_all(&dir)?;
        let dest = self.db_path(&safe);
        ensure_within(&self.campaigns_base(), &dest)?;
        fs::copy(src_path, &dest)?;
        Ok(safe)
    }

    pub fn create_backup(
        &self,
        campaign_name: &str,
        offene_db: Option<&Connection>,
    ) -> DbResult<Option<PathBuf>> {
        let safe = sanitize_name(campaign_name, "Kampagnenname")?;
        self.sichere_datei(&self.db_path(&safe), &safe, offene_db)
    }

    pub fn create_bestiary_backup(&self, offene_db: Option<&Connection>) -> DbResult<Option<PathBuf>> {
        self.sichere_datei(&self.bestiary_path(), BESTIARY_BACKUP_NAME, offene_db)
    }

    fn sichere_datei(
        &self,
        src: &Path,
        basis_name: &str,
        offene_db: Option<&Connection>,
    ) -> DbResult<Option<PathBuf>> {
        if !src.exists() {
            return Ok(None);
        }
        let backup_dir = self.backup_dir();
        fs::create_dir_all(&backup_dir)?;
        let stempel = Utc::now().format("%Y-%m-%dT%H-%M-%S").to_string();
        let dest = freier_backup_pfad(&backup_dir, &format!("{basis_name}-{stempel}"))?;
        kopiere_db(src, &dest, offene_db)?;
        Ok(Some(dest))
    }

    pub fn list_backups(&self, campaign_name: Option<&str>) -> Vec<BackupInfo> {
        let backup_dir = self.backup_dir();
        let Ok(entries) = fs::read_dir(&backup_dir) else {
            return Vec::new();
        };
        let mut files = Vec::new();
        for entry in entries.flatten() {
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if !ft.is_file() {
                continue;
            }
            let Some(name) = entry.file_name().to_str().map(str::to_string) else {
                continue;
            };
            if !name.ends_with(".db") {
                continue;
            }
            if let Some(target) = campaign_name {
                if !passt_backup_name(&name, target) {
                    continue;
                }
            }
            let full_path = backup_dir.join(&name);
            let mtime_ms = fs::metadata(&full_path)
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map_or(0, |d| d.as_millis() as u64);
            files.push(BackupInfo {
                name,
                path: full_path,
                mtime_ms,
            });
        }
        files.sort_by(|a, b| b.mtime_ms.cmp(&a.mtime_ms).then_with(|| b.name.cmp(&a.name)));
        files
    }

    pub fn prune_backups(&self, campaign_name: &str, keep: usize) -> usize {
        let alle = self.list_backups(Some(campaign_name));
        let files: Vec<BackupInfo> = alle
            .into_iter()
            .filter(|f| !f.name.contains(MIGRATIONS_KENNUNG))
            .collect();
        if files.len() <= keep {
            return 0;
        }
        let mut geloescht = 0;
        for f in &files[keep..] {
            if fs::remove_file(&f.path).is_ok() {
                geloescht += 1;
            }
        }
        geloescht
    }

    /// Spielt ein Backup zurück (Datenbank muss vorher geschlossen worden sein).
    pub fn restore_backup(
        &self,
        campaign_name: &str,
        backup_path: &Path,
    ) -> DbResult<Option<PathBuf>> {
        let safe = sanitize_name(campaign_name, "Kampagnenname")?;
        let quelle = pruefe_backup_pfad(&self.backup_dir(), backup_path)?;
        pruefe_kampagnen_datei(&quelle)?;

        let ziel = self.db_path(&safe);
        if let Some(parent) = ziel.parent() {
            fs::create_dir_all(parent)?;
        }

        let safety = self.create_backup(&safe, None).ok().flatten();
        fs::copy(&quelle, &ziel)?;
        let _ = fs::remove_file(format!("{}-wal", ziel.display()));
        let _ = fs::remove_file(format!("{}-shm", ziel.display()));
        Ok(safety)
    }

    pub fn restore_bestiary_backup(&self, backup_path: &Path) -> DbResult<Option<PathBuf>> {
        let quelle = pruefe_backup_pfad(&self.backup_dir(), backup_path)?;
        pruefe_datei(
            &quelle,
            &["enemy_templates"],
            "Die Datei ist keine Bestiarium-Sicherung.",
        )?;
        let ziel = self.bestiary_path();
        if let Some(parent) = ziel.parent() {
            fs::create_dir_all(parent)?;
        }
        let safety = self.create_bestiary_backup(None).ok().flatten();
        fs::copy(&quelle, &ziel)?;
        let _ = fs::remove_file(format!("{}-wal", ziel.display()));
        let _ = fs::remove_file(format!("{}-shm", ziel.display()));
        Ok(safety)
    }
}

fn kopiere_db(src: &Path, dest: &Path, offene_db: Option<&Connection>) -> DbResult<()> {
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)?;
    }
    if let Some(offen) = offene_db {
        if dest.exists() {
            let _ = fs::remove_file(dest);
        }
        let mut dst_conn = Connection::open(dest)?;
        let backup = Backup::new(offen, &mut dst_conn)?;
        backup.step(-1)?;
    } else {
        fs::copy(src, dest)?;
    }
    Ok(())
}

fn freier_backup_pfad(backup_dir: &Path, basis: &str) -> DbResult<PathBuf> {
    for i in 0..100 {
        let name = if i == 0 {
            format!("{basis}.db")
        } else {
            format!("{basis}-{i}.db")
        };
        let kandidat = backup_dir.join(name);
        if !kandidat.exists() {
            return Ok(kandidat);
        }
    }
    Err(DbError::Validierung(
        "Kein freier Backup-Dateiname gefunden.".into(),
    ))
}

fn pruefe_backup_pfad(backup_dir: &Path, backup_path: &Path) -> DbResult<PathBuf> {
    let dir_abs = fs::canonicalize(backup_dir).map_err(|_| {
        DbError::Validierung("Backup liegt ausserhalb des Backup-Ordners.".into())
    })?;
    let quelle_abs = fs::canonicalize(backup_path).map_err(|_| {
        DbError::NichtGefunden("Backup-Datei nicht gefunden.".into())
    })?;
    if quelle_abs.parent() != Some(dir_abs.as_path()) {
        return Err(DbError::Validierung(
            "Backup liegt ausserhalb des Backup-Ordners.".into(),
        ));
    }
    Ok(quelle_abs)
}

fn pruefe_kampagnen_datei(pfad: &Path) -> DbResult<()> {
    pruefe_datei(
        pfad,
        &["characters", "npcs"],
        "Die Datei ist keine Schirmwerk-Kampagne.",
    )
}

fn pruefe_datei(pfad: &Path, pflicht_tabellen: &[&str], meldung: &str) -> DbResult<()> {
    let conn = Connection::open_with_flags(
        pfad,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|_| DbError::Validierung(meldung.to_string()))?;
    let mut stmt = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .map_err(|_| DbError::Validierung(meldung.to_string()))?;
    let tabellen: std::collections::HashSet<String> = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|_| DbError::Validierung(meldung.to_string()))?
        .collect::<Result<_, _>>()
        .map_err(|_| DbError::Validierung(meldung.to_string()))?;
    if pflicht_tabellen.iter().all(|t| tabellen.contains(*t)) {
        Ok(())
    } else {
        Err(DbError::Validierung(meldung.to_string()))
    }
}

/// Prüft exakt das Muster `<target>-(?:vor-migration-)?YYYY-MM-DDTHH-MM-SS(?:-\d+)?\.db`.
fn passt_backup_name(dateiname: &str, target: &str) -> bool {
    let Some(ohne_ext) = dateiname.strip_suffix(".db") else {
        return false;
    };
    let Some(rest) = ohne_ext.strip_prefix(target) else {
        return false;
    };
    let Some(rest) = rest.strip_prefix('-') else {
        return false;
    };
    let rest = rest
        .strip_prefix(&format!("{MIGRATIONS_KENNUNG}-"))
        .unwrap_or(rest);
    if rest.len() < 19 {
        return false;
    }
    let (ts, tail) = rest.split_at(19);
    let b = ts.as_bytes();
    let ts_ok = b[0..4].iter().all(u8::is_ascii_digit)
        && b[4] == b'-'
        && b[5..7].iter().all(u8::is_ascii_digit)
        && b[7] == b'-'
        && b[8..10].iter().all(u8::is_ascii_digit)
        && b[10] == b'T'
        && b[11..13].iter().all(u8::is_ascii_digit)
        && b[13] == b'-'
        && b[14..16].iter().all(u8::is_ascii_digit)
        && b[16] == b'-'
        && b[17..19].iter().all(u8::is_ascii_digit);
    if !ts_ok {
        return false;
    }
    if tail.is_empty() {
        return true;
    }
    tail.strip_prefix('-')
        .is_some_and(|digits| !digits.is_empty() && digits.bytes().all(|c| c.is_ascii_digit()))
}

#[allow(dead_code)]
fn _now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}
