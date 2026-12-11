use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_deep_link::DeepLinkExt;

#[derive(Default)]
struct DownloadManagerState {
  active_tokens: Arc<Mutex<HashMap<String, Arc<std::sync::atomic::AtomicBool>>>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DownloadTrackInput {
  download_id: String,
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
  validated: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadProgressEvent {
  download_id: String,
  key: String,
  status: String,
  bytes_received: u64,
  total_bytes: Option<u64>,
  percent: Option<f64>,
  message: Option<String>,
  record: Option<DownloadedTrackRecord>,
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

fn write_manifest_atomic(dir: &Path, records: &[DownloadedTrackRecord]) -> Result<(), String> {
  let final_path = manifest_path(dir);
  let tmp_path = dir.join("manifest.json.tmp");
  let json = serde_json::to_string_pretty(records)
    .map_err(|e| format!("Falha ao serializar manifest.json: {e}"))?;

  {
    let mut file = File::create(&tmp_path)
      .map_err(|e| format!("Falha ao criar manifesto temporário: {e}"))?;
    file
      .write_all(json.as_bytes())
      .map_err(|e| format!("Falha ao escrever manifesto temporário: {e}"))?;
    file
      .flush()
      .map_err(|e| format!("Falha ao dar flush no manifesto temporário: {e}"))?;
  }

  if final_path.exists() {
    let _ = fs::remove_file(&final_path);
  }
  fs::rename(&tmp_path, &final_path)
    .map_err(|e| format!("Falha ao promover manifest.json: {e}"))?;
  Ok(())
}

fn cleanup_stale_part_files(dir: &Path) {
  let Ok(entries) = fs::read_dir(dir) else {
    return;
  };
  for entry in entries.flatten() {
    let path = entry.path();
    if !path.is_file() {
      continue;
    }
    let name = path
      .file_name()
      .and_then(|n| n.to_str())
      .unwrap_or_default();
    if name.ends_with(".part") || name.ends_with(".tmp") {
      let _ = fs::remove_file(&path);
    }
  }
}

fn reconcile_records_with_disk(dir: &Path) -> Vec<DownloadedTrackRecord> {
  cleanup_stale_part_files(dir);
  let raw = read_manifest_records(dir);
  let mut valid: Vec<DownloadedTrackRecord> = Vec::new();
  let mut seen_keys = std::collections::HashSet::new();

  for mut record in raw {
    if !seen_keys.insert(record.key.clone()) {
      continue;
    }
    let path = Path::new(&record.local_path);
    if !path.is_file() {
      continue;
    }
    let Ok(meta) = fs::metadata(path) else {
      continue;
    };
    if meta.len() == 0 {
      let _ = fs::remove_file(path);
      continue;
    }
    record.size_bytes = meta.len();
    record.validated = true;
    valid.push(record);
  }

  let _ = write_manifest_atomic(dir, &valid);
  valid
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

fn emit_progress(app: &AppHandle, payload: DownloadProgressEvent) {
  let _ = app.emit("listen-download-progress", payload);
}

#[tauri::command]
async fn cancel_track_download(
  state: State<'_, DownloadManagerState>,
  download_id: String,
) -> Result<bool, String> {
  let guard = state
    .active_tokens
    .lock()
    .map_err(|_| "Falha ao acessar estado de downloads.".to_string())?;
  if let Some(flag) = guard.get(&download_id) {
    flag.store(true, std::sync::atomic::Ordering::SeqCst);
    return Ok(true);
  }
  Ok(false)
}

#[tauri::command]
async fn download_track_audio(
  app: AppHandle,
  state: State<'_, DownloadManagerState>,
  track: DownloadTrackInput,
) -> Result<DownloadedTrackRecord, String> {
  let key = format!("{}:{}", track.provider.trim(), track.external_id.trim());
  let cancel_flag = Arc::new(std::sync::atomic::AtomicBool::new(false));

  {
    let mut map = state
      .active_tokens
      .lock()
      .map_err(|_| "Falha ao registrar controle de download.".to_string())?;
    map.insert(track.download_id.clone(), cancel_flag.clone());
  }

  let cleanup_token = || {
    if let Ok(mut map) = state.active_tokens.lock() {
      map.remove(&track.download_id);
    }
  };

  let stream_url = track.stream_url.trim();
  if stream_url.is_empty() {
    cleanup_token();
    let msg = "URL de stream vazia para download.".to_string();
    emit_progress(
      &app,
      DownloadProgressEvent {
        download_id: track.download_id,
        key,
        status: "error".to_string(),
        bytes_received: 0,
        total_bytes: None,
        percent: None,
        message: Some(msg.clone()),
        record: None,
      },
    );
    return Err(msg);
  }

  let dir = match downloads_dir(&app) {
    Ok(d) => d,
    Err(e) => {
      cleanup_token();
      emit_progress(
        &app,
        DownloadProgressEvent {
          download_id: track.download_id,
          key,
          status: "error".to_string(),
          bytes_received: 0,
          total_bytes: None,
          percent: None,
          message: Some(e.clone()),
          record: None,
        },
      );
      return Err(e);
    }
  };

  let requested_name = track
    .file_name
    .clone()
    .unwrap_or_else(|| format!("{} - {}", track.artist, track.title));
  let stem = sanitize_stem(
    Path::new(&requested_name)
      .file_stem()
      .and_then(|s| s.to_str())
      .unwrap_or(&requested_name),
  );
  let safe_id = sanitize_stem(&track.external_id);
  let part_path = dir.join(format!("{stem}-{safe_id}-{}.part", track.download_id));

  let fail_and_cleanup = |err_msg: String, status: &str, bytes_so_far: u64, total: Option<u64>| {
    let _ = fs::remove_file(&part_path);
    cleanup_token();
    emit_progress(
      &app,
      DownloadProgressEvent {
        download_id: track.download_id.clone(),
        key: key.clone(),
        status: status.to_string(),
        bytes_received: bytes_so_far,
        total_bytes: total,
        percent: total.filter(|&t| t > 0).map(|t| ((bytes_so_far as f64 / t as f64) * 100.0).min(99.0)),
        message: Some(err_msg.clone()),
        record: None,
      },
    );
    err_msg
  };

  if cancel_flag.load(std::sync::atomic::Ordering::SeqCst) {
    return Err(fail_and_cleanup("Download cancelado.".to_string(), "cancelled", 0, None));
  }

  let client = match reqwest::Client::builder()
    .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
    .timeout(Duration::from_secs(180))
    .build()
  {
    Ok(c) => c,
    Err(e) => {
      return Err(fail_and_cleanup(
        format!("Falha ao iniciar cliente HTTP: {e}"),
        "error",
        0,
        None,
      ));
    }
  };

  let mut response = match client.get(stream_url).send().await {
    Ok(r) => r,
    Err(e) => {
      if cancel_flag.load(std::sync::atomic::Ordering::SeqCst) {
        return Err(fail_and_cleanup("Download cancelado.".to_string(), "cancelled", 0, None));
      }
      return Err(fail_and_cleanup(
        format!("Falha ao conectar no fluxo de áudio: {e}"),
        "error",
        0,
        None,
      ));
    }
  };

  let status = response.status();
  let content_type = response
    .headers()
    .get(reqwest::header::CONTENT_TYPE)
    .and_then(|v| v.to_str().ok())
    .map(str::to_string);
  let total_bytes = response.content_length().filter(|&len| len > 0);

  if !status.is_success() {
    let body_err = response.text().await.unwrap_or_default();
    return Err(fail_and_cleanup(
      format!("Servidor retornou status HTTP {status}: {}", body_err.trim()),
      "error",
      0,
      total_bytes,
    ));
  }

  let ext = detect_extension(content_type.as_deref(), &requested_name);
  let final_file_name = format!("{stem}.{ext}");
  let target_path = dir.join(&final_file_name);

  let file = match File::create(&part_path) {
    Ok(f) => f,
    Err(e) => {
      return Err(fail_and_cleanup(
        format!("Falha ao criar arquivo temporário: {e}"),
        "error",
        0,
        total_bytes,
      ));
    }
  };

  let mut writer = BufWriter::new(file);
  let mut total_received: u64 = 0;
  let mut last_emitted_bytes: u64 = 0;

  emit_progress(
    &app,
    DownloadProgressEvent {
      download_id: track.download_id.clone(),
      key: key.clone(),
      status: "downloading".to_string(),
      bytes_received: 0,
      total_bytes,
      percent: Some(0.0),
      message: None,
      record: None,
    },
  );

  loop {
    if cancel_flag.load(std::sync::atomic::Ordering::SeqCst) {
      drop(writer);
      return Err(fail_and_cleanup(
        "Download cancelado pelo usuário.".to_string(),
        "cancelled",
        total_received,
        total_bytes,
      ));
    }

    match response.chunk().await {
      Ok(Some(chunk)) => {
        if let Err(e) = writer.write_all(&chunk) {
          drop(writer);
          return Err(fail_and_cleanup(
            format!("Falha ao gravar bytes no arquivo temporário: {e}"),
            "error",
            total_received,
            total_bytes,
          ));
        }
        total_received += chunk.len() as u64;

        if total_received.saturating_sub(last_emitted_bytes) >= 65_536 {
          last_emitted_bytes = total_received;
          let pct = total_bytes.map(|tot| ((total_received as f64 / tot as f64) * 100.0).min(99.0));
          emit_progress(
            &app,
            DownloadProgressEvent {
              download_id: track.download_id.clone(),
              key: key.clone(),
              status: "downloading".to_string(),
              bytes_received: total_received,
              total_bytes,
              percent: pct,
              message: None,
              record: None,
            },
          );
        }
      }
      Ok(None) => break,
      Err(e) => {
        if cancel_flag.load(std::sync::atomic::Ordering::SeqCst) {
          drop(writer);
          return Err(fail_and_cleanup(
            "Download cancelado pelo usuário.".to_string(),
            "cancelled",
            total_received,
            total_bytes,
          ));
        }
        drop(writer);
        return Err(fail_and_cleanup(
          format!("Falha durante a transferência do áudio: {e}"),
          "error",
          total_received,
          total_bytes,
        ));
      }
    }
  }

  if let Err(e) = writer.flush() {
    drop(writer);
    return Err(fail_and_cleanup(
      format!("Falha ao finalizar buffer de escrita: {e}"),
      "error",
      total_received,
      total_bytes,
    ));
  }
  drop(writer);

  if cancel_flag.load(std::sync::atomic::Ordering::SeqCst) {
    return Err(fail_and_cleanup(
      "Download cancelado pelo usuário.".to_string(),
      "cancelled",
      total_received,
      total_bytes,
    ));
  }

  let part_len = match fs::metadata(&part_path) {
    Ok(m) => m.len(),
    Err(e) => {
      return Err(fail_and_cleanup(
        format!("Falha ao validar arquivo temporário: {e}"),
        "error",
        total_received,
        total_bytes,
      ));
    }
  };

  if part_len == 0 || part_len < 1024 {
    return Err(fail_and_cleanup(
      "Arquivo de áudio incompleto ou inválido.".to_string(),
      "error",
      part_len,
      total_bytes,
    ));
  }

  if let Some(expected) = total_bytes {
    if expected > 0 && part_len < expected {
      return Err(fail_and_cleanup(
        format!("Download incompleto ({part_len} de {expected} bytes)."),
        "error",
        part_len,
        total_bytes,
      ));
    }
  }

  if target_path.exists() {
    let _ = fs::remove_file(&target_path);
  }
  if let Err(e) = fs::rename(&part_path, &target_path) {
    return Err(fail_and_cleanup(
      format!("Falha ao promover arquivo para o destino final: {e}"),
      "error",
      part_len,
      total_bytes,
    ));
  }

  let final_len = match fs::metadata(&target_path) {
    Ok(m) if m.len() >= 1024 => m.len(),
    _ => {
      let _ = fs::remove_file(&target_path);
      cleanup_token();
      let msg = "Falha na validação final do arquivo salvo.".to_string();
      emit_progress(
        &app,
        DownloadProgressEvent {
          download_id: track.download_id,
          key,
          status: "error".to_string(),
          bytes_received: 0,
          total_bytes,
          percent: None,
          message: Some(msg.clone()),
          record: None,
        },
      );
      return Err(msg);
    }
  };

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
    size_bytes: final_len,
    downloaded_at: now_epoch_seconds(),
    validated: true,
  };

  let mut records: Vec<DownloadedTrackRecord> = read_manifest_records(&dir)
    .into_iter()
    .filter(|r| r.key != key)
    .collect();
  records.insert(0, record.clone());
  if let Err(e) = write_manifest_atomic(&dir, &records) {
    cleanup_token();
    emit_progress(
      &app,
      DownloadProgressEvent {
        download_id: track.download_id,
        key,
        status: "error".to_string(),
        bytes_received: final_len,
        total_bytes,
        percent: None,
        message: Some(e.clone()),
        record: None,
      },
    );
    return Err(e);
  }

  cleanup_token();
  emit_progress(
    &app,
    DownloadProgressEvent {
      download_id: track.download_id,
      key,
      status: "completed".to_string(),
      bytes_received: final_len,
      total_bytes: Some(final_len),
      percent: Some(100.0),
      message: None,
      record: Some(record.clone()),
    },
  );

  Ok(record)
}

#[tauri::command]
fn list_downloaded_tracks(app: AppHandle) -> Result<Vec<DownloadedTrackRecord>, String> {
  let dir = downloads_dir(&app)?;
  Ok(reconcile_records_with_disk(&dir))
}

#[tauri::command]
fn read_downloaded_track_bytes(path: String) -> Result<Vec<u8>, String> {
  let file_path = Path::new(&path);
  if !file_path.is_file() {
    return Err("Arquivo local não encontrado no disco.".to_string());
  }
  let meta = fs::metadata(file_path)
    .map_err(|e| format!("Falha ao inspecionar arquivo local: {e}"))?;
  if meta.len() < 1024 {
    return Err("Arquivo local incompleto ou inválido.".to_string());
  }
  fs::read(file_path).map_err(|e| format!("Falha ao ler arquivo local: {e}"))
}

#[tauri::command]
fn read_offline_library_state(app: AppHandle) -> Result<String, String> {
  let dir = downloads_dir(&app)?;
  let state_path = dir.join("offline_library_v1.json");
  if !state_path.is_file() {
    return Ok(String::new());
  }
  fs::read_to_string(&state_path)
    .map_err(|e| format!("Falha ao ler estado da biblioteca offline: {e}"))
}

#[tauri::command]
fn write_offline_library_state(app: AppHandle, json: String) -> Result<(), String> {
  let dir = downloads_dir(&app)?;
  let final_path = dir.join("offline_library_v1.json");
  let tmp_path = dir.join("offline_library_v1.json.tmp");
  {
    let mut f = File::create(&tmp_path)
      .map_err(|e| format!("Falha ao criar arquivo temporário da biblioteca offline: {e}"))?;
    f.write_all(json.as_bytes())
      .map_err(|e| format!("Falha ao gravar biblioteca offline: {e}"))?;
    f.flush()
      .map_err(|e| format!("Falha ao dar flush na biblioteca offline: {e}"))?;
  }
  if final_path.exists() {
    let _ = fs::remove_file(&final_path);
  }
  fs::rename(&tmp_path, &final_path)
    .map_err(|e| format!("Falha ao salvar biblioteca offline: {e}"))?;
  Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .manage(DownloadManagerState::default())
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
      cancel_track_download,
      list_downloaded_tracks,
      read_downloaded_track_bytes,
      read_offline_library_state,
      write_offline_library_state
    ])
    .setup(|app| {
      if let Ok(dir) = downloads_dir(app.handle()) {
        let _ = reconcile_records_with_disk(&dir);
      }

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