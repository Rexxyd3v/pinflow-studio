#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod browser;
mod wifi;
mod emulator;
#[cfg(windows)]
mod qemu_bridge;
mod esp_cache;
mod compiler;
mod esp_sdk;
mod sdk_bundle;
mod native_cache;
mod radio_net;
mod hardware;
mod projects;
mod releases;
mod toolchain;
mod sketch_files;

use hardware::Hardware;
use projects::Projects;
use tauri::{Manager, WindowEvent};

fn handler() -> impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
            emulator::esp_boot,
            emulator::esp_exchange,
            emulator::esp_stop,
            radio_net::radio_http,
            radio_net::radio_socket,
            wifi::wifi_view,
            wifi::wifi_reply,
            browser::browser_action,
            browser::usb_exchange,
            projects::open_project,
            projects::save_project,
            releases::check_release,
            releases::download_release,
            releases::release_started,
            releases::install_release,
            releases::view_release,
            hardware::list_ports,
            hardware::serial_connect,
            hardware::serial_disconnect,
            hardware::serial_read,
            hardware::serial_write,
            toolchain::toolchain_status,
            toolchain::search_libraries,
            toolchain::library_headers,
            toolchain::update_library_index,
            toolchain::install_library,
            toolchain::compile_sketch,
            toolchain::cancel_compile,
            toolchain::prepare_esp_sdk,
            toolchain::upload_sketch,
        ]
}

fn main() {
    let args=std::env::args().collect::<Vec<_>>();
    #[cfg(windows)]
    if args.get(1).is_some_and(|a|a=="--pinflow-qemu") {
        if let Err(e)=qemu_bridge::run(){eprintln!("QEMU: {e}");std::process::exit(1)}
        return;
    }
    if args.get(1).is_some_and(|a|a=="--export-esp-sdk") {
        if args.len()!=5 {std::process::exit(2);}
        let result=sdk_bundle::export(std::path::Path::new(&args[2]),std::path::Path::new(&args[3]),&args[4]);
        if let Err(error)=result {eprintln!("{error}");std::process::exit(1);}
        return;
    }
    let dispatch = handler();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("pfwifi", wifi::route)
        .manage(wifi::Requests::default())
        .manage(Hardware::default())
        .manage(emulator::Emulator::default())
        .manage(Projects::default())
        .manage(radio_net::Sockets::default())
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.state::<Hardware>().operation.try_lock().is_err() {
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(move |invoke| {
            if invoke.message.webview().label() != "main" {
                invoke.resolver.reject("This view cannot use desktop commands");
                return true;
            }
            dispatch(invoke)
        })
        .run(tauri::generate_context!())
        .expect("failed to run PinFlow Studio");
}
