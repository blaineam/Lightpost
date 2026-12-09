// Lightpost Helper: a small desktop app that puts a Lightpost website on its owner's own
// domain, and builds and publishes one from a folder.
//
// What lives here is only what a web page cannot do for itself: show windows, read the
// chosen folder, and open links. The steps themselves (the Cloudflare and GitHub calls,
// DNS checks, building the site) are the same JavaScript the editor uses, running in the
// Helper's own window, so they are tested once and behave the same everywhere.
//
// Three windows, each its own web address, so nothing one runs can reach another:
//   main     the Helper's page. The only window allowed to call the commands below.
//   editor   the Lightpost editor, served from files inside this program.
//   preview  the website being built, served from memory. It can run the owner's own
//            scripts, so it has no access to anything.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod edge;

use include_dir::{include_dir, Dir};
use std::{
    collections::{HashMap, HashSet},
    path::{Component, Path, PathBuf},
    sync::Mutex,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri::{
    http::{header, Request, Response},
    ipc, AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};

/// The editor, copied in by `helper-app/prepare.mjs` before the build.
static EDITOR: Dir = include_dir!("$CARGO_MANIFEST_DIR/../web-editor");

/// The website last built, by path, for the preview window.
#[derive(Default)]
struct Preview(Mutex<HashMap<String, Vec<u8>>>);

/// The servers the owner has said the Helper may talk to, for as long as it is open.
#[derive(Default)]
struct EdgeHosts(Mutex<HashSet<String>>);

/// What a server answered: the status, the kind of content and the text.
#[derive(serde::Serialize)]
struct EdgeReply {
    status: u16,
    content_type: String,
    body: String,
}

/// An address on one of this program's own schemes. Windows serves custom schemes as http.
fn scheme_url(scheme: &str, path: &str) -> String {
    if cfg!(windows) {
        format!("http://{scheme}.localhost/{path}")
    } else {
        format!("{scheme}://localhost/{path}")
    }
}

fn mime(path: &str) -> &'static str {
    match path
        .rsplit('.')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "json" | "webmanifest" => "application/json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "txt" => "text/plain; charset=utf-8",
        "xml" => "application/xml",
        "pdf" => "application/pdf",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "mp3" => "audio/mpeg",
        _ => "application/octet-stream",
    }
}

fn reply(status: u16, content_type: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::CACHE_CONTROL, "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .body(body)
        .expect("a valid response")
}

/// A request path as a clean relative path: no `..`, and a folder means its index page.
fn clean(path: &str) -> Option<String> {
    let path = path.trim_start_matches('/');
    let decoded = path.replace("%20", " ");
    if Path::new(&decoded)
        .components()
        .any(|c| !matches!(c, Component::Normal(_)))
    {
        return None;
    }
    Some(if decoded.is_empty() || decoded.ends_with('/') {
        format!("{decoded}index.html")
    } else {
        decoded
    })
}

fn serve_preview(app: &AppHandle, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    // A debug build lets the other windows report to a script by loading an address here.
    #[cfg(debug_assertions)]
    if let Some(message) = request.uri().path().strip_prefix("/__debug/") {
        println!("{message}");
        return reply(200, "text/plain", b"ok".to_vec());
    }
    let Some(mut path) = clean(request.uri().path()) else {
        return reply(400, "text/plain", b"Bad request".to_vec());
    };
    let state = app.state::<Preview>();
    let files = state.0.lock().expect("preview lock");
    if !files.contains_key(&path) && files.contains_key(&format!("{path}/index.html")) {
        path = format!("{path}/index.html");
    }
    match files.get(&path) {
        Some(bytes) => reply(200, mime(&path), bytes.clone()),
        None => match files.get("404.html") {
            Some(bytes) => reply(404, "text/html; charset=utf-8", bytes.clone()),
            None => reply(404, "text/plain", b"Not found".to_vec()),
        },
    }
}

fn serve_editor(request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let Some(path) = clean(request.uri().path()) else {
        return reply(400, "text/plain", b"Bad request".to_vec());
    };
    match EDITOR.get_file(&path) {
        Some(file) => reply(200, mime(&path), file.contents().to_vec()),
        None => reply(404, "text/plain", b"Not found".to_vec()),
    }
}

/// The folder as an absolute path. A leading `~` is the home folder.
#[tauri::command]
fn folder_path(input: String) -> Result<String, String> {
    let input = input.trim();
    let home = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from);
    let path = if input == "~" || input.starts_with("~/") || input.starts_with("~\\") {
        home.ok_or("no home folder")?
            .join(input[1..].trim_start_matches(['/', '\\']))
    } else {
        PathBuf::from(input)
    };
    let path = if path.is_absolute() {
        path
    } else {
        std::env::current_dir()
            .map_err(|e| e.to_string())?
            .join(path)
    };
    Ok(path.to_string_lossy().into_owned())
}

/// A file inside the website's `content` folder, and nothing else on the computer.
fn content_file(dir: &str, rel: &str) -> Result<PathBuf, String> {
    let relative = Path::new(rel);
    if !rel.starts_with("content/")
        || relative
            .components()
            .any(|c| !matches!(c, Component::Normal(_)))
    {
        return Err("not allowed".into());
    }
    let path = Path::new(dir).join(relative);
    // A link inside the folder (a cloned template can hold one) must not lead outside content/.
    let base = std::fs::canonicalize(Path::new(dir).join("content")).map_err(|e| e.to_string())?;
    let real = std::fs::canonicalize(&path).map_err(|e| e.to_string())?;
    if !real.starts_with(&base) {
        return Err("not allowed".into());
    }
    Ok(real)
}

#[tauri::command]
fn read_text(dir: String, rel: String) -> Result<String, String> {
    std::fs::read_to_string(content_file(&dir, &rel)?).map_err(|e| e.to_string())
}

#[tauri::command]
fn read_bytes(dir: String, rel: String) -> Result<ipc::Response, String> {
    std::fs::read(content_file(&dir, &rel)?)
        .map(ipc::Response::new)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn preview_reset(state: State<Preview>) {
    state.0.lock().expect("preview lock").clear();
}

/// One file of the built website; its path is in the `x-path` header, its bytes are the body.
#[tauri::command]
fn preview_put(request: ipc::Request<'_>, state: State<Preview>) -> Result<(), String> {
    let ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected file bytes".into());
    };
    let path = request
        .headers()
        .get("x-path")
        .and_then(|v| v.to_str().ok())
        .ok_or("no path")?;
    let path = clean(path).ok_or("bad path")?;
    state
        .0
        .lock()
        .expect("preview lock")
        .insert(path, bytes.clone());
    Ok(())
}

/// Show a window on one of this program's own addresses, or refresh it if it is open.
fn show(app: &AppHandle, label: &str, title: &str, url: String) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(label) {
        window
            .eval("window.location.reload()")
            .map_err(|e| e.to_string())?;
        window.show().map_err(|e| e.to_string())?;
        return window.set_focus().map_err(|e| e.to_string());
    }
    WebviewWindowBuilder::new(
        app,
        label,
        WebviewUrl::External(url.parse().map_err(|_| "bad address")?),
    )
    .title(title)
    .inner_size(1280.0, 860.0)
    .min_inner_size(480.0, 400.0)
    .build()
    .map(|_| ())
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn open_preview(app: AppHandle) -> Result<(), String> {
    show(
        &app,
        "preview",
        "Website preview",
        scheme_url("lightpost-preview", ""),
    )
}

#[tauri::command]
fn open_editor(app: AppHandle) -> Result<(), String> {
    show(
        &app,
        "editor",
        "Lightpost editor",
        scheme_url("lightpost-editor", "studio/"),
    )
}

/// Asks the owner, in a window of the system's own, whether the Helper may talk to their server.
/// The words come from the page so they are in the owner's language. Nothing else can add a
/// server to the list, and it is gone when the Helper closes.
#[tauri::command]
async fn edge_allow(
    app: AppHandle,
    state: State<'_, EdgeHosts>,
    address: String,
    title: String,
    message: String,
    allow: String,
    refuse: String,
) -> Result<String, String> {
    let origin = edge::origin_of(&address).ok_or("address")?;
    if state.0.lock().expect("edge lock").contains(&origin) {
        return Ok(origin);
    }
    let (sent, answer) = std::sync::mpsc::channel();
    app.dialog()
        .message(message.replace("{0}", &origin))
        .title(title)
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(allow, refuse))
        .show(move |yes| {
            let _ = sent.send(yes);
        });
    if answer.recv().unwrap_or(false) {
        state.0.lock().expect("edge lock").insert(origin.clone());
        Ok(origin)
    } else {
        Err("declined".into())
    }
}

/// One request to a server the owner allowed: only GET or POST, only a plain path, never
/// following a redirect to somewhere else, with a time limit and a size limit.
#[tauri::command]
async fn edge_request(
    state: State<'_, EdgeHosts>,
    origin: String,
    method: String,
    path: String,
    authorization: Option<String>,
    body: Option<String>,
) -> Result<EdgeReply, String> {
    let origin = edge::origin_of(&origin).ok_or("address")?;
    if !state.0.lock().expect("edge lock").contains(&origin) {
        return Err("not allowed".into());
    }
    if !edge::safe_method(&method) || !edge::safe_path(&path) {
        return Err("bad request".into());
    }
    if body.as_ref().is_some_and(|b| b.len() > 40_000) {
        return Err("too large".into());
    }
    let client = tauri_plugin_http::reqwest::Client::builder()
        .redirect(tauri_plugin_http::reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(20))
        .user_agent("Lightpost-Helper")
        .build()
        .map_err(|e| e.to_string())?;
    let url = format!("{origin}{path}");
    let mut request = if method == "GET" { client.get(url) } else { client.post(url) };
    if let Some(value) = authorization {
        if !value.starts_with("Bearer ") || !value.bytes().all(|b| (0x21..0x7f).contains(&b) || b == b' ') {
            return Err("bad request".into());
        }
        request = request.header("authorization", value);
    }
    if let Some(text) = body {
        request = request.header("content-type", "application/json").body(text);
    }
    let response = request.send().await.map_err(|_| "unreachable")?;
    let status = response.status().as_u16();
    let content_type = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let bytes = response.bytes().await.map_err(|_| "unreachable")?;
    if bytes.len() > 4_000_000 {
        return Err("too large".into());
    }
    Ok(EdgeReply {
        status,
        content_type,
        body: String::from_utf8_lossy(&bytes).into_owned(),
    })
}

/// For testing a debug build from a script: prints a line from the page. Does nothing in a release.
#[tauri::command]
fn debug_log(message: String) {
    #[cfg(debug_assertions)]
    println!("{message}");
    #[cfg(not(debug_assertions))]
    let _ = message;
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Preview::default())
        .manage(EdgeHosts::default())
        .register_uri_scheme_protocol("lightpost-preview", |ctx, request| {
            serve_preview(ctx.app_handle(), &request)
        })
        .register_uri_scheme_protocol("lightpost-editor", |_ctx, request| serve_editor(&request))
        .invoke_handler(tauri::generate_handler![
            folder_path,
            read_text,
            read_bytes,
            preview_reset,
            preview_put,
            open_preview,
            open_editor,
            edge_allow,
            edge_request,
            debug_log
        ])
        .on_window_event(|window, event| {
            // Closing the Helper's own window ends the program, and its other windows with it.
            if let WindowEvent::CloseRequested { .. } = event {
                if window.label() == "main" {
                    window.app_handle().exit(0);
                }
            }
        })
        .setup(|app| {
            // A debug build can be driven by a script: it runs this file in the page once it is open.
            #[cfg(debug_assertions)]
            if let Ok(path) = std::env::var("LIGHTPOST_HELPER_SCRIPT") {
                let script = std::fs::read_to_string(path)?;
                let window = app.get_webview_window("main").expect("main window");
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(3));
                    let _ = window.eval(&script);
                });
            }
            #[cfg(debug_assertions)]
            if let Ok(path) = std::env::var("LIGHTPOST_HELPER_EDITOR_SCRIPT") {
                let script = std::fs::read_to_string(path)?;
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(12));
                    let label = std::env::var("LIGHTPOST_HELPER_WINDOW")
                        .unwrap_or_else(|_| "editor".into());
                    if let Some(window) = handle.get_webview_window(&label) {
                        let _ = window.eval(&script);
                    }
                });
            }
            let _ = app;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the Helper could not start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_request_path_stays_inside_the_site() {
        assert_eq!(clean("/").as_deref(), Some("index.html"));
        assert_eq!(clean("/about/").as_deref(), Some("about/index.html"));
        assert_eq!(clean("/media/my%20photo.jpg").as_deref(), Some("media/my photo.jpg"));
        assert_eq!(clean("/../secret"), None);
        assert_eq!(clean("/a/../../b"), None);
    }

    #[test]
    fn the_helper_reads_only_the_content_folder_of_the_chosen_folder() {
        assert_eq!(content_file("/site", "content/site.json").unwrap(), Path::new("/site/content/site.json"));
        for bad in ["site.json", "content/../secret", "/etc/passwd", "content/../../x", "other/content/x"] {
            assert!(content_file("/site", bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn files_are_served_with_their_own_type() {
        assert_eq!(mime("index.html"), "text/html; charset=utf-8");
        assert_eq!(mime("a/b/style.CSS"), "text/css; charset=utf-8");
        assert_eq!(mime("photo.webp"), "image/webp");
        assert_eq!(mime("noextension"), "application/octet-stream");
    }

    #[test]
    fn the_programs_own_addresses_differ_by_system() {
        let url = scheme_url("lightpost-preview", "a/b");
        if cfg!(windows) {
            assert_eq!(url, "http://lightpost-preview.localhost/a/b");
        } else {
            assert_eq!(url, "lightpost-preview://localhost/a/b");
        }
    }
}
