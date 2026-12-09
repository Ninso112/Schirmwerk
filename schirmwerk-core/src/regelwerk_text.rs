//! Lädt und durchsucht das HTBAH-Regelwerk (`Regelwerk.pdf`).
//!
//! Wie im Electron-Vorbild wird die PDF einmalig ausgelesen, auf die ersten
//! `MAX_RULES_CHARS` für den System-Prompt gekürzt und im Volltext für das
//! KI-Werkzeug `search_rules` vorgehalten.

use std::path::{Path, PathBuf};
use std::process::Command;

use crate::regelsuche::{suche_im_text, RegelTreffer};

/// Wie `MAX_RULES_CHARS` in `src/main/regelwerk.js`: bei 18 000 fehlten die
/// kritischen Würfe auf Seite 20.
pub const MAX_RULES_CHARS: usize = 30_000;

#[derive(Debug, Clone, Default)]
pub struct RegelwerkText {
    volltext: String,
    quellpfad: Option<PathBuf>,
}

impl RegelwerkText {
    pub fn leer() -> Self {
        Self::default()
    }

    pub fn from_text(text: impl Into<String>) -> Self {
        Self {
            volltext: normalisiere_pdf_text(&text.into()),
            quellpfad: None,
        }
    }

    pub fn ist_verfuegbar(&self) -> bool {
        !self.volltext.trim().is_empty()
    }

    pub fn zeichen_anzahl(&self) -> usize {
        self.volltext.chars().count()
    }

    pub fn quellpfad(&self) -> Option<&Path> {
        self.quellpfad.as_deref()
    }

    /// Sucht `Regelwerk.pdf` an den üblichen Orten (CWD, Elternverzeichnis für `rust/`, neben Exe).
    pub fn standard_pfade() -> Vec<PathBuf> {
        let mut pfade = Vec::new();
        if let Ok(cwd) = std::env::current_dir() {
            pfade.push(cwd.join("Regelwerk.pdf"));
            if let Some(parent) = cwd.parent() {
                pfade.push(parent.join("Regelwerk.pdf"));
            }
        }
        if let Ok(exe) = std::env::current_exe() {
            if let Some(dir) = exe.parent() {
                pfade.push(dir.join("Regelwerk.pdf"));
                if let Some(parent) = dir.parent() {
                    pfade.push(parent.join("Regelwerk.pdf"));
                    if let Some(grand) = parent.parent() {
                        pfade.push(grand.join("Regelwerk.pdf"));
                    }
                }
            }
        }
        pfade
    }

    /// Lädt `Regelwerk.pdf` aus den Standardpfaden; fällt still auf leer zurück,
    /// wenn weder Datei noch `pdftotext` vorhanden sind.
    pub fn lade_standard() -> Self {
        for pfad in Self::standard_pfade() {
            if pfad.is_file() {
                if let Ok(loaded) = Self::lade_aus_pfad(&pfad) {
                    if loaded.ist_verfuegbar() {
                        return loaded;
                    }
                }
            }
        }
        Self::leer()
    }

    pub fn lade_aus_pfad(pfad: &Path) -> Result<Self, String> {
        if !pfad.is_file() {
            return Err(format!("Regelwerk-PDF nicht gefunden: {}", pfad.display()));
        }
        let output = Command::new("pdftotext")
            .arg("-enc")
            .arg("UTF-8")
            .arg(pfad)
            .arg("-")
            .output()
            .map_err(|e| format!("pdftotext konnte nicht ausgeführt werden: {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("pdftotext fehlgeschlagen: {stderr}"));
        }

        let raw = String::from_utf8_lossy(&output.stdout);
        let text = normalisiere_pdf_text(&raw);
        Ok(Self {
            volltext: text,
            quellpfad: Some(pfad.to_path_buf()),
        })
    }

    /// Anfang des Regelwerks bis `MAX_RULES_CHARS` Zeichen für den System-Prompt.
    pub fn fuer_prompt(&self) -> String {
        if self.volltext.is_empty() {
            return String::new();
        }
        match self.volltext.char_indices().nth(MAX_RULES_CHARS) {
            Some((idx, _)) => self.volltext[..idx].to_string(),
            None => self.volltext.clone(),
        }
    }

    /// Volltextsuche im gesamten Regelwerk, unabhängig von der Prompt-Kürzung.
    pub fn suche(&self, anfrage: &str, max: usize, umfeld: usize) -> (bool, Vec<RegelTreffer>) {
        if !self.ist_verfuegbar() {
            return (false, Vec::new());
        }
        (true, suche_im_text(&self.volltext, anfrage, max, umfeld))
    }
}

fn normalisiere_pdf_text(roh: &str) -> String {
    let mut zeilen: Vec<String> = Vec::new();
    let mut leere_in_folge = 0usize;

    for raw_line in roh.replace('\r', "").replace('\x0c', "\n\n").lines() {
        let collapsed: String = raw_line.split(' ').filter(|p| !p.is_empty()).collect::<Vec<_>>().join(" ");
        let trimmed = collapsed.trim();
        if trimmed.is_empty() {
            leere_in_folge += 1;
            if leere_in_folge == 1 && !zeilen.is_empty() {
                zeilen.push(String::new());
            }
        } else {
            leere_in_folge = 0;
            zeilen.push(trimmed.to_string());
        }
    }

    zeilen.join("\n").trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kuerzt_prompt_text_an_utf8_grenzen() {
        let lang = "ÄÖÜ ".repeat(9000);
        let rw = RegelwerkText::from_text(lang);
        let gekuerzt = rw.fuer_prompt();
        assert!(gekuerzt.chars().count() <= MAX_RULES_CHARS);
    }

    #[test]
    fn suche_meldet_verfuegbar_false_wenn_leer() {
        let rw = RegelwerkText::leer();
        let (ok, treffer) = rw.suche("Parade", 5, 200);
        assert!(!ok);
        assert!(treffer.is_empty());
    }

    #[test]
    fn suche_findet_passende_stelle() {
        let rw = RegelwerkText::from_text(
            "Einleitung.\n\nKritischer Erfolg bei Wurf unter 10 Prozent.\n\nEnde.",
        );
        let (ok, treffer) = rw.suche("Kritischer Erfolg", 5, 200);
        assert!(ok);
        assert_eq!(treffer.len(), 1);
        assert!(treffer[0].ausschnitt.contains("Kritischer Erfolg"));
    }
}
