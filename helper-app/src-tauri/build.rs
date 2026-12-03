// Only these commands exist, and only the Helper's own window may call them (see
// capabilities/default.json). The editor and the preview of a website are windows of
// their own with no access to them.
fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "folder_path",
            "read_text",
            "read_bytes",
            "preview_reset",
            "preview_put",
            "open_preview",
            "open_editor",
            "edge_allow",
            "edge_request",
            "debug_log",
        ]),
    ))
    .expect("failed to run the Tauri build step");
}
