//! Pfad- und Namenssicherheit (Kampagnennamen, Path-Traversal-Schutz).

use std::path::{Component, Path, PathBuf};

use thiserror::Error;

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum PfadError {
    #[error("Ungültiger {0}.")]
    UngueltigerName(String),
    #[error("Pfad liegt außerhalb des erlaubten Verzeichnisses.")]
    AusserhalbBasis,
}

fn ist_erlaubtes_zeichen(c: char) -> bool {
    c.is_ascii_alphanumeric()
        || c == '_'
        || c == '-'
        || c == ' '
        || ('\u{00C0}'..='\u{024F}').contains(&c)
}

/// Bereinigt einen Kampagnen- oder Dateinamen gegen die Zeichen-Whitelist.
pub fn sanitize_name(raw: &str, label: &str) -> Result<String, PfadError> {
    let vorverarbeitet = raw
        .trim()
        .replace(['/', '\\'], " ")
        .replace("..", " ");
    let gefiltert: String = vorverarbeitet
        .chars()
        .filter(|&c| ist_erlaubtes_zeichen(c))
        .collect();
    let sauber = gefiltert.split_whitespace().collect::<Vec<_>>().join(" ");
    if sauber.is_empty() || !sauber.chars().all(ist_erlaubtes_zeichen) {
        return Err(PfadError::UngueltigerName(label.to_string()));
    }
    Ok(sauber)
}

fn normalize_lexically(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// Stellt sicher, dass `target` innerhalb von `base` liegt (oder gleich `base` ist).
pub fn ensure_within(base: &Path, target: &Path) -> Result<(), PfadError> {
    let base_abs = if base.is_absolute() {
        normalize_lexically(base)
    } else {
        std::env::current_dir()
            .map(|cwd| normalize_lexically(&cwd.join(base)))
            .unwrap_or_else(|_| normalize_lexically(base))
    };
    let target_abs = if target.is_absolute() {
        normalize_lexically(target)
    } else {
        std::env::current_dir()
            .map(|cwd| normalize_lexically(&cwd.join(target)))
            .unwrap_or_else(|_| normalize_lexically(target))
    };

    if target_abs == base_abs || target_abs.starts_with(&base_abs) {
        Ok(())
    } else {
        Err(PfadError::AusserhalbBasis)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_name_bereinigt_und_lehnt_leeres_ab() {
        assert_eq!(
            sanitize_name("  Meine Kampagne_1! ", "Kampagnenname").unwrap(),
            "Meine Kampagne_1"
        );
        assert_eq!(
            sanitize_name("Schatten über Ravenna", "Kampagnenname").unwrap(),
            "Schatten über Ravenna"
        );
        assert!(sanitize_name("../..", "Kampagnenname").is_err());
        assert!(sanitize_name("   ", "Kampagnenname").is_err());
    }

    #[test]
    fn ensure_within_schuetzt_vor_traversal() {
        let base = Path::new("/tmp/schirmwerk/kampagnen");
        assert!(ensure_within(base, Path::new("/tmp/schirmwerk/kampagnen/test/kampagne.db")).is_ok());
        assert!(ensure_within(base, Path::new("/tmp/schirmwerk/kampagnen/../secret.txt")).is_err());
    }
}
