//! Nebel des Krieges über der Kampagnenkarte.
//! Gespeichert als Folge von Pinselstrichen `[x, y, r, aufdecken]`.

use serde::{Deserialize, Serialize};

pub const MAX_FOG_OPS: usize = 20_000;

/// Ein Kreis, der jede Karte ganz abdeckt (`"alles aufdecken"`).
pub const ALLES: FogOp = FogOp {
    x: 0.5,
    y: 0.5,
    r: 4.0,
    aufdecken: true,
};

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct FogOp {
    pub x: f64,
    pub y: f64,
    pub r: f64,
    pub aufdecken: bool,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct FogState {
    pub enabled: bool,
    pub ops: Vec<FogOp>,
}

#[derive(Serialize, Deserialize)]
struct FogJson {
    #[serde(default)]
    enabled: bool,
    #[serde(default)]
    ops: Vec<[f64; 4]>,
}

/// Liest den gespeicherten Stand; Unlesbares wird zu `"aus, alles verdeckt"`.
pub fn lese_nebel(roh: Option<&str>) -> FogState {
    let Some(text) = roh.filter(|s| !s.is_empty()) else {
        return FogState::default();
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(text) else {
        return FogState::default();
    };
    let enabled = val
        .get("enabled")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let mut ops: Vec<FogOp> = val
        .get("ops")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let op = item.as_array()?;
                    if op.len() != 4 {
                        return None;
                    }
                    let x = op[0].as_f64().filter(|n| n.is_finite())?;
                    let y = op[1].as_f64().filter(|n| n.is_finite())?;
                    let r = op[2].as_f64().filter(|n| n.is_finite())?;
                    let flag = op[3].as_f64().unwrap_or(0.0);
                    Some(FogOp {
                        x,
                        y,
                        r,
                        aufdecken: (flag - 1.0).abs() < f64::EPSILON,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    if ops.len() > MAX_FOG_OPS {
        ops = ops.split_off(ops.len() - MAX_FOG_OPS);
    }
    FogState { enabled, ops }
}

pub fn schreibe_nebel(state: &FogState) -> String {
    let start = state.ops.len().saturating_sub(MAX_FOG_OPS);
    let ops = state.ops[start..]
        .iter()
        .map(|op| [op.x, op.y, op.r, if op.aufdecken { 1.0 } else { 0.0 }])
        .collect();
    serde_json::to_string(&FogJson {
        enabled: state.enabled,
        ops,
    })
    .unwrap_or_else(|_| r#"{"enabled":false,"ops":[]}"#.to_string())
}

/// Liegt der Punkt `(x, y)` frei? `seitenverhaeltnis` = Höhe/Breite des Bildes.
pub fn ist_aufgedeckt(ops: &[FogOp], x: f64, y: f64, seitenverhaeltnis: f64) -> bool {
    for op in ops.iter().rev() {
        let dx = x - op.x;
        let dy = (y - op.y) * seitenverhaeltnis;
        if dx * dx + dy * dy <= op.r * op.r {
            return op.aufdecken;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rundreise_und_verdeckt_standard() {
        assert_eq!(lese_nebel(Some("kaputt")), FogState::default());
        let s = FogState {
            enabled: true,
            ops: vec![
                FogOp {
                    x: 0.5,
                    y: 0.5,
                    r: 0.2,
                    aufdecken: true,
                },
                FogOp {
                    x: 0.5,
                    y: 0.5,
                    r: 0.1,
                    aufdecken: false,
                },
            ],
        };
        assert_eq!(lese_nebel(Some(&schreibe_nebel(&s))), s);
        assert!(!ist_aufgedeckt(&s.ops, 0.5, 0.5, 1.0));
        assert!(ist_aufgedeckt(&s.ops, 0.65, 0.5, 1.0));
        assert!(ist_aufgedeckt(&[ALLES], 0.99, 0.99, 2.0));
    }
}
