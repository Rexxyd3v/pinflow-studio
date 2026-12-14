#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod hardware;
mod projects;
mod toolchain;

use hardware::Hardware;
use projects::Projects;
use tauri::{Manager, WindowEvent};

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Hardware::default())
        .manage(Projects::default())
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.state::<Hardware>().operation.try_lock().is_err() {
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            projects::open_project,
            projects::save_project,
            hardware::list_ports,
            hardware::serial_connect,
            hardware::serial_disconnect,
            hardware::serial_read,
            hardware::serial_write,
            toolchain::toolchain_status,
            toolchain::search_libraries,
            toolchain::update_library_index,
            toolchain::install_library,
            toolchain::compile_sketch,
            toolchain::upload_sketch,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run PinFlow Studio");
}
