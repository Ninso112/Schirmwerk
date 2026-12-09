//! Textur-Cache für eingebettete Bilder (`bild:<id>` / Dateipfade) und
//! den Nebel-des-Krieges-Canvas (Rasterung nur bei Änderung).

use std::collections::HashMap;
use std::path::Path;

use eframe::egui;
use schirmwerk_core::bilder::{bild_id, ist_dateipfad};
use schirmwerk_core::db::KampagneDb;
use schirmwerk_core::fog::{ist_aufgedeckt, lese_nebel};
use schirmwerk_core::portraits::{data_url_zu_bytes, png_zu_data_url};

const FOG_SIZE: usize = 512;

#[derive(Default)]
pub struct ImageCache {
    textures: HashMap<String, (egui::TextureHandle, [usize; 2])>,
    fog_tex: Option<egui::TextureHandle>,
    fog_key: String,
}

impl ImageCache {
    pub fn get_image(
        &mut self,
        ctx: &egui::Context,
        db: &KampagneDb,
        image_ref: &str,
    ) -> Option<(egui::TextureHandle, [usize; 2])> {
        let trimmed = image_ref.trim();
        if trimmed.is_empty() {
            return None;
        }
        if let Some(hit) = self.textures.get(trimmed) {
            return Some(hit.clone());
        }

        let img = if let Some(id) = bild_id(trimmed) {
            let data_url = db.hole_bild(id).ok().flatten()?;
            let bytes = data_url_zu_bytes(&data_url)?;
            image::load_from_memory(&bytes).ok()?
        } else if ist_dateipfad(trimmed) {
            image::open(Path::new(trimmed)).ok()?
        } else {
            return None;
        };

        let rgba = img.to_rgba8();
        let size = [rgba.width() as usize, rgba.height() as usize];
        let color_img = egui::ColorImage::from_rgba_unmultiplied(size, rgba.as_raw());
        let tex = ctx.load_texture(
            format!("img:{trimmed}"),
            color_img,
            egui::TextureOptions::LINEAR,
        );
        self.textures.insert(trimmed.to_string(), (tex.clone(), size));
        Some((tex, size))
    }

    /// Rastert die Nebel-Maske nur dann neu, wenn sich Nebel-JSON, Aspect oder
    /// Alpha (SL halbtransparent vs. Spieler deckend) geändert hat.
    pub fn get_fog_texture(
        &mut self,
        ctx: &egui::Context,
        fog_raw: &str,
        aspect: f64,
        alpha: u8,
    ) -> Option<egui::TextureHandle> {
        let state = lese_nebel(Some(fog_raw));
        if !state.enabled {
            return None;
        }
        let key = format!("{alpha}:{aspect:.4}:{fog_raw}");
        if key == self.fog_key {
            if let Some(ref tex) = self.fog_tex {
                return Some(tex.clone());
            }
        }

        let w = FOG_SIZE;
        let h = ((FOG_SIZE as f64 * aspect.max(0.25)).round() as usize).clamp(128, FOG_SIZE * 2);
        let mut pixels = vec![0u8; w * h * 4];
        for py in 0..h {
            let ny = (py as f64 + 0.5) / h as f64;
            for px in 0..w {
                let nx = (px as f64 + 0.5) / w as f64;
                let off = (py * w + px) * 4;
                if !ist_aufgedeckt(&state.ops, nx, ny, aspect) {
                    pixels[off] = 12;
                    pixels[off + 1] = 11;
                    pixels[off + 2] = 10;
                    pixels[off + 3] = alpha;
                }
            }
        }
        let color_img = egui::ColorImage::from_rgba_unmultiplied([w, h], &pixels);
        let tex = ctx.load_texture("fog_mask", color_img, egui::TextureOptions::LINEAR);
        self.fog_key = key;
        self.fog_tex = Some(tex.clone());
        Some(tex)
    }
}

pub fn import_image_as_data_url(path: &Path, max_edge: u32) -> Result<String, String> {
    let img = image::open(path).map_err(|e| format!("Bild konnte nicht geladen werden: {e}"))?;
    let w = img.width();
    let h = img.height();
    let resized = if w.max(h) > max_edge {
        img.resize(max_edge, max_edge, image::imageops::FilterType::Lanczos3)
    } else {
        img
    };
    let mut buf = std::io::Cursor::new(Vec::new());
    resized
        .write_to(&mut buf, image::ImageFormat::Png)
        .map_err(|e| format!("PNG-Kodierung fehlgeschlagen: {e}"))?;
    Ok(png_zu_data_url(&buf.into_inner()))
}
