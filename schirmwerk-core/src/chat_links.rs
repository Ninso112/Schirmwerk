//! Verlinkt Namen bekannter Einträge in einer KI-Antwort (`schirmwerk:<type>/<id>`).
//! Code-Blöcke, Inline-Code, bestehende Links und URLs bleiben unberührt.

use std::collections::{HashMap, HashSet};

pub const LINK_SCHEMA: &str = "schirmwerk:";
const MIN_LAENGE: usize = 3;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LinkEintrag {
    pub name: String,
    pub entity_type: String,
    pub id: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LinkZiel {
    pub entity_type: String,
    pub id: i64,
}

pub fn link_ziel(entity_type: &str, id: i64) -> String {
    format!("{LINK_SCHEMA}{entity_type}/{id}")
}

/// Gegenstück zu `link_ziel`; `None` für fremde oder ungültige Links.
pub fn lese_link_ziel(href: &str) -> Option<LinkZiel> {
    let rest = href.strip_prefix(LINK_SCHEMA)?;
    let (entity_type, id_str) = rest.split_once('/')?;
    if entity_type.is_empty()
        || !entity_type.bytes().all(|b| b.is_ascii_lowercase() || b == b'_')
        || id_str.is_empty()
        || !id_str.bytes().all(|b| b.is_ascii_digit())
    {
        return None;
    }
    let id = id_str.parse::<i64>().ok()?;
    Some(LinkZiel {
        entity_type: entity_type.to_string(),
        id,
    })
}

fn escape_link_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        if matches!(c, '[' | ']' | '\\') {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

fn ist_wortzeichen(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}

/// Findet den nächsten geschützten Bereich (Codeblock, Inline-Code, Markdown-Link,
/// Autolink, nackte http(s)-URL) ab `start` (Byte-Index in `s`).
fn finde_naechsten_geschuetzten_bereich(s: &str, start: usize) -> Option<(usize, usize)> {
    let bytes = s.as_bytes();
    let mut i = start;
    while i < bytes.len() {
        // 1. Fenced code block ```...```
        if s[i..].starts_with("```") {
            let ende = s[i + 3..]
                .find("```")
                .map(|rel| i + 3 + rel + 3)
                .unwrap_or(s.len());
            return Some((i, ende));
        }
        // 2. Inline code `...` (ohne Zeilenumbruch)
        if bytes[i] == b'`' {
            if let Some(rel) = s[i + 1..].find(['`', '\n']) {
                if s.as_bytes()[i + 1 + rel] == b'`' {
                    return Some((i, i + 1 + rel + 1));
                }
            }
        }
        // 3. Markdown link or image: [text](url) or ![alt](url)
        if (bytes[i] == b'!' && s[i..].starts_with("![")) || bytes[i] == b'[' {
            let bracket_start = if bytes[i] == b'!' { i + 1 } else { i };
            if let Some(close_br) = finde_auf_gleicher_zeile(&s[bracket_start + 1..], b']') {
                let after_br = bracket_start + 1 + close_br + 1;
                if after_br < s.len() && s.as_bytes()[after_br] == b'(' {
                    if let Some(close_par) = finde_auf_gleicher_zeile(&s[after_br + 1..], b')') {
                        return Some((i, after_br + 1 + close_par + 1));
                    }
                }
            }
        }
        // 4. Autolink <...>
        if bytes[i] == b'<' {
            if let Some(rel) = finde_auf_gleicher_zeile(&s[i + 1..], b'>') {
                if rel > 0 {
                    return Some((i, i + 1 + rel + 1));
                }
            }
        }
        // 5. Bare http:// or https:// URL
        if (s[i..].starts_with("http://") || s[i..].starts_with("https://"))
            && (i == 0 || !s[..i].chars().next_back().is_some_and(ist_wortzeichen))
        {
            let mut ende = i;
            for (off, ch) in s[i..].char_indices() {
                if ch.is_whitespace() || matches!(ch, ')' | '>' | ']') {
                    break;
                }
                ende = i + off + ch.len_utf8();
            }
            return Some((i, ende));
        }

        let ch_len = s[i..].chars().next().map_or(1, |c| c.len_utf8());
        i += ch_len;
    }
    None
}

fn finde_auf_gleicher_zeile(s: &str, ziel: u8) -> Option<usize> {
    for (idx, &b) in s.as_bytes().iter().enumerate() {
        if b == b'\n' {
            return None;
        }
        if b == ziel {
            return Some(idx);
        }
    }
    None
}

/// Ersetzt die jeweils erste Erwähnung eindeutiger Namen durch `schirmwerk:`-Links.
pub fn verlinke_namen(text: &str, eintraege: &[LinkEintrag]) -> String {
    if text.is_empty() || eintraege.is_empty() {
        return text.to_string();
    }

    let mut zaehler: HashMap<&str, usize> = HashMap::new();
    for e in eintraege {
        let name = e.name.trim();
        if name.chars().count() >= MIN_LAENGE {
            *zaehler.entry(name).or_insert(0) += 1;
        }
    }

    let mut nach_name: HashMap<&str, &LinkEintrag> = HashMap::new();
    for e in eintraege {
        let name = e.name.trim();
        if zaehler.get(name).copied() == Some(1) {
            nach_name.insert(name, e);
        }
    }
    if nach_name.is_empty() {
        return text.to_string();
    }

    // Längste Namen zuerst, bei Gleichstand deterministisch sortiert.
    let mut namen: Vec<&str> = nach_name.keys().copied().collect();
    namen.sort_by(|a, b| b.len().cmp(&a.len()).then_with(|| a.cmp(b)));

    let mut verlinkt: HashSet<&str> = HashSet::new();
    let mut ergebnis = String::with_capacity(text.len());
    let mut pos = 0;

    while pos < text.len() {
        let (seg_end, next_pos) = match finde_naechsten_geschuetzten_bereich(text, pos) {
            Some((s, e)) => (s, e),
            None => (text.len(), text.len()),
        };

        if seg_end > pos {
            ersetze_segment(&text[pos..seg_end], &namen, &nach_name, &mut verlinkt, &mut ergebnis);
        }
        if next_pos > seg_end {
            ergebnis.push_str(&text[seg_end..next_pos]);
        }
        pos = next_pos;
    }

    ergebnis
}

fn ersetze_segment<'a>(
    segment: &str,
    namen: &[&'a str],
    nach_name: &HashMap<&'a str, &LinkEintrag>,
    verlinkt: &mut HashSet<&'a str>,
    out: &mut String,
) {
    let mut idx = 0;
    while idx < segment.len() {
        let mut treffer: Option<&'a str> = None;
        let davor_ok = idx == 0
            || !segment[..idx]
                .chars()
                .next_back()
                .is_some_and(ist_wortzeichen);

        if davor_ok {
            for &name in namen {
                if segment[idx..].starts_with(name) {
                    let nach_idx = idx + name.len();
                    let danach_ok = nach_idx == segment.len()
                        || !segment[nach_idx..]
                            .chars()
                            .next()
                            .is_some_and(ist_wortzeichen);
                    if danach_ok {
                        treffer = Some(name);
                        break;
                    }
                }
            }
        }

        if let Some(name) = treffer {
            if !verlinkt.contains(name) {
                if let Some(e) = nach_name.get(name) {
                    verlinkt.insert(name);
                    out.push('[');
                    out.push_str(&escape_link_text(name));
                    out.push_str("](");
                    out.push_str(&link_ziel(&e.entity_type, e.id));
                    out.push(')');
                    idx += name.len();
                    continue;
                }
            }
            out.push_str(name);
            idx += name.len();
        } else {
            let ch = segment[idx..].chars().next().unwrap();
            out.push(ch);
            idx += ch.len_utf8();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_eintraege() -> Vec<LinkEintrag> {
        vec![
            LinkEintrag { name: "Bela Krämer".into(), entity_type: "npcs".into(), id: 2 },
            LinkEintrag { name: "Bela".into(), entity_type: "characters".into(), id: 9 },
            LinkEintrag { name: "Ravenna".into(), entity_type: "locations".into(), id: 4 },
            LinkEintrag { name: "Ed".into(), entity_type: "npcs".into(), id: 5 },
            LinkEintrag { name: "Wache".into(), entity_type: "npcs".into(), id: 6 },
            LinkEintrag { name: "Wache".into(), entity_type: "npcs".into(), id: 7 },
        ]
    }

    #[test]
    fn verlinkt_erste_erwaehnung_laengere_namen_zuerst() {
        let eintraege = test_eintraege();
        let res = verlinke_namen(
            "Bela Krämer wartet in Ravenna. Bela Krämer lächelt. Bela nickt.",
            &eintraege,
        );
        assert_eq!(
            res,
            "[Bela Krämer](schirmwerk:npcs/2) wartet in [Ravenna](schirmwerk:locations/4). Bela Krämer lächelt. [Bela](schirmwerk:characters/9) nickt."
        );
    }

    #[test]
    fn trifft_nur_ganze_woerter_und_keine_kurzen_oder_doppelten() {
        let eintraege = test_eintraege();
        assert_eq!(
            verlinke_namen("Ravennas Hafen, Edda und die Wache.", &eintraege),
            "Ravennas Hafen, Edda und die Wache."
        );
    }

    #[test]
    fn laesst_code_und_vorhandene_links_unberuehrt() {
        let eintraege = test_eintraege();
        let text = "`Ravenna` und [Ravenna](https://x.de) und ```\nRavenna\n```, danach Ravenna.";
        assert_eq!(
            verlinke_namen(text, &eintraege),
            "`Ravenna` und [Ravenna](https://x.de) und ```\nRavenna\n```, danach [Ravenna](schirmwerk:locations/4)."
        );
    }

    #[test]
    fn laesst_nackte_urls_heil() {
        let eintraege = test_eintraege();
        assert_eq!(
            verlinke_namen("Siehe https://wiki.de/Ravenna und Ravenna.", &eintraege),
            "Siehe https://wiki.de/Ravenna und [Ravenna](schirmwerk:locations/4)."
        );
    }

    #[test]
    fn liest_nur_eigene_links_zurueck() {
        assert_eq!(
            lese_link_ziel(&link_ziel("npcs", 2)),
            Some(LinkZiel { entity_type: "npcs".into(), id: 2 })
        );
        assert_eq!(lese_link_ziel("https://x.de"), None);
        assert_eq!(lese_link_ziel("schirmwerk:npcs/abc"), None);
    }
}
