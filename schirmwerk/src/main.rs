//! Einstiegspunkt der Schirmwerk-Desktop-App (eframe/egui).

mod app;
mod chat_panel;
mod dialogs;
mod image_cache;
mod pinnwand;
mod player_window;
mod tabs;
mod theme;

use std::path::PathBuf;

use schirmwerk_core::settings::default_user_data_dir;

use app::{AppTab, SchirmwerkApp};

fn parse_args() -> (Option<PathBuf>, Option<PathBuf>, Option<AppTab>) {
    let mut screenshot_path = None;
    let mut data_dir = None;
    let mut initial_tab = None;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--screenshot" => {
                if let Some(p) = args.next() {
                    screenshot_path = Some(PathBuf::from(p));
                }
            }
            "--data-dir" => {
                if let Some(p) = args.next() {
                    data_dir = Some(PathBuf::from(p));
                }
            }
            "--tab" => {
                if let Some(t) = args.next() {
                    initial_tab = AppTab::from_cli_name(&t);
                }
            }
            _ => {}
        }
    }
    (screenshot_path, data_dir, initial_tab)
}

fn main() -> eframe::Result<()> {
    let (screenshot_path, data_dir_arg, initial_tab) = parse_args();
    let user_data_dir = data_dir_arg.unwrap_or_else(default_user_data_dir);

    let options = eframe::NativeOptions {
        viewport: eframe::egui::ViewportBuilder::default()
            .with_title("Schirmwerk — HTBAH Spielleitungs-Assistent")
            .with_inner_size([1360.0, 860.0])
            .with_min_inner_size([900.0, 600.0]),
        ..Default::default()
    };

    eframe::run_native(
        "Schirmwerk",
        options,
        Box::new(move |_cc| {
            Ok(Box::new(SchirmwerkApp::new(
                user_data_dir,
                screenshot_path,
                initial_tab,
            )))
        }),
    )
}
