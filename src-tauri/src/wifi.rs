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
    respond_bytes(responder, status, content_type, data.into_bytes(), None, None);
}

fn preview_header(name: &str) -> bool {
    matches!(name, "etag" | "last-modified" | "content-language" | "retry-after" | "allow" | "content-range" | "accept-ranges")
        || (name.starts_with("x-") && (3..=66).contains(&name.len())
            && name.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
            && !matches!(name, "x-content-type-options" | "x-frame-options" | "x-xss-protection"))
}

#[test]
fn preview_headers_do_not_override_browser_policy() {
    for name in ["x-frame-id","etag","content-language"] { assert!(preview_header(name)); }
    for name in ["X-Frame-Options","x-frame-options","x-content-type-options","set-cookie","location","x-t\r\n","cache-control","content-length"] {
        assert!(!preview_header(name));
    }
}

fn respond_bytes(responder: UriSchemeResponder, status: u16, content_type: &str, data: Vec<u8>, disposition: Option<String>, headers: Option<HashMap<String,String>>) {
    let mut reply = Response::builder()
        .status(status)
        .header("Content-Type", content_type)
        .header("Content-Security-Policy", CSP)
        .header("Referrer-Policy", "no-referrer")
        .header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), usb=(), serial=(), bluetooth=()")
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff");
    if let Some(value) = disposition {
        reply = reply.header("Content-Disposition", value);
    }
    for (name, value) in headers.unwrap_or_default() {
        if preview_header(&name) && value.len()<=1024 && value.bytes().all(|b| (32..=126).contains(&b)) {
            reply=reply.header(name,value);
        }
    }
    let reply = reply.body(data)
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
pub fn wifi_reply(app: AppHandle, state: tauri::State<Requests>, id: u64, status: u16, mime: String,
                  body: String, disposition: Option<String>, headers: Option<HashMap<String,String>>, stream: Option<[String; 2]>) {
    let entry = state.0.lock().unwrap().remove(&id);
    if let Some((label, reply)) = entry {
        // Binary responses are carried across the editor IPC as data URLs.
        let binary_prefix = format!("data:{mime};base64,");
        if let Some(encoded) = body.strip_prefix(binary_prefix.as_str()) {
            let mut data = Vec::with_capacity(encoded.len() * 3 / 4);
            let (mut bits, mut count) = (0u32, 0u32);
            for byte in encoded.bytes() {
                if byte == b'=' { break; }
                let value = match byte {
                    b'A'..=b'Z' => byte-b'A',
                    b'a'..=b'z' => byte-b'a'+26,
                    b'0'..=b'9' => byte-b'0'+52,
                    b'+' => 62, b'/' => 63,
                    _ => { respond(reply, 502, "text/plain", "Invalid binary response".into()); return; }
                };
                bits = (bits << 6) | u32::from(value);
                count += 6;
                if count >= 8 { count -= 8; data.push((bits >> count) as u8); }
            }
            respond_bytes(reply, status, &mime, data, disposition,headers);
            if let (Some(paths), true) = (stream, mime == "image/jpeg" && status == 200) {
                if let Some(view) = app.get_webview(&label) {
                    let args = serde_json::json!(paths);
                    let _ = view.eval(format!("({})(...{})", include_str!("wifi_stream.js"), args));
                }
            }
            return;
        }
        respond_bytes(reply, status, &mime, body.into_bytes(), disposition,headers);
    }
}

fn local(url: &Url) -> bool {
    matches!((url.scheme(), url.host_str()), ("http", Some("pfwifi.localhost")) | ("pfwifi", Some("localhost")))
        && url.port().is_none() && url.username().is_empty() && url.password().is_none()
}

#[tauri::command]
pub async fn wifi_view(app: AppHandle, label: String, action: String, bounds: Option<[u32; 4]>, path: Option<String>, zoom: Option<f64>) -> Result<(), String> {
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
        let view = window.add_child(builder, pos, size).map_err(|e| e.to_string())?;
        return crate::browser::apply_scale(&view, zoom);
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
        "bounds" => {
            view.set_bounds(Rect {position: pos.into(),size: size.into()}).map_err(|e| e.to_string())?;
            return crate::browser::apply_scale(&view, zoom);
        }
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
