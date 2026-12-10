//! Farbschemata und Helligkeit für egui (8 Paletten in Hell und Dunkel).

use eframe::egui::{self, Color32, CornerRadius, FontId, Stroke, TextStyle, Visuals};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PaletteId {
    Standard,
    Gruvbox,
    Nord,
    Dracula,
    Solarized,
    Catppuccin,
    Everforest,
    TokyoNight,
}

impl PaletteId {
    pub const ALL: [PaletteId; 8] = [
        PaletteId::Standard,
        PaletteId::Gruvbox,
        PaletteId::Nord,
        PaletteId::Dracula,
        PaletteId::Solarized,
        PaletteId::Catppuccin,
        PaletteId::Everforest,
        PaletteId::TokyoNight,
    ];

    pub fn from_str(s: &str) -> Self {
        match s {
            "gruvbox" => PaletteId::Gruvbox,
            "nord" => PaletteId::Nord,
            "dracula" => PaletteId::Dracula,
            "solarized" => PaletteId::Solarized,
            "catppuccin" => PaletteId::Catppuccin,
            "everforest" => PaletteId::Everforest,
            "tokyonight" => PaletteId::TokyoNight,
            _ => PaletteId::Standard,
        }
    }

    pub const fn as_str(self) -> &'static str {
        match self {
            PaletteId::Standard => "standard",
            PaletteId::Gruvbox => "gruvbox",
            PaletteId::Nord => "nord",
            PaletteId::Dracula => "dracula",
            PaletteId::Solarized => "solarized",
            PaletteId::Catppuccin => "catppuccin",
            PaletteId::Everforest => "everforest",
            PaletteId::TokyoNight => "tokyonight",
        }
    }

    pub const fn label(self) -> &'static str {
        match self {
            PaletteId::Standard => "Schirmwerk",
            PaletteId::Gruvbox => "Gruvbox",
            PaletteId::Nord => "Nord",
            PaletteId::Dracula => "Dracula",
            PaletteId::Solarized => "Solarized",
            PaletteId::Catppuccin => "Catppuccin",
            PaletteId::Everforest => "Everforest",
            PaletteId::TokyoNight => "Tokyo Night",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ThemeColors {
    pub dark: bool,
    pub accent: Color32,
    pub accent_soft: Color32,
    pub bg: Color32,
    pub bg_elevated: Color32,
    pub bg_subtle: Color32,
    pub border_subtle: Color32,
    pub border_strong: Color32,
    pub text: Color32,
    pub text_muted: Color32,
    pub danger: Color32,
    pub success: Color32,
    pub warning: Color32,
}

const fn rgb(r: u8, g: u8, b: u8) -> Color32 {
    Color32::from_rgb(r, g, b)
}

pub fn palette_colors(palette: PaletteId, dark: bool) -> ThemeColors {
    let (danger, success, warning) = if dark {
        (rgb(220, 82, 74), rgb(82, 184, 118), rgb(228, 172, 68))
    } else {
        (rgb(186, 44, 40), rgb(40, 134, 72), rgb(186, 122, 18))
    };

    match (palette, dark) {
        (PaletteId::Standard, true) => ThemeColors {
            dark,
            accent: rgb(198, 143, 63),
            accent_soft: rgb(226, 191, 130),
            bg: rgb(0x13, 0x12, 0x10),
            bg_elevated: rgb(0x1c, 0x1a, 0x17),
            bg_subtle: rgb(0x0e, 0x0d, 0x0c),
            border_subtle: rgb(0x2b, 0x28, 0x22),
            border_strong: rgb(0x42, 0x3d, 0x34),
            text: rgb(0xec, 0xe7, 0xdd),
            text_muted: rgb(0x9a, 0x92, 0x85),
            danger,
            success,
            warning,
        },
        (PaletteId::Standard, false) => ThemeColors {
            dark,
            accent: rgb(158, 106, 30),
            accent_soft: rgb(198, 143, 63),
            bg: rgb(0xf4, 0xf1, 0xea),
            bg_elevated: rgb(0xff, 0xff, 0xff),
            bg_subtle: rgb(0xea, 0xe5, 0xdb),
            border_subtle: rgb(0xd9, 0xd2, 0xc5),
            border_strong: rgb(0xbc, 0xb3, 0xa2),
            text: rgb(0x23, 0x20, 0x1b),
            text_muted: rgb(0x6b, 0x64, 0x59),
            danger,
            success,
            warning,
        },
        (PaletteId::Gruvbox, true) => ThemeColors {
            dark,
            accent: rgb(214, 93, 14),
            accent_soft: rgb(250, 189, 47),
            bg: rgb(0x28, 0x28, 0x28),
            bg_elevated: rgb(0x32, 0x30, 0x2f),
            bg_subtle: rgb(0x1d, 0x20, 0x21),
            border_subtle: rgb(0x3c, 0x38, 0x36),
            border_strong: rgb(0x50, 0x49, 0x45),
            text: rgb(0xeb, 0xdb, 0xb2),
            text_muted: rgb(0xa8, 0x99, 0x84),
            danger,
            success,
            warning,
        },
        (PaletteId::Gruvbox, false) => ThemeColors {
            dark,
            accent: rgb(175, 58, 3),
            accent_soft: rgb(181, 118, 20),
            bg: rgb(0xfb, 0xf1, 0xc7),
            bg_elevated: rgb(0xf9, 0xf5, 0xd7),
            bg_subtle: rgb(0xeb, 0xdb, 0xb2),
            border_subtle: rgb(0xd5, 0xc4, 0xa1),
            border_strong: rgb(0xbd, 0xae, 0x93),
            text: rgb(0x3c, 0x38, 0x36),
            text_muted: rgb(0x6f, 0x64, 0x59),
            danger,
            success,
            warning,
        },
        (PaletteId::Nord, true) => ThemeColors {
            dark,
            accent: rgb(136, 192, 208),
            accent_soft: rgb(143, 188, 187),
            bg: rgb(0x2e, 0x34, 0x40),
            bg_elevated: rgb(0x3b, 0x42, 0x52),
            bg_subtle: rgb(0x27, 0x2c, 0x36),
            border_subtle: rgb(0x43, 0x4c, 0x5e),
            border_strong: rgb(0x4c, 0x56, 0x6a),
            text: rgb(0xec, 0xef, 0xf4),
            text_muted: rgb(0xa9, 0xb1, 0xc0),
            danger,
            success,
            warning,
        },
        (PaletteId::Nord, false) => ThemeColors {
            dark,
            accent: rgb(94, 129, 172),
            accent_soft: rgb(129, 161, 193),
            bg: rgb(0xec, 0xef, 0xf4),
            bg_elevated: rgb(0xff, 0xff, 0xff),
            bg_subtle: rgb(0xe5, 0xe9, 0xf0),
            border_subtle: rgb(0xd8, 0xde, 0xe9),
            border_strong: rgb(0xb8, 0xc1, 0xd1),
            text: rgb(0x2e, 0x34, 0x40),
            text_muted: rgb(0x5b, 0x66, 0x7c),
            danger,
            success,
            warning,
        },
        (PaletteId::Dracula, true) => ThemeColors {
            dark,
            accent: rgb(189, 147, 249),
            accent_soft: rgb(255, 121, 198),
            bg: rgb(0x28, 0x2a, 0x36),
            bg_elevated: rgb(0x34, 0x37, 0x46),
            bg_subtle: rgb(0x21, 0x22, 0x2c),
            border_subtle: rgb(0x44, 0x47, 0x5a),
            border_strong: rgb(0x62, 0x72, 0xa4),
            text: rgb(0xf8, 0xf8, 0xf2),
            text_muted: rgb(0x9a, 0xa3, 0xc4),
            danger,
            success,
            warning,
        },
        (PaletteId::Dracula, false) => ThemeColors {
            dark,
            accent: rgb(100, 74, 201),
            accent_soft: rgb(168, 39, 130),
            bg: rgb(0xff, 0xfb, 0xeb),
            bg_elevated: rgb(0xff, 0xff, 0xff),
            bg_subtle: rgb(0xf5, 0xf0, 0xdd),
            border_subtle: rgb(0xdf, 0xd9, 0xc4),
            border_strong: rgb(0xc0, 0xba, 0xa6),
            text: rgb(0x1f, 0x1f, 0x1f),
            text_muted: rgb(0x63, 0x5d, 0x54),
            danger,
            success,
            warning,
        },
        (PaletteId::Solarized, true) => ThemeColors {
            dark,
            accent: rgb(181, 137, 0),
            accent_soft: rgb(42, 161, 152),
            bg: rgb(0x00, 0x2b, 0x36),
            bg_elevated: rgb(0x07, 0x36, 0x42),
            bg_subtle: rgb(0x00, 0x21, 0x2b),
            border_subtle: rgb(0x0f, 0x4c, 0x5c),
            border_strong: rgb(0x58, 0x6e, 0x75),
            text: rgb(0xee, 0xe8, 0xd5),
            text_muted: rgb(0x93, 0xa1, 0xa1),
            danger,
            success,
            warning,
        },
        (PaletteId::Solarized, false) => ThemeColors {
            dark,
            accent: rgb(38, 139, 210),
            accent_soft: rgb(42, 161, 152),
            bg: rgb(0xfd, 0xf6, 0xe3),
            bg_elevated: rgb(0xff, 0xff, 0xff),
            bg_subtle: rgb(0xee, 0xe8, 0xd5),
            border_subtle: rgb(0xde, 0xd8, 0xc4),
            border_strong: rgb(0x93, 0xa1, 0xa1),
            text: rgb(0x07, 0x36, 0x42),
            text_muted: rgb(0x5f, 0x74, 0x7b),
            danger,
            success,
            warning,
        },
        (PaletteId::Catppuccin, true) => ThemeColors {
            dark,
            accent: rgb(203, 166, 247),
            accent_soft: rgb(250, 179, 135),
            bg: rgb(0x1e, 0x1e, 0x2e),
            bg_elevated: rgb(0x31, 0x32, 0x44),
            bg_subtle: rgb(0x18, 0x18, 0x25),
            border_subtle: rgb(0x45, 0x47, 0x5a),
            border_strong: rgb(0x58, 0x5b, 0x70),
            text: rgb(0xcd, 0xd6, 0xf4),
            text_muted: rgb(0xa6, 0xad, 0xc8),
            danger,
            success,
            warning,
        },
        (PaletteId::Catppuccin, false) => ThemeColors {
            dark,
            accent: rgb(136, 57, 239),
            accent_soft: rgb(254, 100, 11),
            bg: rgb(0xef, 0xf1, 0xf5),
            bg_elevated: rgb(0xff, 0xff, 0xff),
            bg_subtle: rgb(0xe6, 0xe9, 0xef),
            border_subtle: rgb(0xcc, 0xd0, 0xda),
            border_strong: rgb(0xac, 0xb0, 0xbe),
            text: rgb(0x4c, 0x4f, 0x69),
            text_muted: rgb(0x69, 0x6c, 0x81),
            danger,
            success,
            warning,
        },
        (PaletteId::Everforest, true) => ThemeColors {
            dark,
            accent: rgb(167, 192, 128),
            accent_soft: rgb(230, 152, 117),
            bg: rgb(0x2d, 0x35, 0x3b),
            bg_elevated: rgb(0x34, 0x3f, 0x44),
            bg_subtle: rgb(0x27, 0x2e, 0x33),
            border_subtle: rgb(0x3d, 0x48, 0x4d),
            border_strong: rgb(0x4f, 0x58, 0x5e),
            text: rgb(0xd3, 0xc6, 0xaa),
            text_muted: rgb(0x9d, 0xa9, 0xa0),
            danger,
            success,
            warning,
        },
        (PaletteId::Everforest, false) => ThemeColors {
            dark,
            accent: rgb(125, 143, 1),
            accent_soft: rgb(245, 125, 38),
            bg: rgb(0xfd, 0xf6, 0xe3),
            bg_elevated: rgb(0xff, 0xff, 0xff),
            bg_subtle: rgb(0xf4, 0xf0, 0xd9),
            border_subtle: rgb(0xe0, 0xdc, 0xc7),
            border_strong: rgb(0xc3, 0xbf, 0xae),
            text: rgb(0x5c, 0x6a, 0x72),
            text_muted: rgb(0x66, 0x72, 0x65),
            danger,
            success,
            warning,
        },
        (PaletteId::TokyoNight, true) => ThemeColors {
            dark,
            accent: rgb(122, 162, 247),
            accent_soft: rgb(187, 154, 247),
            bg: rgb(0x1a, 0x1b, 0x26),
            bg_elevated: rgb(0x24, 0x28, 0x3b),
            bg_subtle: rgb(0x16, 0x16, 0x1e),
            border_subtle: rgb(0x2f, 0x33, 0x4d),
            border_strong: rgb(0x41, 0x48, 0x68),
            text: rgb(0xc0, 0xca, 0xf5),
            text_muted: rgb(0x8a, 0x93, 0xb5),
            danger,
            success,
            warning,
        },
        (PaletteId::TokyoNight, false) => ThemeColors {
            dark,
            accent: rgb(52, 84, 138),
            accent_soft: rgb(90, 74, 158),
            bg: rgb(0xe1, 0xe2, 0xe7),
            bg_elevated: rgb(0xff, 0xff, 0xff),
            bg_subtle: rgb(0xd5, 0xd6, 0xdb),
            border_subtle: rgb(0xc4, 0xc8, 0xda),
            border_strong: rgb(0xa1, 0xa6, 0xc5),
            text: rgb(0x34, 0x3b, 0x58),
            text_muted: rgb(0x53, 0x62, 0x97),
            danger,
            success,
            warning,
        },
    }
}

pub fn resolve_dark(theme_setting: &str, ctx: &egui::Context) -> bool {
    match theme_setting {
        "light" => false,
        "dark" => true,
        _ => ctx.theme() == egui::Theme::Dark,
    }
}

pub fn apply_theme(ctx: &egui::Context, palette: PaletteId, dark: bool, font_size: f32) -> ThemeColors {
    let c = palette_colors(palette, dark);
    let egui_theme = if dark {
        egui::Theme::Dark
    } else {
        egui::Theme::Light
    };
    ctx.set_theme(egui_theme);

    let mut visuals = if dark {
        Visuals::dark()
    } else {
        Visuals::light()
    };

    visuals.panel_fill = c.bg;
    visuals.window_fill = c.bg_elevated;
    visuals.extreme_bg_color = c.bg_subtle;
    visuals.faint_bg_color = c.bg_elevated;
    visuals.override_text_color = Some(c.text);
    visuals.selection.bg_fill = Color32::from_rgba_unmultiplied(c.accent.r(), c.accent.g(), c.accent.b(), 64);
    visuals.selection.stroke = Stroke::new(1.0, c.accent);
    visuals.window_stroke = Stroke::new(1.0, c.border_strong);
    visuals.window_corner_radius = CornerRadius::same(8);

    visuals.widgets.noninteractive.bg_fill = c.bg_elevated;
    visuals.widgets.noninteractive.weak_bg_fill = c.bg_subtle;
    visuals.widgets.noninteractive.bg_stroke = Stroke::new(1.0, c.border_subtle);
    visuals.widgets.noninteractive.fg_stroke = Stroke::new(1.0, c.text);

    visuals.widgets.inactive.bg_fill = c.bg_elevated;
    visuals.widgets.inactive.weak_bg_fill = c.bg_subtle;
    visuals.widgets.inactive.bg_stroke = Stroke::new(1.0, c.border_subtle);
    visuals.widgets.inactive.fg_stroke = Stroke::new(1.0, c.text);
    visuals.widgets.inactive.corner_radius = CornerRadius::same(5);

    visuals.widgets.hovered.bg_fill = c.bg_elevated;
    visuals.widgets.hovered.weak_bg_fill = c.bg_elevated;
    visuals.widgets.hovered.bg_stroke = Stroke::new(1.0, c.accent);
    visuals.widgets.hovered.fg_stroke = Stroke::new(1.0, c.text);
    visuals.widgets.hovered.corner_radius = CornerRadius::same(5);

    visuals.widgets.active.bg_fill = Color32::from_rgba_unmultiplied(c.accent.r(), c.accent.g(), c.accent.b(), 45);
    visuals.widgets.active.bg_stroke = Stroke::new(1.5, c.accent);
    visuals.widgets.active.fg_stroke = Stroke::new(1.0, c.text);
    visuals.widgets.active.corner_radius = CornerRadius::same(5);

    let mut style = (*ctx.style_of(egui_theme)).clone();
    style.visuals = visuals;
    style.spacing.item_spacing = egui::vec2(8.0, 6.0);
    style.spacing.button_padding = egui::vec2(10.0, 5.0);
    style.text_styles.insert(TextStyle::Body, FontId::proportional(font_size));
    style.text_styles.insert(TextStyle::Button, FontId::proportional(font_size));
    style.text_styles.insert(TextStyle::Small, FontId::proportional((font_size - 2.0).max(9.0)));
    style.text_styles.insert(TextStyle::Heading, FontId::proportional(font_size + 4.0));
    style.text_styles.insert(TextStyle::Monospace, FontId::monospace(font_size));
    ctx.set_style_of(egui_theme, style);

    c
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alle_paletten_rundreise_und_hell_dunkel_kontrast() {
        assert_eq!(PaletteId::from_str("unbekannt"), PaletteId::Standard);

        for pal in PaletteId::ALL {
            assert_eq!(PaletteId::from_str(pal.as_str()), pal);
            assert!(!pal.label().is_empty());

            for dark in [true, false] {
                let c = palette_colors(pal, dark);
                assert_eq!(c.dark, dark);
                assert_ne!(c.bg, c.text);
                assert_ne!(c.bg_elevated, c.text);
                assert_ne!(c.bg, c.accent);
            }
        }
    }
}
