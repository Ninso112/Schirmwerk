//! Zeit-Helfer für SQLite-UTC-Zeitstempel, ISO-8601-Daten und Ortszeit.

use chrono::{DateTime, Local, NaiveDate, NaiveDateTime, SecondsFormat, Utc};

/// Parst einen SQLite-Zeitstempel (`"YYYY-MM-DD HH:MM:SS"` in UTC), ein
/// Datum (`"YYYY-MM-DD"`) oder ein RFC-3339/ISO-Datum in Millisekunden seit Epoch.
pub fn parse_zeit_ms(text: &str) -> Option<i64> {
    let s = text.trim();
    if s.is_empty() {
        return None;
    }
    if let Ok(dt) = DateTime::parse_from_rfc3339(s) {
        return Some(dt.timestamp_millis());
    }
    if let Ok(ndt) = NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S") {
        return Some(ndt.and_utc().timestamp_millis());
    }
    if let Ok(ndt) = NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S%.f") {
        return Some(ndt.and_utc().timestamp_millis());
    }
    if let Ok(nd) = NaiveDate::parse_from_str(s, "%Y-%m-%d") {
        return nd
            .and_hms_opt(0, 0, 0)
            .map(|ndt| ndt.and_utc().timestamp_millis());
    }
    None
}

/// Heutiges Datum als `JJJJ-MM-TT` in Ortszeit.
pub fn heute_lokal() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

/// Aktueller UTC-Zeitpunkt im ISO-8601-Format.
pub fn jetzt_iso_utc() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// Formatiert einen SQLite-UTC-Zeitstempel in Ortszeit (`DD.MM.YYYY, HH:MM:SS`).
pub fn format_lokal(text: &str) -> String {
    let Some(ms) = parse_zeit_ms(text) else {
        return text.to_string();
    };
    let Some(dt_utc) = DateTime::<Utc>::from_timestamp_millis(ms) else {
        return text.to_string();
    };
    let lokal: DateTime<Local> = dt_utc.with_timezone(&Local);
    lokal.format("%d.%m.%Y, %H:%M:%S").to_string()
}
