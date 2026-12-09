//! Schlagworte (Bestiarium, Gegenstände, Gegenstands-Bibliothek) und der
//! Gegenstands-Filter einer Kampagne.

use std::collections::{BTreeSet, HashSet};

use serde::{Deserialize, Serialize};

pub const ITEM_FILTER_META_KEY: &str = "itemFilter";

/// Legt Schlagworte sortiert, klein und doppelfrei als `",a,b,"` ab,
/// sodass `LIKE '%,fliegt,%'` exakt das ganze Wort findet.
pub fn normalisiere_tags(roh: &str) -> String {
    let sauber: BTreeSet<String> = roh
        .split(',')
        .map(|t| t.trim().to_lowercase())
        .filter(|t| !t.is_empty())
        .collect();
    if sauber.is_empty() {
        String::new()
    } else {
        format!(",{},", sauber.into_iter().collect::<Vec<_>>().join(","))
    }
}

pub fn normalisiere_tags_liste<'a>(liste: impl IntoIterator<Item = &'a str>) -> String {
    let sauber: BTreeSet<String> = liste
        .into_iter()
        .map(|t| t.trim().to_lowercase())
        .filter(|t| !t.is_empty())
        .collect();
    if sauber.is_empty() {
        String::new()
    } else {
        format!(",{},", sauber.into_iter().collect::<Vec<_>>().join(","))
    }
}

/// Macht aus der Ablageform wieder eine lesbare Liste.
pub fn tags_als_liste(roh: &str) -> Vec<String> {
    roh.split(',')
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map(str::to_string)
        .collect()
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ItemFilter {
    pub ausgeschlossen: Vec<String>,
}

pub fn lese_item_filter(roh: Option<&str>) -> ItemFilter {
    let Some(text) = roh.filter(|s| !s.is_empty()) else {
        return ItemFilter::default();
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(text) else {
        return ItemFilter::default();
    };
    let liste: Vec<&str> = val
        .get("ausgeschlossen")
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(|v| v.as_str()).collect())
        .unwrap_or_default();
    ItemFilter {
        ausgeschlossen: tags_als_liste(&normalisiere_tags_liste(liste)),
    }
}

pub fn schreibe_item_filter(filter: &ItemFilter) -> String {
    let sauber = tags_als_liste(&normalisiere_tags_liste(
        filter.ausgeschlossen.iter().map(String::as_str),
    ));
    serde_json::to_string(&ItemFilter {
        ausgeschlossen: sauber,
    })
    .unwrap_or_else(|_| r#"{"ausgeschlossen":[]}"#.to_string())
}

/// Schlagworte eines Gegenstands, die in der Kampagne ausgeschlossen sind.
pub fn ausgeschlossene_tags(tags_roh: &str, filter: &ItemFilter) -> Vec<String> {
    let verboten: HashSet<&str> = filter.ausgeschlossen.iter().map(String::as_str).collect();
    tags_als_liste(&normalisiere_tags(tags_roh))
        .into_iter()
        .filter(|t| verboten.contains(t.as_str()))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalisiert_und_filtert_tags() {
        assert_eq!(
            normalisiere_tags(" Fliegt, untot, fliegt "),
            ",fliegt,untot,"
        );
        assert_eq!(normalisiere_tags("  "), "");
        assert_eq!(tags_als_liste(",fliegt,untot,"), vec!["fliegt", "untot"]);

        let f = lese_item_filter(Some(r#"{"ausgeschlossen":["Schusswaffe"," Magie "]}"#));
        assert_eq!(f.ausgeschlossen, vec!["magie", "schusswaffe"]);
        assert_eq!(
            ausgeschlossene_tags(",schusswaffe,eisen,", &f),
            vec!["schusswaffe"]
        );
    }
}
