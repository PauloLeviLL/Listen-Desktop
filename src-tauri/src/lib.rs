use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_deep_link::DeepLinkExt;

mod audio_output;

#[derive(Default)]
struct DownloadManagerState {
  active_tokens: Arc<Mutex<HashMap<String, Arc<std::sync::atomic::AtomicBool>>>>,
}

static MANIFEST_LOCK: Mutex<()> = Mutex::new(());
static MANIFEST_TEMP_SEQUENCE: AtomicU64 = AtomicU64::new(0);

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
  fs::create_dir_all(&dir).map_err(|e| format!("Falha ao criar pasta de downloads: {e}"))?;
  Ok(dir)
}

// Resolve "..", e links simbólicos antes de comparar com a pasta permitida.
fn resolve_inside_dir(dir: &Path, path: &Path) -> Result<PathBuf, String> {
  let not_found = |_| "Arquivo local não encontrado no disco.".to_string();
  let dir = dir.canonicalize().map_err(not_found)?;
  let file = path.canonicalize().map_err(not_found)?;
  if !file.starts_with(&dir) {
    return Err("Arquivo fora da pasta de downloads.".to_string());
  }
  Ok(file)
}

fn manifest_path(dir: &Path) -> PathBuf {
  dir.join("manifest.json")
}

fn read_manifest_records(dir: &Path) -> Result<Vec<DownloadedTrackRecord>, String> {
  let path = manifest_path(dir);
  let content = match fs::read_to_string(&path) {
    Ok(value) => value,
    Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
    Err(error) => return Err(format!("Falha ao ler manifest.json: {error}")),
  };
  serde_json::from_str::<Vec<DownloadedTrackRecord>>(&content)
    .map_err(|error| format!("Manifesto offline invÃ¡lido; downloads preservados: {error}"))
}

struct TempPathCleanup(PathBuf);

impl Drop for TempPathCleanup {
  fn drop(&mut self) {
    let _ = fs::remove_file(&self.0);
  }
}

fn write_manifest_atomic(dir: &Path, records: &[DownloadedTrackRecord]) -> Result<(), String> {
  let _guard = MANIFEST_LOCK
    .lock()
    .map_err(|_| "Falha ao proteger manifesto offline.".to_string())?;
  write_manifest_atomic_unlocked(dir, records)
}

fn write_manifest_atomic_unlocked(
  dir: &Path,
  records: &[DownloadedTrackRecord],
) -> Result<(), String> {
  let final_path = manifest_path(dir);
  let sequence = MANIFEST_TEMP_SEQUENCE.fetch_add(1, Ordering::Relaxed);
  let tmp_path = dir.join(format!("manifest-{}-{sequence}.tmp", std::process::id()));
  let _tmp_cleanup = TempPathCleanup(tmp_path.clone());
  let json = serde_json::to_string_pretty(records)
    .map_err(|e| format!("Falha ao serializar manifest.json: {e}"))?;

  {
    let mut file = fs::OpenOptions::new()
      .write(true)
      .create_new(true)
      .open(&tmp_path)
      .map_err(|e| format!("Falha ao criar manifesto temporário: {e}"))?;
    file
      .write_all(json.as_bytes())
      .map_err(|e| format!("Falha ao escrever manifesto temporário: {e}"))?;
    file
      .flush()
      .map_err(|e| format!("Falha ao dar flush no manifesto temporário: {e}"))?;
  }

  if final_path.exists() {
    let backup_path = dir.join("manifest.json.previous");
    let _ = fs::remove_file(&backup_path);
    fs::rename(&final_path, &backup_path)
      .map_err(|e| format!("Falha ao preservar manifesto existente: {e}"))?;
    if let Err(e) = fs::rename(&tmp_path, &final_path) {
      let _ = fs::rename(&backup_path, &final_path);
      let _ = fs::remove_file(&tmp_path);
      return Err(format!("Falha ao promover manifest.json: {e}"));
    }
    let _ = fs::remove_file(&backup_path);
    return Ok(());
  }
  fs::rename(&tmp_path, &final_path)
    .map_err(|e| format!("Falha ao promover manifest.json: {e}"))?;
  Ok(())
}

fn cleanup_stale_part_files(dir: &Path, active_download_ids: &[String]) -> Result<(), String> {
  let entries = fs::read_dir(dir)
    .map_err(|e| format!("Falha ao listar arquivos temporários de download: {e}"))?;
  for entry in entries {
    let entry = entry.map_err(|e| format!("Falha ao ler diretório de downloads: {e}"))?;
    let path = entry.path();
    if !path.is_file() {
      continue;
    }
    let name = path
      .file_name()
      .and_then(|n| n.to_str())
      .unwrap_or_default();
    let is_active = active_download_ids
      .iter()
      .any(|id| name.ends_with(&format!("-{id}.part")));
    if !is_active && (name.ends_with(".part") || name.ends_with(".tmp")) {
      fs::remove_file(&path)
        .map_err(|e| format!("Falha ao remover arquivo temporário de download: {e}"))?;
    }
  }
  Ok(())
}

fn reconcile_records_with_disk(
  dir: &Path,
  active_download_ids: &[String],
  cleanup_stale: bool,
) -> Result<Vec<DownloadedTrackRecord>, String> {
  let _guard = MANIFEST_LOCK
    .lock()
    .map_err(|_| "Falha ao proteger manifesto offline.".to_string())?;
  if cleanup_stale {
    cleanup_stale_part_files(dir, active_download_ids)?;
  }
  let backup_path = dir.join("manifest.json.previous");
  let final_path = manifest_path(dir);
  if !final_path.exists() && backup_path.exists() {
    fs::rename(&backup_path, &final_path)
      .map_err(|e| format!("Falha ao recuperar manifesto anterior: {e}"))?;
  } else if final_path.exists() && backup_path.exists() {
    let _ = fs::remove_file(&backup_path);
  }
  let raw = read_manifest_records(dir)?;
  let mut valid: Vec<DownloadedTrackRecord> = Vec::new();
  let mut seen_keys = std::collections::HashSet::new();

  for mut record in raw {
    if !seen_keys.insert(record.key.clone()) {
      continue;
    }
    let path = Path::new(&record.local_path);
    if !path.starts_with(dir) {
      continue;
    }
    let audio_name = path
      .file_name()
      .and_then(|name| name.to_str())
      .unwrap_or_default();
    let audio_backup = path.with_file_name(format!("{audio_name}.previous"));
    if audio_backup.is_file() {
      let current_matches_manifest = fs::metadata(path)
        .ok()
        .filter(|meta| meta.len() == record.size_bytes)
        .and_then(|meta| meta.modified().ok())
        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
                .map(|modified| modified.as_secs().abs_diff(record.downloaded_at) <= 5)
        .unwrap_or(false);
      if current_matches_manifest {
        fs::remove_file(&audio_backup)
          .map_err(|e| format!("Falha ao limpar backup de download: {e}"))?;
      } else {
        if path.exists() {
          fs::remove_file(path)
            .map_err(|e| format!("Falha ao recuperar download anterior: {e}"))?;
        }
        fs::rename(&audio_backup, path)
          .map_err(|e| format!("Falha ao recuperar download anterior: {e}"))?;
      }
    }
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

  write_manifest_atomic_unlocked(dir, &valid)?;
  Ok(valid)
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

fn valid_youtube_video_id(value: &str) -> bool {
  let trimmed = value.trim();
  trimmed.len() == 11
    && trimmed
      .chars()
      .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn youtube_watch_url(video_id: &str) -> Option<String> {
  let trimmed = video_id.trim();
  if valid_youtube_video_id(trimmed) {
    Some(format!("https://www.youtube.com/watch?v={trimmed}"))
  } else {
    None
  }
}

fn is_mp3_header(bytes: &[u8]) -> bool {
  (bytes.len() >= 3 && &bytes[..3] == b"ID3")
    || (bytes.len() >= 2 && bytes[0] == 0xFF && (bytes[1] & 0xE0) == 0xE0)
}

fn sanitize_subfolder(raw: Option<&str>) -> Option<String> {
  let raw = raw?.trim();
  if raw.is_empty() {
    return None;
  }
  let cleaned = sanitize_stem(raw).trim_matches('.').trim().to_string();
  if cleaned.is_empty() || cleaned == "." || cleaned == ".." {
    return None;
  }
  Some(cleaned.chars().take(80).collect())
}

fn binary_works(program: &str, prefix_args: &[&str]) -> bool {
  let mut cmd = Command::new(program);
  cmd.args(prefix_args)
    .arg("--version")
    .stdout(Stdio::null())
    .stderr(Stdio::null());
  let mut child = match cmd.spawn() {
    Ok(child) => child,
    Err(_) => return false,
  };
  let started = std::time::Instant::now();
  loop {
    match child.try_wait() {
      Ok(Some(status)) => return status.success(),
      Ok(None) => {
        if started.elapsed() > Duration::from_secs(5) {
          let _ = child.kill();
          let _ = child.wait();
          return false;
        }
        std::thread::sleep(Duration::from_millis(50));
      }
      Err(_) => return false,
    }
  }
}

struct YtDlpCommand {
  program: String,
  prefix_args: Vec<String>,
}

fn resolve_ytdlp_command() -> Option<YtDlpCommand> {
  if let Ok(path) = std::env::var("LISTEN_YTDLP_PATH") {
    if !path.trim().is_empty() {
      return Some(YtDlpCommand {
        program: path,
        prefix_args: Vec::new(),
      });
    }
  }
  for candidate in ["yt-dlp", "yt-dlp.exe"] {
    if binary_works(candidate, &[]) {
      return Some(YtDlpCommand {
        program: candidate.to_string(),
        prefix_args: Vec::new(),
      });
    }
  }
  for python in ["python", "py"] {
    if binary_works(python, &["-m", "yt_dlp"]) {
      return Some(YtDlpCommand {
        program: python.to_string(),
        prefix_args: vec!["-m".to_string(), "yt_dlp".to_string()],
      });
    }
  }
  None
}

fn resolve_ffmpeg_program() -> Option<String> {
  if let Ok(path) = std::env::var("LISTEN_FFMPEG_PATH") {
    if !path.trim().is_empty() {
      return Some(path);
    }
  }
  for candidate in ["ffmpeg", "ffmpeg.exe"] {
    if binary_works(candidate, &[]) {
      return Some(candidate.to_string());
    }
  }
  None
}

fn remove_partial_files(dest_dir: &Path, file_prefix: &str) {
  if let Ok(entries) = fs::read_dir(dest_dir) {
    for entry in entries.flatten() {
      let name = entry.file_name().to_string_lossy().to_string();
      if name.starts_with(file_prefix) && name.ends_with(".part") {
        let _ = fs::remove_file(entry.path());
      }
    }
  }
}

fn last_lines(text: &str, max_chars: usize) -> String {
  let tail: String = text
    .lines()
    .rev()
    .take(4)
    .collect::<Vec<_>>()
    .into_iter()
    .rev()
    .collect::<Vec<_>>()
    .join(" | ");
  if tail.chars().count() > max_chars {
    tail.chars().skip(tail.chars().count() - max_chars).collect()
  } else {
    tail
  }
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
        percent: total
          .filter(|&t| t > 0)
          .map(|t| ((bytes_so_far as f64 / t as f64) * 100.0).min(99.0)),
        message: Some(err_msg.clone()),
        record: None,
      },
    );
    err_msg
  };

  if cancel_flag.load(std::sync::atomic::Ordering::SeqCst) {
    return Err(fail_and_cleanup(
      "Download cancelado.".to_string(),
      "cancelled",
      0,
      None,
    ));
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
        return Err(fail_and_cleanup(
          "Download cancelado.".to_string(),
          "cancelled",
          0,
          None,
        ));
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
      format!(
        "Servidor retornou status HTTP {status}: {}",
        body_err.trim()
      ),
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

  let _manifest_guard = match MANIFEST_LOCK.lock() {
    Ok(guard) => guard,
    Err(_) => {
      return Err(fail_and_cleanup(
        "Falha ao proteger manifesto offline.".to_string(),
        "error",
        part_len,
        total_bytes,
      ));
    }
  };
  let backup_path = dir.join(format!("{}.previous", final_file_name));
  let had_previous = target_path.exists();
  if had_previous {
    let _ = fs::remove_file(&backup_path);
    if let Err(e) = fs::rename(&target_path, &backup_path) {
      return Err(fail_and_cleanup(
        format!("Falha ao preservar download existente: {e}"),
        "error",
        part_len,
        total_bytes,
      ));
    }
  }
  if let Err(e) = fs::rename(&part_path, &target_path) {
    if had_previous {
      let _ = fs::rename(&backup_path, &target_path);
    }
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
      if had_previous {
        let _ = fs::rename(&backup_path, &target_path);
      }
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

  let mut records = match read_manifest_records(&dir) {
    Ok(records) => records,
    Err(error) => {
      let _ = fs::remove_file(&target_path);
      if had_previous {
        let _ = fs::rename(&backup_path, &target_path);
      }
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
          message: Some(error.clone()),
          record: None,
        },
      );
      return Err(error);
    }
  };
  records.retain(|r| r.key != key);
  records.insert(0, record.clone());
  if let Err(e) = write_manifest_atomic_unlocked(&dir, &records) {
    let _ = fs::remove_file(&target_path);
    if had_previous {
      let _ = fs::rename(&backup_path, &target_path);
    }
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
  if had_previous {
    let _ = fs::remove_file(&backup_path);
  }
  drop(_manifest_guard);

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

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
struct LocalDownloadTrackInput {
  download_id: String,
  provider: String,
  external_id: String,
  title: String,
  artist: String,
  album: Option<String>,
  duration_seconds: Option<u32>,
  artwork_url: Option<String>,
  stream_url: Option<String>,
  file_name: Option<String>,
  subfolder: Option<String>,
}

#[tauri::command]
async fn download_track_audio_local(
  app: AppHandle,
  state: State<'_, DownloadManagerState>,
  track: LocalDownloadTrackInput,
) -> Result<DownloadedTrackRecord, String> {
  let cancel_flag = Arc::new(std::sync::atomic::AtomicBool::new(false));
  {
    let mut map = state
      .active_tokens
      .lock()
      .map_err(|_| "Falha ao registrar controle de download.".to_string())?;
    map.insert(track.download_id.clone(), cancel_flag.clone());
  }
  let active_tokens = state.active_tokens.clone();
  tauri::async_runtime::spawn_blocking(move || {
    download_track_audio_local_blocking(app, active_tokens, track, cancel_flag)
  })
  .await
  .map_err(|e| format!("Falha ao executar download local: {e}"))?
}

fn download_track_audio_local_blocking(
  app: AppHandle,
  active_tokens: Arc<Mutex<HashMap<String, Arc<std::sync::atomic::AtomicBool>>>>,
  track: LocalDownloadTrackInput,
  cancel_flag: Arc<std::sync::atomic::AtomicBool>,
) -> Result<DownloadedTrackRecord, String> {
  let key = format!("{}:{}", track.provider.trim(), track.external_id.trim());
  let cleanup_token = |active_tokens: &Arc<Mutex<HashMap<String, Arc<std::sync::atomic::AtomicBool>>>>,
                         download_id: &str| {
    if let Ok(mut map) = active_tokens.lock() {
      map.remove(download_id);
    }
  };
  let fail_early = |app: &AppHandle,
                    active_tokens: &Arc<Mutex<HashMap<String, Arc<std::sync::atomic::AtomicBool>>>>,
                    msg: String,
                    status: &str|
   -> String {
    cleanup_token(active_tokens, &track.download_id);
    emit_progress(
      app,
      DownloadProgressEvent {
        download_id: track.download_id.clone(),
        key: key.clone(),
        status: status.to_string(),
        bytes_received: 0,
        total_bytes: None,
        percent: None,
        message: Some(msg.clone()),
        record: None,
      },
    );
    msg
  };

  let Some(watch_url) = youtube_watch_url(&track.external_id) else {
    let msg = format!(
      "ID do YouTube inválido para download local: {}",
      track.external_id.trim()
    );
    return Err(fail_early(&app, &active_tokens, msg, "error"));
  };

  let Some(ytdlp) = resolve_ytdlp_command() else {
    let msg = "yt-dlp não encontrado nesta máquina. Instale yt-dlp e FFmpeg \
               (ex.: winget install yt-dlp.yt-dlp Gyan.FFmpeg) ou defina LISTEN_YTDLP_PATH."
      .to_string();
    return Err(fail_early(&app, &active_tokens, msg, "error"));
  };

  if resolve_ffmpeg_program().is_none() {
    let msg = "FFmpeg não encontrado nesta máquina (necessário para converter para MP3). \
               Instale com: winget install Gyan.FFmpeg, ou defina LISTEN_FFMPEG_PATH."
      .to_string();
    return Err(fail_early(&app, &active_tokens, msg, "error"));
  }

  let dir = match downloads_dir(&app) {
    Ok(d) => d,
    Err(e) => return Err(fail_early(&app, &active_tokens, e, "error")),
  };
  let dest_dir = match sanitize_subfolder(track.subfolder.as_deref()) {
    Some(subfolder) => {
      let joined = dir.join(&subfolder);
      if let Err(e) = fs::create_dir_all(&joined) {
        return Err(fail_early(
          &app,
          &active_tokens,
          format!("Falha ao criar pasta da coleção: {e}"),
          "error",
        ));
      }
      joined
    }
    None => dir.clone(),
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
  let temp_prefix = format!(
    "{stem}-{safe_id}-{}",
    sanitize_stem(&track.download_id)
  );
  let produced_path = dest_dir.join(format!("{temp_prefix}.mp3"));

  let fail = |msg: String, status: &str| -> String {
    remove_partial_files(&dest_dir, &temp_prefix);
    fail_early(&app, &active_tokens, msg, status)
  };

  if cancel_flag.load(std::sync::atomic::Ordering::SeqCst) {
    return Err(fail("Download cancelado pelo usuário.".to_string(), "cancelled"));
  }

  let mut command = Command::new(&ytdlp.program);
  command
    .args(&ytdlp.prefix_args)
    .args([
      "--no-warnings",
      "--no-playlist",
      "--no-progress",
      "-f",
      "bestaudio/best",
      "-x",
      "--audio-format",
      "mp3",
      "--audio-quality",
      "192K",
      "--retries",
      "2",
      "--socket-timeout",
      "15",
      "-o",
    ])
    .arg(dest_dir.join(format!("{temp_prefix}.%(ext)s")).to_string_lossy().to_string())
    .arg(&watch_url)
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());

  let mut child = match command.spawn() {
    Ok(child) => child,
    Err(e) => {
      return Err(fail(
        format!("Falha ao iniciar yt-dlp: {e}"),
        "error",
      ));
    }
  };

  let mut stdout_pipe = child.stdout.take();
  let stdout_thread = std::thread::spawn(move || {
    let mut text = String::new();
    if let Some(mut pipe) = stdout_pipe.take() {
      let _ = pipe.read_to_string(&mut text);
    }
    text
  });
  let mut stderr_pipe = child.stderr.take();
  let stderr_thread = std::thread::spawn(move || {
    let mut text = String::new();
    if let Some(mut pipe) = stderr_pipe.take() {
      let _ = pipe.read_to_string(&mut text);
    }
    text
  });

  emit_progress(
    &app,
    DownloadProgressEvent {
      download_id: track.download_id.clone(),
      key: key.clone(),
      status: "downloading".to_string(),
      bytes_received: 0,
      total_bytes: None,
      percent: Some(0.0),
      message: None,
      record: None,
    },
  );

  let started = std::time::Instant::now();
  let timeout = Duration::from_secs(600);
  let status = loop {
    if cancel_flag.load(std::sync::atomic::Ordering::SeqCst) {
      let _ = child.kill();
      let _ = child.wait();
      let _ = stdout_thread.join();
      let _ = stderr_thread.join();
      return Err(fail(
        "Download cancelado pelo usuário.".to_string(),
        "cancelled",
      ));
    }
    match child.try_wait() {
      Ok(Some(status)) => break status,
      Ok(None) => {
        if started.elapsed() > timeout {
          let _ = child.kill();
          let _ = child.wait();
          let _ = stdout_thread.join();
          let _ = stderr_thread.join();
          return Err(fail(
            "Download local excedeu o tempo limite (10 min).".to_string(),
            "error",
          ));
        }
        std::thread::sleep(Duration::from_millis(250));
      }
      Err(e) => {
        let _ = child.kill();
        let _ = stdout_thread.join();
        let _ = stderr_thread.join();
        return Err(fail(
          format!("Falha ao aguardar yt-dlp: {e}"),
          "error",
        ));
      }
    }
  };

  let stderr_text = stderr_thread.join().unwrap_or_default();
  let _stdout_text = stdout_thread.join().unwrap_or_default();

  if !status.success() {
    let detail = last_lines(&stderr_text, 500);
    let msg = if detail.is_empty() {
      format!("yt-dlp falhou (exit {:?}).", status.code())
    } else {
      format!("yt-dlp falhou (exit {:?}): {}", status.code(), detail)
    };
    return Err(fail(msg, "error"));
  }

  let produced_len = match fs::metadata(&produced_path) {
    Ok(m) => m.len(),
    Err(_) => {
      return Err(fail(
        "yt-dlp concluiu sem gerar o arquivo MP3 esperado.".to_string(),
        "error",
      ));
    }
  };
  let header_ok = File::open(&produced_path)
    .and_then(|mut file| {
      let mut header = [0u8; 3];
      file.read_exact(&mut header)?;
      Ok(is_mp3_header(&header))
    })
    .unwrap_or(false);
  if produced_len < 1024 || !header_ok {
    let _ = fs::remove_file(&produced_path);
    return Err(fail(
      "Arquivo MP3 inválido ou incompleto após a conversão.".to_string(),
      "error",
    ));
  }

  let final_file_name = format!("{stem}-{safe_id}.mp3");
  let target_path = dest_dir.join(&final_file_name);

  let _manifest_guard = match MANIFEST_LOCK.lock() {
    Ok(guard) => guard,
    Err(_) => {
      return Err(fail(
        "Falha ao proteger manifesto offline.".to_string(),
        "error",
      ));
    }
  };
  let backup_path = dest_dir.join(format!("{}.previous", final_file_name));
  let had_previous = target_path.exists();
  if had_previous {
    let _ = fs::remove_file(&backup_path);
    if let Err(e) = fs::rename(&target_path, &backup_path) {
      return Err(fail(
        format!("Falha ao preservar download existente: {e}"),
        "error",
      ));
    }
  }
  if let Err(e) = fs::rename(&produced_path, &target_path) {
    if had_previous {
      let _ = fs::rename(&backup_path, &target_path);
    }
    return Err(fail(
      format!("Falha ao promover arquivo para o destino final: {e}"),
      "error",
    ));
  }

  let final_len = match fs::metadata(&target_path) {
    Ok(m) if m.len() >= 1024 => m.len(),
    _ => {
      let _ = fs::remove_file(&target_path);
      if had_previous {
        let _ = fs::rename(&backup_path, &target_path);
      }
      cleanup_token(&active_tokens, &track.download_id);
      let msg = "Falha na validação final do arquivo salvo.".to_string();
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

  let mut records = match read_manifest_records(&dir) {
    Ok(records) => records,
    Err(error) => {
      let _ = fs::remove_file(&target_path);
      if had_previous {
        let _ = fs::rename(&backup_path, &target_path);
      }
      cleanup_token(&active_tokens, &track.download_id);
      emit_progress(
        &app,
        DownloadProgressEvent {
          download_id: track.download_id,
          key,
          status: "error".to_string(),
          bytes_received: final_len,
          total_bytes: None,
          percent: None,
          message: Some(error.clone()),
          record: None,
        },
      );
      return Err(error);
    }
  };
  records.retain(|r| r.key != key);
  records.insert(0, record.clone());
  if let Err(e) = write_manifest_atomic_unlocked(&dir, &records) {
    let _ = fs::remove_file(&target_path);
    if had_previous {
      let _ = fs::rename(&backup_path, &target_path);
    }
    cleanup_token(&active_tokens, &track.download_id);
    emit_progress(
      &app,
      DownloadProgressEvent {
        download_id: track.download_id,
        key,
        status: "error".to_string(),
        bytes_received: final_len,
        total_bytes: None,
        percent: None,
        message: Some(e.clone()),
        record: None,
      },
    );
    return Err(e);
  }
  if had_previous {
    let _ = fs::remove_file(&backup_path);
  }
  drop(_manifest_guard);

  cleanup_token(&active_tokens, &track.download_id);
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
fn list_downloaded_tracks(
  app: AppHandle,
  state: State<'_, DownloadManagerState>,
) -> Result<Vec<DownloadedTrackRecord>, String> {
  let dir = downloads_dir(&app)?;
  let active_ids = state
    .active_tokens
    .lock()
    .map_err(|_| "Falha ao acessar downloads ativos.".to_string())?
    .keys()
    .cloned()
    .collect::<Vec<_>>();
  reconcile_records_with_disk(&dir, &active_ids, false)
}

#[tauri::command]
fn read_downloaded_track_bytes(app: AppHandle, path: String) -> Result<Vec<u8>, String> {
  let file_path = resolve_inside_dir(&downloads_dir(&app)?, Path::new(&path))?;
  if !file_path.is_file() {
    return Err("Arquivo local não encontrado no disco.".to_string());
  }
  let meta =
    fs::metadata(&file_path).map_err(|e| format!("Falha ao inspecionar arquivo local: {e}"))?;
  if meta.len() < 1024 {
    return Err("Arquivo local incompleto ou inválido.".to_string());
  }
  fs::read(&file_path).map_err(|e| format!("Falha ao ler arquivo local: {e}"))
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

#[cfg(test)]
mod download_storage_tests {
  use super::*;
  use std::thread;

  fn test_dir(label: &str) -> PathBuf {
    let path = std::env::temp_dir().join(format!(
      "listen-{label}-{}-{}",
      std::process::id(),
      now_epoch_seconds()
    ));
    fs::create_dir_all(&path).unwrap();
    path
  }

  fn record(key: &str) -> DownloadedTrackRecord {
    DownloadedTrackRecord {
      key: key.into(),
      provider: "fixture".into(),
      external_id: key.into(),
      title: key.into(),
      artist: "artist".into(),
      album: "album".into(),
      duration_seconds: 10,
      artwork_url: None,
      file_name: format!("{key}.mp3"),
      local_path: format!("{key}.mp3"),
      size_bytes: 1024,
      downloaded_at: 1,
      validated: true,
    }
  }

  #[test]
  #[test]
  fn youtube_video_id_validation_is_strict() {
    assert!(valid_youtube_video_id("dQw4w9WgXcQ"));
    assert!(!valid_youtube_video_id("dQw4w9WgXc"));
    assert!(!valid_youtube_video_id("dQw4w9WgXcQQ"));
    assert!(!valid_youtube_video_id("dQw4w9WgXc?"));
    assert!(!valid_youtube_video_id("-oProxyCommand"));
    assert_eq!(
      youtube_watch_url("dQw4w9WgXcQ").unwrap(),
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
    );
    assert!(youtube_watch_url("x").is_none());
  }

  #[test]
  fn mp3_header_detection() {
    assert!(is_mp3_header(b"ID3\x04"));
    assert!(is_mp3_header(&[0xFF, 0xFB, 0x90]));
    assert!(!is_mp3_header(b"<!DOCTYPE html>"));
    assert!(!is_mp3_header(&[0xFF]));
    assert!(!is_mp3_header(&[]));
  }

  #[test]
  fn subfolder_sanitization_blocks_traversal() {
    assert_eq!(
      sanitize_subfolder(Some("Minha Playlist")).unwrap(),
      "Minha Playlist"
    );
    assert_eq!(sanitize_subfolder(Some("../fora")).unwrap(), "fora");
    assert_eq!(sanitize_subfolder(Some("..")), None);
    assert_eq!(sanitize_subfolder(Some(".")), None);
    assert_eq!(sanitize_subfolder(None), None);
    assert_eq!(sanitize_subfolder(Some("   ")), None);
  }

  fn manifest_replacement_preserves_valid_data_and_concurrent_writes_remain_valid() {
    let dir = test_dir("manifest");
    write_manifest_atomic(&dir, &[record("initial")]).unwrap();
    let workers = (0..8)
      .map(|index| {
        let dir = dir.clone();
        thread::spawn(move || {
          write_manifest_atomic(&dir, &[record(&format!("track-{index}"))]).unwrap()
        })
      })
      .collect::<Vec<_>>();
    for worker in workers {
      worker.join().unwrap();
    }
    let data = fs::read_to_string(manifest_path(&dir)).unwrap();
    let parsed: Vec<DownloadedTrackRecord> = serde_json::from_str(&data).unwrap();
    assert_eq!(parsed.len(), 1);
    let _ = fs::remove_dir_all(dir);
  }

  #[test]
  fn malformed_manifest_is_reported_and_active_partial_download_is_preserved() {
    let dir = test_dir("reconcile");
    fs::write(manifest_path(&dir), "not-json").unwrap();
    let active = dir.join("track-id-active-download.part");
    let stale = dir.join("track-id-stale-download.part");
    fs::write(&active, b"active").unwrap();
    fs::write(&stale, b"stale").unwrap();
    cleanup_stale_part_files(&dir, &["active-download".to_string()]).unwrap();
    assert!(active.exists());
    assert!(!stale.exists());
    assert!(read_manifest_records(&dir).is_err());
    assert_eq!(fs::read_to_string(manifest_path(&dir)).unwrap(), "not-json");
    let _ = fs::remove_dir_all(dir);
  }

  #[test]
  fn failed_manifest_replacement_keeps_the_previous_manifest() {
    let dir = test_dir("manifest-failure");
    write_manifest_atomic(&dir, &[record("preserve-me")]).unwrap();
    let previous = dir.join("manifest.json.previous");
    fs::create_dir_all(&previous).unwrap();
    fs::write(previous.join("blocker"), b"keep").unwrap();

    assert!(write_manifest_atomic(&dir, &[record("must-not-commit")]).is_err());
    let records = read_manifest_records(&dir).unwrap();
    assert_eq!(records.len(), 1);
    assert_eq!(records[0].key, "preserve-me");
    assert!(!dir.read_dir().unwrap().any(|entry| {
      entry
        .unwrap()
        .file_name()
        .to_string_lossy()
        .ends_with(".tmp")
    }));
    let _ = fs::remove_dir_all(dir);
  }

  #[test]
  fn restart_reconciliation_keeps_a_valid_offline_track() {
    let dir = test_dir("restart");
    let audio_path = dir.join("offline.mp3");
    fs::write(&audio_path, vec![7_u8; 2048]).unwrap();
    let mut saved = record("offline-track");
    saved.file_name = "offline.mp3".into();
    saved.local_path = audio_path.to_string_lossy().to_string();
    write_manifest_atomic(&dir, &[saved]).unwrap();

    let restored = reconcile_records_with_disk(&dir, &[], true).unwrap();
    assert_eq!(restored.len(), 1);
    assert!(restored[0].validated);
    assert_eq!(restored[0].size_bytes, 2048);
    assert!(audio_path.is_file());
    let _ = fs::remove_dir_all(dir);
  }

  #[test]
  fn restart_restores_previous_audio_after_an_interrupted_replacement() {
    let dir = test_dir("audio-rollback");
    let audio_path = dir.join("offline.mp3");
    let audio_backup = dir.join("offline.mp3.previous");
    fs::write(&audio_path, vec![1_u8; 1024]).unwrap();
    fs::write(&audio_backup, vec![2_u8; 2048]).unwrap();
    let mut saved = record("offline-track");
    saved.file_name = "offline.mp3".into();
    saved.local_path = audio_path.to_string_lossy().to_string();
    saved.size_bytes = 2048;
    write_manifest_atomic(&dir, &[saved]).unwrap();

    let restored = reconcile_records_with_disk(&dir, &[], true).unwrap();
    assert_eq!(restored.len(), 1);
    assert_eq!(restored[0].size_bytes, 2048);
    assert_eq!(fs::read(&audio_path).unwrap()[0], 2);
    assert!(!audio_backup.exists());
    let _ = fs::remove_dir_all(dir);
  }

    #[test]
    fn restart_cleans_audio_backup_after_manifest_commit() {
        let dir = test_dir("audio-committed");
        let audio_path = dir.join("offline.mp3");
        let audio_backup = dir.join("offline.mp3.previous");
        fs::write(&audio_path, vec![3_u8; 2048]).unwrap();
        fs::write(&audio_backup, vec![4_u8; 1024]).unwrap();
        let mut saved = record("offline-track");
        saved.file_name = "offline.mp3".into();
        saved.local_path = audio_path.to_string_lossy().to_string();
        saved.size_bytes = 2048;
        saved.downloaded_at = now_epoch_seconds();
        write_manifest_atomic(&dir, &[saved]).unwrap();

        let restored = reconcile_records_with_disk(&dir, &[], true).unwrap();
        assert_eq!(restored[0].size_bytes, 2048);
        assert_eq!(fs::read(&audio_path).unwrap()[0], 3);
        assert!(!audio_backup.exists());
        let _ = fs::remove_dir_all(dir);
    }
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

#[tauri::command(async)]
fn get_default_audio_output() -> Result<Option<audio_output::AudioOutputDevice>, String> {
  audio_output::get_default_output()
}

#[tauri::command]
fn open_bluetooth_settings() -> Result<(), String> {
  audio_output::open_bluetooth_settings()
}

fn show_main_window(app: &AppHandle) {
  if let Some(window) = app.get_webview_window("main") {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
  }
}

fn hide_to_tray(window: &tauri::Window) {
  if window.hide().is_ok() {
    let _ = window.emit("tray-hidden", ());
  }
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
  use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
  use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

  let item = |id: &str, label: &str| MenuItem::with_id(app, id, label, true, None::<&str>);
  let menu = Menu::with_items(
    app,
    &[
      &item("open", "Abrir Listen")?,
      &PredefinedMenuItem::separator(app)?,
      &item("toggle", "Tocar/Pausar")?,
      &item("prev", "Anterior")?,
      &item("next", "Próxima")?,
      &PredefinedMenuItem::separator(app)?,
      &item("quit", "Sair")?,
    ],
  )?;
  let mut tray = TrayIconBuilder::with_id("main")
    .tooltip("Listen")
    .menu(&menu)
    .show_menu_on_left_click(false)
    .on_menu_event(|app, event| match event.id.as_ref() {
      "open" => show_main_window(app),
      "quit" => app.exit(0),
      command => {
        let _ = app.emit("tray-command", command);
      }
    })
    .on_tray_icon_event(|tray, event| {
      if let TrayIconEvent::Click {
        button: MouseButton::Left,
        button_state: MouseButtonState::Up,
        ..
      } = event
      {
        show_main_window(tray.app_handle());
      }
    });
  if let Some(icon) = app.default_window_icon() {
    tray = tray.icon(icon.clone());
  }
  tray.build(app)?;
  Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .manage(DownloadManagerState::default())
    .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
      show_main_window(app);

      let urls = extract_listen_urls(&args);
      if !urls.is_empty() {
        let _ = app.emit("listen-deep-link", urls);
      }
    }))
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_deep_link::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .plugin(tauri_plugin_process::init())
    .on_window_event(|window, event| {
      // Só esconde se a bandeja existir; sem ela o usuário não conseguiria voltar.
      if window.app_handle().tray_by_id("main").is_none() {
        return;
      }
      match event {
        tauri::WindowEvent::CloseRequested { api, .. } => {
          api.prevent_close();
          hide_to_tray(window);
        }
        tauri::WindowEvent::Resized(_) if window.is_minimized().unwrap_or(false) => {
          hide_to_tray(window);
        }
        _ => {}
      }
    })
    .invoke_handler(tauri::generate_handler![
      download_track_audio,
      download_track_audio_local,
      cancel_track_download,
      list_downloaded_tracks,
      read_downloaded_track_bytes,
      read_offline_library_state,
      write_offline_library_state,
      get_default_audio_output,
      open_bluetooth_settings
    ])
    .setup(|app| {
      if let Err(error) = audio_output::start_watching(app.handle().clone()) {
        log::error!("{error}");
      }

      if let Ok(dir) = downloads_dir(app.handle()) {
        if let Err(error) = reconcile_records_with_disk(&dir, &[], true) {
          log::error!("Falha ao reconciliar biblioteca offline: {error}");
        }
      }

      if let Err(error) = setup_tray(app) {
        log::error!("Falha ao criar ícone na bandeja: {error}");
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
