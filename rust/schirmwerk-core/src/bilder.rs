//! Bilder für Karten und Handouts liegen als Data-URL in der Kampagne
//! (`images`), verwiesen über `"bild:<id>"`. Ältere Einträge können noch
//! einen Dateipfad enthalten.

pub const BILD_PREFIX: &str = "bild:";

/// Längste Kante nach dem Import je Zweck: Karten bleiben gezoomt scharf.
pub const BILD_KANTE_KARTE: u32 = 4096;
pub const BILD_KANTE_HANDOUT: u32 = 2048;

pub fn ist_bild_ref(wert: &str) -> bool {
    let Some(rest) = wert.strip_prefix(BILD_PREFIX) else {
        return false;
    };
    !rest.is_empty() && rest.bytes().all(|b| b.is_ascii_digit())
}

pub fn bild_ref(id: i64) -> String {
    format!("{BILD_PREFIX}{id}")
}

pub fn bild_id(wert: &str) -> Option<i64> {
    if !ist_bild_ref(wert) {
        return None;
    }
    wert[BILD_PREFIX.len()..].parse().ok()
}

/// Ein Dateipfad aus der Zeit vor der Einbettung (kein Verweis, nicht leer).
pub fn ist_dateipfad(wert: &str) -> bool {
    !wert.trim().is_empty() && !ist_bild_ref(wert)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn erkennt_bild_referenzen() {
        assert!(ist_bild_ref("bild:42"));
        assert_eq!(bild_id("bild:42"), Some(42));
        assert_eq!(bild_ref(7), "bild:7");
        assert!(!ist_bild_ref("bild:"));
        assert!(!ist_bild_ref("karte.png"));
        assert!(ist_dateipfad("/tmp/karte.png"));
        assert!(!ist_dateipfad("bild:42"));
        assert!(!ist_dateipfad("   "));
    }
}
