//! Lädt fertige Abenteuer und Bilder live aus dem HTBAH-Wiki (`howtobeahero.de`).
//! Port von `src/main/wikiAbenteuer.js` (CC BY-NC-SA 4.0 wird je Import mitgeführt).

use std::collections::HashSet;
use std::sync::OnceLock;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use url::Url;

const API: &str = "https://howtobeahero.de/api.php";
pub const WIKI_LIZENZ: &str =
    "CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)";
const ZEITLIMIT_MS: u64 = 20_000;
const MAX_ZEICHEN: usize = 2_000_000;
const MIN_KANTE: u64 = 200;
const MAX_BILD_BYTES: usize = 20 * 1024 * 1024;

pub const WIKI_KATEGORIEN: &[(&str, &str)] = &[
    ("Offizielle Abenteuer", "offiziell"),
    ("Bestätigte Abenteuer", "bestaetigt"),
    ("\"Wilde\" Abenteuer", "wild"),
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WikiAbenteuerEintrag {
    pub titel: String,
    pub art: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WikiBild {
    pub name: String,
    pub breite: u64,
    pub hoehe: u64,
    pub seite: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WikiAbenteuerDaten {
    pub titel: String,
    pub text: String,
    pub quelle: String,
    pub lizenz: String,
    pub bilder: Vec<WikiBild>,
}

static RUNTIME: OnceLock<tokio::runtime::Runtime> = OnceLock::new();
static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

fn rt() -> &'static tokio::runtime::Runtime {
    RUNTIME.get_or_init(|| {
        tokio::runtime::Builder::new_multi_thread()
            .worker_threads(1)
            .enable_all()
            .build()
            .expect("Tokio-Runtime für Wiki-Import")
    })
}

fn client() -> &'static reqwest::Client {
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent("Schirmwerk (HTBAH-Spielleitung)")
            .timeout(Duration::from_millis(ZEITLIMIT_MS))
            .build()
            .expect("Reqwest-Client für Wiki-Import")
    })
}

async fn frage(params: &[(&str, &str)]) -> Result<Value, String> {
    let mut url = Url::parse(API).map_err(|e| e.to_string())?;
    {
        let mut qp = url.query_pairs_mut();
        qp.append_pair("format", "json");
        qp.append_pair("formatversion", "2");
        for (k, v) in params {
            qp.append_pair(k, v);
        }
    }
    let resp = client()
        .get(url)
        .send()
        .await
        .map_err(|e| format!("HTBAH-Wiki nicht erreichbar: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!(
            "Das HTBAH-Wiki antwortet nicht (HTTP {}).",
            resp.status().as_u16()
        ));
    }
    let json: Value = resp
        .json()
        .await
        .map_err(|e| format!("Ungültige Wiki-Antwort: {e}"))?;
    if let Some(err) = json.get("error") {
        let info = err
            .get("info")
            .or_else(|| err.get("code"))
            .and_then(|v| v.as_str())
            .unwrap_or("Unbekannter Wiki-Fehler");
        return Err(format!("HTBAH-Wiki: {info}"));
    }
    Ok(json)
}

pub fn liste_wiki_abenteuer() -> Result<Vec<WikiAbenteuerEintrag>, String> {
    rt().block_on(async {
        let mut gesehen = HashSet::new();
        let mut liste = Vec::new();
        for (kategorie, art) in WIKI_KATEGORIEN {
            let cmtitle = format!("Kategorie:{kategorie}");
            let json = frage(&[
                ("action", "query"),
                ("list", "categorymembers"),
                ("cmtitle", &cmtitle),
                ("cmnamespace", "0"),
                ("cmlimit", "500"),
            ])
            .await?;
            if let Some(members) = json
                .pointer("/query/categorymembers")
                .and_then(|v| v.as_array())
            {
                for m in members {
                    if let Some(title) = m.get("title").and_then(|v| v.as_str()) {
                        if gesehen.insert(title.to_string()) {
                            liste.push(WikiAbenteuerEintrag {
                                titel: title.to_string(),
                                art: (*art).to_string(),
                            });
                        }
                    }
                }
            }
        }
        Ok(liste)
    })
}

fn wiki_page_url(title: &str) -> String {
    let mut url = Url::parse("https://howtobeahero.de/index.php").unwrap();
    url.query_pairs_mut()
        .append_pair("title", &title.replace(' ', "_"));
    url.to_string()
}

fn ohne_datei_praefix(titel: &str) -> &str {
    titel
        .strip_prefix("Datei:")
        .or_else(|| titel.strip_prefix("File:"))
        .unwrap_or(titel)
}

async fn wiki_bilder_async(titel: &str) -> Vec<WikiBild> {
    let Ok(json) = frage(&[
        ("action", "query"),
        ("titles", titel),
        ("generator", "images"),
        ("gimlimit", "100"),
        ("prop", "imageinfo"),
        ("iiprop", "size|mime"),
    ])
    .await
    else {
        return Vec::new();
    };

    let Some(pages) = json.pointer("/query/pages").and_then(|v| v.as_array()) else {
        return Vec::new();
    };

    let mut bilder = Vec::new();
    for p in pages {
        let raw_title = p.get("title").and_then(|v| v.as_str()).unwrap_or("");
        let Some(info) = p.pointer("/imageinfo/0") else {
            continue;
        };
        let mime = info.get("mime").and_then(|v| v.as_str()).unwrap_or("");
        let w = info.get("width").and_then(|v| v.as_u64()).unwrap_or(0);
        let h = info.get("height").and_then(|v| v.as_u64()).unwrap_or(0);
        if !matches!(
            mime,
            "image/png" | "image/jpeg" | "image/gif" | "image/webp"
        ) || w.max(h) < MIN_KANTE
        {
            continue;
        }
        let name = ohne_datei_praefix(raw_title).to_string();
        let seite = wiki_page_url(&format!("Datei:{name}"));
        bilder.push(WikiBild {
            name,
            breite: w,
            hoehe: h,
            seite,
        });
    }
    bilder.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    bilder
}

pub fn lade_wiki_abenteuer(titel: &str) -> Result<WikiAbenteuerDaten, String> {
    let name = titel.trim();
    if name.is_empty() || name.chars().count() > 255 {
        return Err("Ungültiger Abenteuer-Titel.".into());
    }
    rt().block_on(async {
        let json = frage(&[
            ("action", "parse"),
            ("page", name),
            ("prop", "text"),
            ("redirects", "1"),
            ("disabletoc", "1"),
            ("disableeditsection", "1"),
            ("disablelimitreport", "1"),
        ])
        .await?;
        let html = json
            .pointer("/parse/text")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if html.len() > MAX_ZEICHEN {
            return Err("Das Abenteuer ist zu gross für den Import.".into());
        }
        let echter_titel = json
            .pointer("/parse/title")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(name)
            .to_string();

        let bilder = wiki_bilder_async(&echter_titel).await;
        let quelle = wiki_page_url(&echter_titel);
        Ok(WikiAbenteuerDaten {
            titel: echter_titel,
            text: html_zu_text(html),
            quelle,
            lizenz: WIKI_LIZENZ.to_string(),
            bilder,
        })
    })
}

pub fn lade_wiki_bild(name: &str) -> Result<Vec<u8>, String> {
    let datei = ohne_datei_praefix(name.trim());
    if datei.is_empty() || datei.chars().count() > 255 {
        return Err("Ungültiger Bildname.".into());
    }
    rt().block_on(async {
        let title_arg = format!("Datei:{datei}");
        let json = frage(&[
            ("action", "query"),
            ("titles", &title_arg),
            ("prop", "imageinfo"),
            ("iiprop", "url|size|mime"),
        ])
        .await?;
        let Some(info) = json.pointer("/query/pages/0/imageinfo/0") else {
            return Err(format!("Bild „{datei}“ nicht gefunden."));
        };
        let mime = info.get("mime").and_then(|v| v.as_str()).unwrap_or("");
        let size = info.get("size").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
        let raw_url = info.get("url").and_then(|v| v.as_str()).unwrap_or("");
        if !matches!(
            mime,
            "image/png" | "image/jpeg" | "image/gif" | "image/webp"
        ) {
            return Err(format!("Bild „{datei}“ nicht gefunden."));
        }
        if size > MAX_BILD_BYTES {
            return Err(format!("Bild „{datei}“ ist zu gross."));
        }
        let base = Url::parse(API).unwrap();
        let url = base
            .join(raw_url)
            .map_err(|_| "Ungültige Bildadresse.".to_string())?;
        if url.scheme() != "https" || url.host_str() != Some("howtobeahero.de") {
            return Err("Bildadresse ausserhalb des HTBAH-Wikis.".into());
        }
        let resp = client()
            .get(url)
            .send()
            .await
            .map_err(|e| format!("Bild „{datei}“ liess sich nicht laden: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!(
                "Bild „{datei}“ liess sich nicht laden (HTTP {}).",
                resp.status().as_u16()
            ));
        }
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("Fehler beim Lesen von „{datei}“: {e}"))?;
        if bytes.len() > MAX_BILD_BYTES {
            return Err(format!("Bild „{datei}“ ist zu gross."));
        }
        Ok(bytes.to_vec())
    })
}

/// Wandelt gerendertes MediaWiki-HTML in lesbaren Text um (`## ` Überschriften, `- ` Listen).
pub fn html_zu_text(html: &str) -> String {
    let mut s = strip_tag_block(html, "script");
    s = strip_tag_block(&s, "style");

    let mut out = String::with_capacity(s.len());
    let mut rest = s.as_str();

    while let Some(lt) = rest.find('<') {
        out.push_str(&rest[..lt]);
        let after_lt = &rest[lt + 1..];
        let Some(gt) = after_lt.find('>') else {
            out.push_str(&rest[lt..]);
            rest = "";
            break;
        };
        let tag_raw = after_lt[..gt].trim();
        rest = &after_lt[gt + 1..];

        let tag_lower = tag_raw.to_lowercase();
        if let Some(level_ch) = tag_lower.strip_prefix('h').and_then(|r| {
            let first = r.chars().next()?;
            if ('1'..='6').contains(&first)
                && (r.len() == 1 || r.as_bytes()[1].is_ascii_whitespace())
            {
                Some(first)
            } else {
                None
            }
        }) {
            let close_pat = format!("</h{level_ch}");
            if let Some(end_idx) = rest.to_lowercase().find(&close_pat) {
                let inner = strip_all_tags(&rest[..end_idx]);
                let lvl = (level_ch as u8 - b'0').min(4) as usize;
                out.push_str("\n\n");
                out.push_str(&"#".repeat(lvl));
                out.push(' ');
                out.push_str(inner.trim());
                out.push_str("\n\n");
                if let Some(after_close_gt) = rest[end_idx..].find('>') {
                    rest = &rest[end_idx + after_close_gt + 1..];
                } else {
                    rest = "";
                }
                continue;
            }
        }

        let name = tag_lower.split_whitespace().next().unwrap_or("");
        match name {
            "li" => out.push_str("\n- "),
            "br" | "br/" => out.push('\n'),
            "/p" | "/ul" | "/ol" | "/dl" | "/table" | "/blockquote" => out.push_str("\n\n"),
            "/div" | "/tr" | "/dd" | "/dt" => out.push('\n'),
            "/td" | "/th" => out.push(' '),
            _ => {}
        }
    }
    out.push_str(rest);

    let decoded = decode_entities(&out);

    let mut clean_lines = Vec::new();
    let mut empty_run = 0usize;
    for raw_line in decoded.lines() {
        let collapsed: String = raw_line
            .split([' ', '\t'])
            .filter(|p| !p.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        let trimmed = collapsed.trim();
        if is_noise_line(trimmed) {
            continue;
        }
        if trimmed.is_empty() {
            empty_run += 1;
            if empty_run == 1 && !clean_lines.is_empty() {
                clean_lines.push(String::new());
            }
        } else {
            empty_run = 0;
            clean_lines.push(trimmed.to_string());
        }
    }

    clean_lines.join("\n").trim().to_string()
}

fn is_noise_line(line: &str) -> bool {
    matches!(
        line,
        "Video laden" | "YouTube" | "Fortfahren" | "Ausblenden"
    ) || line.starts_with("YouTube sammelt möglicherweise")
        || line.starts_with("Falls das Video nicht richtig angezeigt wird")
}

fn strip_tag_block(input: &str, tag: &str) -> String {
    let open = format!("<{tag}");
    let close = format!("</{tag}>");
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    loop {
        let lower = rest.to_lowercase();
        let Some(start) = lower.find(&open) else {
            out.push_str(rest);
            break;
        };
        out.push_str(&rest[..start]);
        if let Some(end_rel) = lower[start..].find(&close) {
            rest = &rest[start + end_rel + close.len()..];
        } else {
            break;
        }
    }
    out
}

fn strip_all_tags(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_tag = false;
    for ch in input.chars() {
        match ch {
            '<' => in_tag = true,
            '>' if in_tag => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out
}

fn decode_entities(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(amp) = rest.find('&') {
        out.push_str(&rest[..amp]);
        let after = &rest[amp + 1..];
        if let Some(semi) = after.find(';') {
            if semi <= 12 {
                let ent = &after[..semi];
                let decoded = if let Some(num) = ent.strip_prefix('#') {
                    let cp = if let Some(hex) = num.strip_prefix('x').or_else(|| num.strip_prefix('X')) {
                        u32::from_str_radix(hex, 16).ok()
                    } else {
                        num.parse::<u32>().ok()
                    };
                    cp.and_then(char::from_u32).map(|c| c.to_string())
                } else {
                    match ent.to_lowercase().as_str() {
                        "amp" => Some("&".to_string()),
                        "lt" => Some("<".to_string()),
                        "gt" => Some(">".to_string()),
                        "quot" => Some("\"".to_string()),
                        "apos" => Some("'".to_string()),
                        "nbsp" => Some(" ".to_string()),
                        _ => None,
                    }
                };
                if let Some(d) = decoded {
                    out.push_str(&d);
                    rest = &after[semi + 1..];
                    continue;
                }
            }
        }
        out.push('&');
        rest = after;
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wandelt_wiki_html_in_lesbaren_text_und_entitaeten() {
        let html = r#"
            <style>.x{color:red}</style>
            <h2>Kapitel &amp; Intro</h2>
            <p>Ein Dorf voller &quot;Helden&quot; &#8212; alt.</p>
            <ul><li>Erster Punkt</li><li>Zweiter&#99999999; Punkt</li></ul>
            <div>Video laden</div>
        "#;
        let txt = html_zu_text(html);
        assert!(txt.contains("## Kapitel & Intro"));
        assert!(txt.contains("Ein Dorf voller \"Helden\" — alt."));
        assert!(txt.contains("- Erster Punkt"));
        assert!(txt.contains("&#99999999;"));
        assert!(!txt.contains("Video laden"));
        assert!(!txt.contains("color:red"));
    }

    #[test]
    fn lehnt_ungueltige_titel_und_bildnamen_ab() {
        assert!(lade_wiki_abenteuer("  ").is_err());
        assert!(lade_wiki_bild("").is_err());
    }
}
