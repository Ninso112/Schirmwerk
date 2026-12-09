//! Zerlegt große Abenteuer-Texte an Absatzgrenzen für sequenzielle KI-Importe.

pub const TEIL_ZEICHEN: usize = 12_000;

/// Schneidet `text` an Leerzeilen-Absätzen in Stücke bis maximal `max` Zeichen.
/// Riesenabsätze ohne Leerzeilen werden hart geschnitten.
pub fn teile_text(text: &str, max: usize) -> Vec<String> {
    if max == 0 {
        return Vec::new();
    }
    let normalized = text.replace("\r\n", "\n").replace('\r', "\n");

    let mut absaetze: Vec<String> = Vec::new();
    let mut block: Vec<&str> = Vec::new();
    for line in normalized.lines() {
        if line.trim().is_empty() {
            if !block.is_empty() {
                let joined = block.join("\n").trim().to_string();
                if !joined.is_empty() {
                    absaetze.push(joined);
                }
                block.clear();
            }
        } else {
            block.push(line);
        }
    }
    if !block.is_empty() {
        let joined = block.join("\n").trim().to_string();
        if !joined.is_empty() {
            absaetze.push(joined);
        }
    }

    let mut teile = Vec::new();
    let mut aktuell = String::new();

    for absatz in absaetze {
        let chars: Vec<char> = absatz.chars().collect();
        let stuecke: Vec<String> = if chars.len() > max {
            chars
                .chunks(max)
                .map(|chunk| chunk.iter().collect())
                .collect()
        } else {
            vec![absatz]
        };
        for stueck in stuecke {
            let stueck_len = stueck.chars().count();
            let aktuell_len = aktuell.chars().count();
            if !aktuell.is_empty() && aktuell_len + stueck_len + 2 > max {
                teile.push(aktuell);
                aktuell = String::new();
            }
            if aktuell.is_empty() {
                aktuell = stueck;
            } else {
                aktuell.push_str("\n\n");
                aktuell.push_str(&stueck);
            }
        }
    }
    if !aktuell.is_empty() {
        teile.push(aktuell);
    }
    teile
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schneidet_an_absatzgrenzen_und_zerlegt_riesenabsaetze() {
        let text = format!(
            "{}\n\n{}\n\n{}",
            "a".repeat(40),
            "b".repeat(40),
            "c".repeat(40)
        );
        assert_eq!(
            teile_text(&text, 90),
            vec![
                format!("{}\n\n{}", "a".repeat(40), "b".repeat(40)),
                "c".repeat(40),
            ]
        );

        let riesig = teile_text(&"x".repeat(250), 100);
        let laengen: Vec<usize> = riesig.iter().map(|t| t.chars().count()).collect();
        assert_eq!(laengen, vec![100, 100, 50]);
        assert!(teile_text("  \n\n ", 100).is_empty());
    }
}
