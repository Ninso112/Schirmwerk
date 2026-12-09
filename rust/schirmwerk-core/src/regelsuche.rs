//! Volltextsuche im Regelwerk (Text aus `Regelwerk.pdf`).
//! Liefert Absätze, die alle Suchwörter enthalten, als Ausschnitt um den ersten Treffer.

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RegelTreffer {
    pub ausschnitt: String,
    pub position: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MarkiertesSegment {
    pub text: String,
    pub treffer: bool,
}

fn suchwoerter(anfrage: &str) -> Vec<String> {
    anfrage
        .to_lowercase()
        .split_whitespace()
        .filter(|w| w.chars().count() >= 2)
        .map(str::to_string)
        .collect()
}

/// Durchsucht `text` absatzweise nach allen Wörtern in `anfrage`.
pub fn suche_im_text(text: &str, anfrage: &str, max: usize, umfeld: usize) -> Vec<RegelTreffer> {
    let gesucht = suchwoerter(anfrage);
    if text.is_empty() || gesucht.is_empty() {
        return Vec::new();
    }

    let mut treffer: Vec<(usize, usize, String)> = Vec::new();
    let mut position = 0usize;

    for absatz in text.split("\n\n") {
        let absatz_trimmed = absatz.trim();
        let klein = absatz.to_lowercase();
        if !absatz_trimmed.is_empty() && gesucht.iter().all(|w| klein.contains(w.as_str())) {
            let erster_byte = gesucht
                .iter()
                .filter_map(|w| klein.find(w.as_str()))
                .min()
                .unwrap_or(0);
            // Auf sichere Char-Grenzen in `absatz` mappen:
            let char_indices: Vec<(usize, char)> = absatz.char_indices().collect();
            let erster_char_pos = char_indices
                .iter()
                .position(|&(b, _)| b >= erster_byte)
                .unwrap_or(0);
            let start_char = erster_char_pos.saturating_sub(umfeld);
            let ende_char = (erster_char_pos + umfeld).min(char_indices.len());
            let start_byte = char_indices
                .get(start_char)
                .map(|&(b, _)| b)
                .unwrap_or(absatz.len());
            let ende_byte = char_indices
                .get(ende_char)
                .map(|&(b, _)| b)
                .unwrap_or(absatz.len());

            let kern = absatz[start_byte..ende_byte]
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ");
            let ausschnitt = format!(
                "{}{}{}",
                if start_char > 0 { "…" } else { "" },
                kern,
                if ende_char < char_indices.len() {
                    "…"
                } else {
                    ""
                }
            );
            let gewicht: usize = gesucht
                .iter()
                .map(|w| klein.matches(w.as_str()).count())
                .sum();
            treffer.push((gewicht, position + erster_char_pos, ausschnitt));
        }
        position += absatz.chars().count() + 2;
    }

    treffer.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));
    treffer
        .into_iter()
        .take(max)
        .map(|(_, pos, ausschnitt)| RegelTreffer {
            ausschnitt,
            position: pos,
        })
        .collect()
}

/// Zerlegt einen Ausschnitt in Segmente, damit Suchwörter hervorgehoben werden können.
pub fn markiere_treffer(ausschnitt: &str, anfrage: &str) -> Vec<MarkiertesSegment> {
    let gesucht = suchwoerter(anfrage);
    if gesucht.is_empty() || ausschnitt.is_empty() {
        return if ausschnitt.is_empty() {
            Vec::new()
        } else {
            vec![MarkiertesSegment {
                text: ausschnitt.to_string(),
                treffer: false,
            }]
        };
    }

    let klein = ausschnitt.to_lowercase();
    let mut bereiche: Vec<(usize, usize)> = Vec::new();
    for wort in &gesucht {
        for (idx, _) in klein.match_indices(wort.as_str()) {
            let ende = idx + wort.len();
            // Nur gültige UTF-8-Grenzen von `ausschnitt` übernehmen
            if ausschnitt.is_char_boundary(idx) && ausschnitt.is_char_boundary(ende) {
                bereiche.push((idx, ende));
            }
        }
    }
    if bereiche.is_empty() {
        return vec![MarkiertesSegment {
            text: ausschnitt.to_string(),
            treffer: false,
        }];
    }
    bereiche.sort();
    let mut gemergt: Vec<(usize, usize)> = Vec::new();
    for (s, e) in bereiche {
        if let Some(last) = gemergt.last_mut()
            && s <= last.1
        {
            last.1 = last.1.max(e);
        } else {
            gemergt.push((s, e));
        }
    }

    let mut segmente = Vec::new();
    let mut cursor = 0usize;
    for (s, e) in gemergt {
        if s > cursor {
            segmente.push(MarkiertesSegment {
                text: ausschnitt[cursor..s].to_string(),
                treffer: false,
            });
        }
        segmente.push(MarkiertesSegment {
            text: ausschnitt[s..e].to_string(),
            treffer: true,
        });
        cursor = e;
    }
    if cursor < ausschnitt.len() {
        segmente.push(MarkiertesSegment {
            text: ausschnitt[cursor..].to_string(),
            treffer: false,
        });
    }
    segmente
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sucht_im_text_und_markiert_treffer() {
        let text = "Erster Absatz.\n\nKritischer Erfolg bei einem W100 Wurf ist zehn Prozent.\n\nNoch etwas.";
        let treffer = suche_im_text(text, "W100 erfolg", 20, 280);
        assert_eq!(treffer.len(), 1);
        assert!(treffer[0].ausschnitt.contains("W100"));

        let segmente = markiere_treffer(&treffer[0].ausschnitt, "W100 erfolg");
        assert!(segmente.iter().any(|s| s.treffer && s.text == "W100"));
        assert!(segmente.iter().any(|s| s.treffer && s.text == "Erfolg"));
    }
}
