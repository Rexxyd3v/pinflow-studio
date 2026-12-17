//! Dedicated, unprivileged WebView2 surface. The editor is the only IPC caller.
//! The custom protocol delivers HTTP requests to a single simulated board.
use std::collections::HashMap;
use std::sync::{atomic::{AtomicU64, Ordering}, Mutex};
use tauri::{
    http::{Request, Response}, webview::{NewWindowResponse, WebviewBuilder},
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Rect, UriSchemeContext,
    UriSchemeResponder, Url, WebviewUrl, Wry,
};

const PREFIX: &str = "wifi-preview-";
const CSP: &str = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; worker-src 'none'; object-src 'none'";
static NEXT: AtomicU64 = AtomicU64::new(1);
#[derive(Default)]
pub struct Requests(Mutex<HashMap<u64, (String, UriSchemeResponder)>>);

fn respond(responder: UriSchemeResponder, status: u16, content_type: &str, data: String) {
    let reply = Response::builder()
        .status(status)
        .header("Content-Type", content_type)
        .header("Content-Security-Policy", CSP)
        .header("Referrer-Policy", "no-referrer")
        .header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), usb=(), serial=(), bluetooth=()")
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .body(data.into_bytes())
        .unwrap_or_else(|_| Response::builder().status(502).body(Vec::new()).unwrap());
    responder.respond(reply);
}

pub fn route(ctx: UriSchemeContext<'_, Wry>, req: Request<Vec<u8>>, reply: UriSchemeResponder) {
    let label = ctx.webview_label();
    let path = req.uri().path_and_query().map_or("/", |p| p.as_str());
    let method = req.method().as_str();
    if !label.starts_with(PREFIX) || !matches!(method, "GET" | "POST")
        || path.len() + req.body().len() > 4096 {
        return respond(reply, 403, "text/plain", "Unsupported simulation request".into());
    }
    let app = ctx.app_handle();
    let requests = app.state::<Requests>();
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    {
        let mut queue = requests.0.lock().unwrap();
        if queue.len() >= 32 {
            drop(queue);
            return respond(reply, 429, "text/plain", "Simulation busy".into());
        }
        queue.insert(id, (label.to_owned(), reply));
    }
    let body = String::from_utf8_lossy(req.body());
    if app.emit_to("main", "wifi-request", (label, id, method, path, body)).is_err() {
        let entry = requests.0.lock().unwrap().remove(&id);
        if let Some((_, reply)) = entry {
            respond(reply, 503, "text/plain", "Preview unavailable".into());
        }
    }
}

#[tauri::command]
pub fn wifi_reply(state: tauri::State<Requests>, id: u64, status: u16, mime: String, body: String) {
    let entry = state.0.lock().unwrap().remove(&id);
    if let Some((_, reply)) = entry {
        respond(reply, status, &mime, body);
    }
}

fn local(url: &Url) -> bool {
    matches!((url.scheme(), url.host_str()), ("http", Some("pfwifi.localhost")) | ("pfwifi", Some("localhost")))
        && url.port().is_none() && url.username().is_empty() && url.password().is_none()
}

#[tauri::command]
pub async fn wifi_view(app: AppHandle, label: String, action: String, bounds: Option<[u32; 4]>, path: Option<String>) -> Result<(), String> {
    if !label.starts_with(PREFIX) { return Err("Invalid Wi-Fi view".into()); }
    let [x,y,w,h] = bounds.unwrap_or_default();
    let pos = PhysicalPosition::new(x as i32, y as i32);
    let size = PhysicalSize::new(w.max(1), h.max(1));
    if action == "open" {
        let path = path.unwrap_or_else(|| "/".into());
        if !path.starts_with('/') { return Err("Invalid preview URL".into()); }
        let url = Url::parse(&format!("http://pfwifi.localhost{path}")).map_err(|e| e.to_string())?;
        if !local(&url) { return Err("Invalid Wi-Fi destination".into()); }
        let window = app.get_window("main").ok_or("Editor closed")?;
        let builder = WebviewBuilder::new(&label, WebviewUrl::External(url))
            .incognito(true)
            .disable_drag_drop_handler()
            .on_navigation(local)
            .on_page_load(|view, page| {
                let url = page.url();
                if local(url) {
                    let path = url.as_str().strip_prefix("http://pfwifi.localhost").unwrap_or(url.path());
                    let _ = view.app_handle().emit_to("main", "wifi-location", (view.label(), path));
                }
            })
            .on_download(|_, _| false)
            .on_new_window(|_, _| NewWindowResponse::Deny);
        window.add_child(builder, pos, size).map_err(|e| e.to_string())?;
        return Ok(());
    }
    if action == "close" {
        let state = app.state::<Requests>();
        let entries = {
            let mut queue = state.0.lock().unwrap();
            let ids: Vec<_> = queue.iter().filter(|(_, (l,_))| *l == label).map(|(id,_)| *id).collect();
            ids.into_iter().filter_map(|i| queue.remove(&i)).collect::<Vec<_>>()
        };
        for (_, reply) in entries { respond(reply, 410, "text/plain", "Closed".into()); }
    }
    let Some(view) = app.get_webview(&label) else { return Ok(()) };
    match action.as_str() {
        "bounds" => view.set_bounds(Rect {position: pos.into(),size: size.into()}),
        "show" => view.show(),
        "hide" => view.hide(),
        "reload" => view.reload(),
        "back" => view.eval("history.back()"),
        "forward" => view.eval("history.forward()"),
        "navigate" => {
            let p = path.ok_or("Missing path")?;
            if !p.starts_with('/') { return Err("Invalid preview URL".into()); }
            let url = Url::parse(&format!("http://pfwifi.localhost{p}")).map_err(|e|e.to_string())?;
            if !local(&url) { return Err("Invalid Wi-Fi destination".into()); }
            view.navigate(url)
        }
        "close" => view.close(),
        _ => return Err("Unknown Wi-Fi action".into()),
    }.map_err(|e|e.to_string())
}
