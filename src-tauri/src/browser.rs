use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Rect, Url, WebviewUrl};
use tauri::webview::{NewWindowResponse, WebviewBuilder};

const LABEL: &str = "browser";

fn allowed(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").trim_end_matches('.');
    matches!(url.scheme(), "http" | "https")
        && url.username().is_empty() && url.password().is_none()
        && !host.is_empty() && host != "tauri.localhost" && host != "ipc.localhost"
        && !host.ends_with(".localhost")
}

// Only the trusted editor can initiate exchanges. The remote page has no IPC grants.
#[tauri::command]
pub async fn usb_exchange(app: AppHandle, packet: serde_json::Value) -> Result<(), String> {
    let view = app.get_webview(LABEL).ok_or("Browser closed")?;
    let url = view.url().map_err(|e| e.to_string())?;
    if !allowed(&url) { return Err("Invalid browser origin".into()); }
    let origin = url.origin().ascii_serialization();
    if packet["origin"].as_str() != Some(origin.as_str()) { return Err("Page changed".into()); }
    let script = format!(
        "location.origin === {} && window.__pinflowUsb?.({})",
        serde_json::json!(origin), packet
    );
    view.eval_with_callback(script, move |result| {
        if result.len() <= 24000 {
            let _ = app.emit_to("main", "usb-result", (&origin, &result));
        }
    }).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn browser_action(app: AppHandle, action: String, address: Option<String>, bounds: Option<[u32; 4]>, zoom: Option<f64>) -> Result<(), String> {
    let [x, y, w, h] = bounds.unwrap_or_default();
    let position = PhysicalPosition::new(x as i32, y as i32);
    let size = PhysicalSize::new(w.max(1), h.max(1));
    let current = app.get_webview(LABEL);
    if action == "go" {
        let url = Url::parse(&address.unwrap_or_default()).map_err(|e| e.to_string())?;
        if !allowed(&url) { return Err("Use an HTTP or HTTPS address".into()); }
        if let Some(view) = current {
            return view.navigate(url).map_err(|e| e.to_string());
        }
        let window = app.get_window("main").ok_or("Missing editor window")?;
        let browser_app = app.clone();
        let builder = WebviewBuilder::new(LABEL, WebviewUrl::External(url))
            .initialization_script(include_str!("web-serial.js"))
            .incognito(true)
            .disable_drag_drop_handler()
            .on_navigation(allowed)
            .on_download(|_, _| false)
            .on_new_window(move |target, _| {
                // Keep search results that request a new tab in this isolated view.
                if allowed(&target) {
                    if let Some(browser) = browser_app.get_webview(LABEL) {
                        let _ = browser.navigate(target);
                    }
                }
                NewWindowResponse::Deny
            })
            .on_page_load(|view, page| {
                if allowed(page.url()) {
                    let _ = view.app_handle().emit_to("main", "browser-location", page.url().as_str());
                }
            });
        let view = window.add_child(builder, position, size).map_err(|e| e.to_string())?;
        apply_scale(&view, zoom)?;
        return Ok(());
    }
    let Some(view) = current else { return Ok(()) };
    match action.as_str() {
        "bounds" => {
            view.set_bounds(Rect {position: position.into(), size: size.into()}).map_err(|e| e.to_string())?;
            return apply_scale(&view, zoom);
        }
        "hide" => view.hide(),
        "show" => view.show(),
        "back" => view.eval("history.back()"),
        "forward" => view.eval("history.forward()"),
        "reload" => view.reload(),
        "close" => view.close(),
        _ => return Err("Unknown browser action".into()),
    }.map_err(|e| e.to_string())
}

pub(crate) fn apply_scale(view: &tauri::Webview, zoom: Option<f64>) -> Result<(), String> {
    if let Some(scale) = zoom {
        view.set_zoom(scale.clamp(0.25, 1.0)).map_err(|e| e.to_string())?;
    }
    Ok(())
}
