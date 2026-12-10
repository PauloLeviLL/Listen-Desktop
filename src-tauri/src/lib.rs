use tauri::{Emitter, Manager};
use tauri_plugin_deep_link::DeepLinkExt;

fn extract_listen_urls(args: &[String]) -> Vec<String> {
  args
    .iter()
    .filter(|arg| arg.to_lowercase().starts_with("listen://"))
    .cloned()
    .collect()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
      if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
      }

      let urls = extract_listen_urls(&args);
      if !urls.is_empty() {
        let _ = app.emit("listen-deep-link", urls);
      }
    }))
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_deep_link::init())
    .setup(|app| {
      #[cfg(desktop)]
      {
        let _ = app.deep_link().register("listen");
        let handle = app.handle().clone();
        app.deep_link().on_open_url(move |event| {
          let urls: Vec<String> = event
            .urls()
            .iter()
            .map(|u| u.to_string())
            .filter(|u| u.to_lowercase().starts_with("listen://"))
            .collect();
          if !urls.is_empty() {
            let _ = handle.emit("listen-deep-link", urls);
          }
        });
      }

      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}