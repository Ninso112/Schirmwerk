//! Ansehen der Gruppe bei einer Fraktion: `-3` (verfeindet) bis `+3` (verbündet).
//! Ab `-2` gilt eine Fraktion als feindlich.

pub const ANSEHEN_MIN: i64 = -3;
pub const ANSEHEN_MAX: i64 = 3;
pub const FEINDLICH_AB: i64 = -2;

pub fn klemme_ansehen(wert: i64) -> i64 {
    wert.clamp(ANSEHEN_MIN, ANSEHEN_MAX)
}

/// Rundet und klemmt auch Fließkommazahlen oder ungültige Werte (`NaN` -> `0`).
pub fn klemme_ansehen_f64(wert: f64) -> i64 {
    if !wert.is_finite() {
        return 0;
    }
    klemme_ansehen(wert.round() as i64)
}

/// Übersetzungsschlüssel der Stufe, z. B. `"reputation_-3"`.
pub fn ansehen_key(wert: i64) -> String {
    format!("reputation_{}", klemme_ansehen(wert))
}

pub fn ist_feindlich(wert: i64) -> bool {
    klemme_ansehen(wert) <= FEINDLICH_AB
}

/// Wird die Fraktion durch diese Änderung gerade feindlich?
pub fn wird_feindlich(vorher: i64, nachher: i64) -> bool {
    !ist_feindlich(vorher) && ist_feindlich(nachher)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn klemmt_auf_minus_3_bis_plus_3() {
        assert_eq!(klemme_ansehen(7), 3);
        assert_eq!(klemme_ansehen(-9), -3);
        assert_eq!(klemme_ansehen_f64(f64::NAN), 0);
        assert_eq!(ansehen_key(-5), "reputation_-3");
    }

    #[test]
    fn meldet_nur_uebergang_ins_feindliche() {
        assert!(ist_feindlich(-2));
        assert!(wird_feindlich(-1, -2));
        assert!(!wird_feindlich(-2, -3));
        assert!(!wird_feindlich(0, -1));
    }
}
