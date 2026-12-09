//! Regeln rund um Porträtbilder (als Base64 Data-URL in SQLite).

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};

pub const PORTRAIT_TYPEN: &[&str] = &["character", "npc", "template", "hall"];
pub const PORTRAIT_HOEHE: u32 = 320;
pub const MAX_QUELLE_BYTES: usize = 20 * 1024 * 1024;

pub fn ist_portrait_typ(typ: &str) -> bool {
    PORTRAIT_TYPEN.contains(&typ)
}

/// Prüft eine Data-URL (`data:image/(png|jpeg|webp);base64,...`), bevor sie
/// gespeichert oder angezeigt wird.
pub fn ist_bild_data_url(wert: &str) -> bool {
    let rest = if let Some(r) = wert.strip_prefix("data:image/png;base64,") {
        r
    } else if let Some(r) = wert.strip_prefix("data:image/jpeg;base64,") {
        r
    } else if let Some(r) = wert.strip_prefix("data:image/webp;base64,") {
        r
    } else {
        return false;
    };

    if rest.is_empty() {
        return false;
    }
    let bytes = rest.as_bytes();
    let mut padding_gesehen = false;
    for &b in bytes {
        if b == b'=' {
            padding_gesehen = true;
        } else if padding_gesehen || !(b.is_ascii_alphanumeric() || b == b'+' || b == b'/') {
            return false;
        }
    }
    true
}

pub fn png_zu_data_url(bytes: &[u8]) -> String {
    format!("data:image/png;base64,{}", B64.encode(bytes))
}

pub fn data_url_zu_bytes(data_url: &str) -> Option<Vec<u8>> {
    let idx = data_url.find(";base64,")?;
    B64.decode(&data_url[idx + 8..]).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validiert_data_urls_und_typen() {
        assert!(ist_portrait_typ("character"));
        assert!(ist_portrait_typ("hall"));
        assert!(!ist_portrait_typ("other"));

        assert!(ist_bild_data_url("data:image/png;base64,iVBORw0KGgo="));
        assert!(ist_bild_data_url("data:image/jpeg;base64,/9j/4AAQ"));
        assert!(!ist_bild_data_url("data:text/html;base64,PHNjcmlwdD4="));
        assert!(!ist_bild_data_url("https://example.com/a.png"));
        assert!(!ist_bild_data_url("data:image/png;base64,"));
    }
}
