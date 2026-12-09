//! Stimmung einer Szene fürs Spielerfenster (`story_scenes.mood`).

pub const STIMMUNGEN: &[&str] = &[
    "nacht", "feuer", "wasser", "wald", "nebel", "gruft", "sturm",
];

/// Gültige Stimmung oder `""` (keine).
pub fn stimmung_von(wert: &str) -> &str {
    STIMMUNGEN
        .iter()
        .copied()
        .find(|s| *s == wert)
        .unwrap_or("")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn laesst_nur_bekannte_stimmungen_durch() {
        assert_eq!(stimmung_von("nacht"), "nacht");
        assert_eq!(stimmung_von(r#"x" onload"#), "");
    }
}
