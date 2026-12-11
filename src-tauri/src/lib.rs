use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_deep_link::DeepLinkExt;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DownloadTrackInput {
  provider: String,
  external_id: String,
  title: String,
  artist: String,
  album: Option<String>,
  duration_seconds: Option<u32>,
  artwork_url: Option<String>,
  stream_url: String,
  file_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DownloadedTrackRecord {
  key: String,
  provider: String,
  external_id: String,
  title: String,
  artist: String,
  album: String,
  duration_seconds: u32,
  artwork_url: Option<String>,
  file_name: String,
  local_path: String,
  size_bytes: u64,
  downloaded_at: u64,
}

fn extract_listen_urls(args: &[String]) -> Vec<String> {
  args
    .iter()
    .filter(|arg| arg.to_lowercase().starts_with("listen://"))
    .cloned()
    .collect()
}

fn now_epoch_seconds() -> u64 {
  SystemTime::now()
    .duration_since(UNIX_EPOCH)
    .map(|d| d.as_secs())
    .unwrap_or(0)
}

fn downloads_dir(app: &AppHandle) -> Result<PathBuf, String> {
  let base = app
    .path()
    .app_data_dir()
    .map_err(|e| format!("Falha ao obter diretório de dados do app: {e}"))?;
  let dir = base.join("downloads");
  fs::create_dir_all(&dir)
    .map_err(|e| format!("Falha ao criar pasta de downloads: {e}"))?;
  Ok(dir)
}

fn manifest_path(dir: &Path) -> PathBuf {
  dir.join("manifest.json")
}

fn read_manifest_records(dir: &Path) -> Vec<DownloadedTrackRecord> {
  let path = manifest_path(dir);
  let Ok(content) = fs::read_to_string(&path) else {
    return Vec::new();
  };
  serde_json::from_str::<Vec<DownloadedTrackRecord>>(&content).unwrap_or_default()
}

fn write_manifest_records(dir: &Path, records: &[DownloadedTrackRecord]) -> Result<(), String> {
  let path = manifest_path(dir);
  let json = serde_json::to_string_pretty(records)
    .map_err(|e| format!("Falha ao serializar manifest.json: {e}"))?;
  fs::write(path, json).map_err(|e| format!("Falha ao salvar manifest.json: {e}"))
}

fn sanitize_stem(raw: &str) -> String {
  let cleaned: String = raw
    .chars()
    .map(|c| match c {
      '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => ' ',
      _ if c.is_control() => ' ',
      _ => c,
    })
    .collect();

  let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
  if collapsed.is_empty() {
    "faixa-listen".to_string()
  } else {
    collapsed.chars().take(120).collect()
  }
}

fn detect_extension(content_type: Option<&str>, fallback_name: &str) -> String {
  if let Some(ct) = content_type {
    let lower = ct.to_lowercase();
    if lower.contains("audio/mp4") || lower.contains("video/mp4") {
      return "m4a".to_string();
    }
    if lower.contains("audio/webm") || lower.contains("video/webm") {
      return "webm".to_string();
    }
    if lower.contains("audio/ogg") {
      return "ogg".to_string();
    }
    if lower.contains("audio/mpeg") || lower.contains("audio/mp3") {
      return "mp3".to_string();
    }
  }

  Path::new(fallback_name)
    .extension()
    .and_then(|ext| ext.to_str())
    .map(|ext| ext.trim_start_matches('.').to_lowercase())
    .filter(|ext| matches!(ext.as_str(), "mp3" | "m4a" | "webm" | "ogg" | "wav" | "aac"))
    .unwrap_or_else(|| "m4a".to_string())
}

#[tauri::command]
async fn download_track_audio(
  app: AppHandle,
  track: DownloadTrackInput,
) -> Result<DownloadedTrackRecord, String> {
  let stream_url = track.stream_url.trim();
  log::info!(
    "[download_track_audio] iniciando: provider={}, externalId={}, title='{}', url='{}'",
    track.provider,
    track.external_id,
    track.title,
    stream_url
  );

  if stream_url.is_empty() {
    let msg = "URL de stream vazia para download.".to_string();
    log::warn!("[download_track_audio] {msg}");
    return Err(msg);
  }

  let client = reqwest::Client::builder()
    .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
    .timeout(Duration::from_secs(180))
    .build()
    .map_err(|e| {
      let msg = format!("Falha ao iniciar cliente HTTP: {e}");
      log::warn!("[download_track_audio] {msg}");
      msg
    })?;

  let mut response = client.get(stream_url).send().await.map_err(|e| {
    let msg = format!("Falha ao conectar no fluxo de áudio: {e}");
    log::warn!("[download_track_audio] {msg}");
    msg
  })?;

  let status = response.status();
  let content_type = response
    .headers()
    .get(reqwest::header::CONTENT_TYPE)
    .and_then(|v| v.to_str().ok())
    .map(str::to_string);

  log::info!(
    "[download_track_audio] status={}, content-type={:?}",
    status,
    content_type
  );

  if !status.is_success() {
    let body_err = response.text().await.unwrap_or_default();
    let msg = format!("Servidor retornou status HTTP {status}: {}", body_err.trim());
    log::warn!("[download_track_audio] {msg}");
    return Err(msg);
  }

  let dir = downloads_dir(&app)?;
  let requested_name = track
    .file_name
    .unwrap_or_else(|| format!("{} - {}", track.artist, track.title));
  let stem = sanitize_stem(
    Path::new(&requested_name)
      .file_stem()
      .and_then(|s| s.to_str())
      .unwrap_or(&requested_name),
  );
  let ext = detect_extension(content_type.as_deref(), &requested_name);
  let final_file_name = format!("{stem}.{ext}");
  let target_path = dir.join(&final_file_name);

  let file = File::create(&target_path).map_err(|e| {
    let msg = format!("Falha ao criar arquivo em disco: {e}");
    log::warn!("[download_track_audio] {msg}");
    msg
  })?;
  let mut writer = BufWriter::new(file);
  let mut total_bytes: u64 = 0;

  loop {
    match response.chunk().await {
      Ok(Some(chunk)) => {
        if let Err(e) = writer.write_all(&chunk) {
          drop(writer);
          let _ = fs::remove_file(&target_path);
          let msg = format!("Falha ao gravar bytes em disco: {e}");
          log::warn!("[download_track_audio] {msg}");
          return Err(msg);
        }
        total_bytes += chunk.len() as u64;
      }
      Ok(None) => break,
      Err(e) => {
        if total_bytes >= 65_536 {
          log::warn!(
            "[download_track_audio] stream encerrado antecipadamente após {total_bytes} bytes: {e}"
          );
          break;
        }
        drop(writer);
        let _ = fs::remove_file(&target_path);
        let msg = format!("Falha ao receber fluxo de áudio: {e}");
        log::warn!("[download_track_audio] {msg}");
        return Err(msg);
      }
    }
  }

  if let Err(e) = writer.flush() {
    drop(writer);
    let _ = fs::remove_file(&target_path);
    let msg = format!("Falha ao finalizar escrita do arquivo: {e}");
    log::warn!("[download_track_audio] {msg}");
    return Err(msg);
  }
  drop(writer);

  if total_bytes == 0 {
    let _ = fs::remove_file(&target_path);
    let msg = "O arquivo de áudio baixado está vazio.".to_string();
    log::warn!("[download_track_audio] {msg}");
    return Err(msg);
  }

  log::info!(
    "[download_track_audio] salvo com sucesso: {:?} ({total_bytes} bytes)",
    target_path
  );

  let key = format!("{}:{}", track.provider.trim(), track.external_id.trim());
  let record = DownloadedTrackRecord {
    key: key.clone(),
    provider: track.provider.trim().to_string(),
    external_id: track.external_id.trim().to_string(),
    title: track.title.trim().to_string(),
    artist: track.artist.trim().to_string(),
    album: track
      .album
      .unwrap_or_else(|| "Downloads Offline".to_string())
      .trim()
      .to_string(),
    duration_seconds: track.duration_seconds.unwrap_or(0),
    artwork_url: track.artwork_url,
    file_name: final_file_name,
    local_path: target_path.to_string_lossy().to_string(),
    size_bytes: total_bytes,
    downloaded_at: now_epoch_seconds(),
  };

  let mut records: Vec<DownloadedTrackRecord> = read_manifest_records(&dir)
    .into_iter()
    .filter(|r| r.key != key)
    .collect();
  records.insert(0, record.clone());
  write_manifest_records(&dir, &records)?;

  Ok(record)
}

#[tauri::command]
fn list_downloaded_tracks(app: AppHandle) -> Result<Vec<DownloadedTrackRecord>, String> {
  let dir = downloads_dir(&app)?;
  let records = read_manifest_records(&dir);
  let existing: Vec<DownloadedTrackRecord> = records
    .into_iter()
    .filter(|r| Path::new(&r.local_path).is_file())
    .collect();

  let _ = write_manifest_records(&dir, &existing);
  Ok(existing)
}

#[tauri::command]
fn read_downloaded_track_bytes(path: String) -> Result<Vec<u8>, String> {
  let file_path = Path::new(&path);
  if !file_path.is_file() {
    return Err("Arquivo local não encontrado no disco.".to_string());
  }
  fs::read(file_path).map_err(|e| format!("Falha ao ler arquivo local: {e}"))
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
    .invoke_handler(tauri::generate_handler![
      download_track_audio,
      list_downloaded_tracks,
      read_downloaded_track_bytes
    ])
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