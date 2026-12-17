use serde::Serialize;
use tauri::AppHandle;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioOutputDevice {
  pub name: String,
  pub kind: AudioOutputKind,
  pub available: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum AudioOutputKind {
  Headphones,
  Speaker,
  Unknown,
}

pub fn get_default_output() -> Result<Option<AudioOutputDevice>, String> {
  #[cfg(windows)]
  {
    return std::thread::Builder::new()
      .name("listen-audio-output-query".to_string())
      .spawn(windows_audio::get_default_output_on_com_thread)
      .map_err(|error| format!("Não foi possível consultar a saída de áudio: {error}"))?
      .join()
      .map_err(|_| "A consulta da saída de áudio foi interrompida inesperadamente.".to_string())?;
  }

  #[cfg(not(windows))]
  {
    Ok(None)
  }
}

pub fn open_bluetooth_settings() -> Result<(), String> {
  #[cfg(windows)]
  {
    std::process::Command::new("explorer.exe")
      .arg("ms-settings:bluetooth")
      .spawn()
      .map(|_| ())
      .map_err(|error| {
        format!("Não foi possível abrir as configurações Bluetooth do Windows: {error}")
      })
  }

  #[cfg(not(windows))]
  {
    Err("As configurações Bluetooth estão disponíveis somente no Windows.".to_string())
  }
}

pub fn start_watching(app: AppHandle) -> Result<(), String> {
  #[cfg(windows)]
  {
    std::thread::Builder::new()
      .name("listen-audio-output-watch".to_string())
      .spawn(move || windows_audio::watch(app))
      .map(|_| ())
      .map_err(|error| {
        format!("Não foi possível iniciar a observação dos dispositivos de áudio: {error}")
      })
  }

  #[cfg(not(windows))]
  {
    let _ = app;
    Ok(())
  }
}

#[cfg(windows)]
mod windows_audio {
  use super::{AudioOutputDevice, AudioOutputKind};
  use std::thread;
  use tauri::{AppHandle, Emitter};
  use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
  use windows::Win32::Media::Audio::{
    DEVICE_STATE_ACTIVE, EDataFlow, ERole, Headphones, Headset, IMMDeviceEnumerator,
    IMMNotificationClient, IMMNotificationClient_Impl, MMDeviceEnumerator,
    PKEY_AudioEndpoint_FormFactor, Speakers, eMultimedia, eRender,
  };
  use windows::Win32::System::Com::StructuredStorage::PropVariantClear;
  use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize, STGM_READ,
  };
  use windows::Win32::System::Variant::{VT_LPWSTR, VT_UI4};
  use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
  use windows::core::{HRESULT, PCWSTR};

  const ERROR_NOT_FOUND_HRESULT: i32 = 0x8007_0490_u32 as i32;
  const AUDIO_OUTPUT_CHANGED_EVENT: &str = "audio-output-changed";

  pub fn get_default_output_on_com_thread() -> Result<Option<AudioOutputDevice>, String> {
    let init_result = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    init_result
      .ok()
      .map_err(|error| format!("Falha ao inicializar Core Audio: {error}"))?;
    let _apartment = ComApartment;
    let enumerator: IMMDeviceEnumerator = unsafe {
      CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
        .map_err(|error| format!("Falha ao consultar os dispositivos de áudio: {error}"))?
    };

    let device = match unsafe { enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) } {
      Ok(device) => device,
      Err(error) if error.code() == HRESULT(ERROR_NOT_FOUND_HRESULT) => {
        log::info!("AudioOutput query outcome=no_default_endpoint");
        return Ok(None);
      }
      Err(error) => {
        return Err(format!(
          "Falha ao consultar a saída de áudio padrão: {error}"
        ));
      }
    };

    let state = unsafe { device.GetState() }.map_err(|error| {
      format!("Falha ao consultar a disponibilidade da saída de áudio: {error}")
    })?;
    if state != DEVICE_STATE_ACTIVE {
      log::info!("AudioOutput query outcome=default_endpoint_inactive");
      return Ok(None);
    }

    let properties = unsafe { device.OpenPropertyStore(STGM_READ) }
      .map_err(|error| format!("Falha ao ler as propriedades da saída de áudio: {error}"))?;
    let name = read_friendly_name(&properties)?;
    let kind = read_form_factor(&properties);

    log::info!("AudioOutput query outcome=active_endpoint kind={kind:?}");

    Ok(Some(AudioOutputDevice {
      name,
      kind,
      available: true,
    }))
  }

  fn read_friendly_name(properties: &IPropertyStore) -> Result<String, String> {
    let mut value = unsafe { properties.GetValue(&PKEY_Device_FriendlyName) }
      .map_err(|error| format!("Falha ao ler o nome da saída de áudio: {error}"))?;
    let name_result = unsafe {
      let metadata = &value.Anonymous.Anonymous;
      if metadata.vt != VT_LPWSTR || metadata.Anonymous.pwszVal.is_null() {
        None
      } else {
        metadata.Anonymous.pwszVal.to_string().ok()
      }
    };
    unsafe { PropVariantClear(&mut value) }
      .map_err(|error| format!("Falha ao liberar as propriedades da saída de áudio: {error}"))?;

    match name_result.filter(|name| !name.trim().is_empty()) {
      Some(name) => Ok(name),
      None => {
        log::warn!("AudioOutput query outcome=endpoint_name_empty");
        Err("O Windows não forneceu um nome amigável para a saída de áudio.".to_string())
      }
    }
  }

  fn read_form_factor(properties: &IPropertyStore) -> AudioOutputKind {
    let Ok(mut value) = (unsafe { properties.GetValue(&PKEY_AudioEndpoint_FormFactor) }) else {
      return AudioOutputKind::Unknown;
    };
    let form_factor = unsafe {
      let metadata = &value.Anonymous.Anonymous;
      (metadata.vt == VT_UI4).then_some(metadata.Anonymous.ulVal as i32)
    };
    let _ = unsafe { PropVariantClear(&mut value) };

    form_factor
      .map(classify_form_factor)
      .unwrap_or(AudioOutputKind::Unknown)
  }

  pub(super) fn classify_form_factor(value: i32) -> AudioOutputKind {
    match value {
      value if value == Headphones.0 || value == Headset.0 => AudioOutputKind::Headphones,
      value if value == Speakers.0 => AudioOutputKind::Speaker,
      _ => AudioOutputKind::Unknown,
    }
  }

  struct ComApartment;

  impl Drop for ComApartment {
    fn drop(&mut self) {
      unsafe { CoUninitialize() };
    }
  }

  #[windows_core::implement(IMMNotificationClient)]
  struct AudioOutputNotifications {
    app: AppHandle,
  }

  impl AudioOutputNotifications {
    fn emit_changed(&self) {
      if let Err(error) = self.app.emit(AUDIO_OUTPUT_CHANGED_EVENT, ()) {
        log::warn!("AudioOutput notification outcome=emit_failed error={error}");
      }
    }
  }

  impl IMMNotificationClient_Impl for AudioOutputNotifications_Impl {
    fn OnDeviceStateChanged(
      &self,
      _device_id: &PCWSTR,
      _new_state: windows::Win32::Media::Audio::DEVICE_STATE,
    ) -> windows::core::Result<()> {
      self.emit_changed();
      Ok(())
    }

    fn OnDeviceAdded(&self, _device_id: &PCWSTR) -> windows::core::Result<()> {
      self.emit_changed();
      Ok(())
    }

    fn OnDeviceRemoved(&self, _device_id: &PCWSTR) -> windows::core::Result<()> {
      self.emit_changed();
      Ok(())
    }

    fn OnDefaultDeviceChanged(
      &self,
      flow: EDataFlow,
      role: ERole,
      _default_device_id: &PCWSTR,
    ) -> windows::core::Result<()> {
      if flow == eRender && role == eMultimedia {
        self.emit_changed();
      }
      Ok(())
    }

    fn OnPropertyValueChanged(
      &self,
      _device_id: &PCWSTR,
      _key: &windows::Win32::Foundation::PROPERTYKEY,
    ) -> windows::core::Result<()> {
      self.emit_changed();
      Ok(())
    }
  }

  pub fn watch(app: AppHandle) {
    let init_result = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
    if let Err(error) = init_result.ok() {
      log::error!("Falha ao inicializar notificações de áudio do Windows: {error}");
      return;
    }
    let _apartment = ComApartment;

    let enumerator: IMMDeviceEnumerator =
      match unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) } {
        Ok(enumerator) => enumerator,
        Err(error) => {
          log::error!("Falha ao iniciar notificações de áudio do Windows: {error}");
          return;
        }
      };
    let callback: IMMNotificationClient = AudioOutputNotifications { app }.into();
    if let Err(error) = unsafe { enumerator.RegisterEndpointNotificationCallback(&callback) } {
      log::error!("Falha ao registrar notificações de áudio do Windows: {error}");
      return;
    }
    log::info!("AudioOutput notification subscription=ready");

    loop {
      thread::park();
    }
  }
}

#[cfg(test)]
mod tests {
  #[cfg(windows)]
  use super::{AudioOutputKind, windows_audio::classify_form_factor};
  #[cfg(windows)]
  use windows::Win32::Media::Audio::{Headphones, Headset, Speakers};

  #[cfg(windows)]
  #[test]
  fn maps_windows_audio_form_factors_to_safe_ui_kinds() {
    assert_eq!(
      classify_form_factor(Headphones.0),
      AudioOutputKind::Headphones
    );
    assert_eq!(classify_form_factor(Headset.0), AudioOutputKind::Headphones);
    assert_eq!(classify_form_factor(Speakers.0), AudioOutputKind::Speaker);
    assert_eq!(classify_form_factor(99), AudioOutputKind::Unknown);
  }

  #[cfg(windows)]
  #[test]
  fn reads_default_output_on_a_dedicated_com_thread_without_logging_its_name() {
    match super::get_default_output() {
      Ok(Some(device)) => {
        assert!(device.available);
        assert!(!device.name.trim().is_empty());
        eprintln!(
          "AudioOutput integration outcome=endpoint_found kind={:?}",
          device.kind
        );
      }
      Ok(None) => eprintln!("AudioOutput integration outcome=no_default_endpoint"),
      Err(error) => panic!("AudioOutput integration query failed: {error}"),
    }
  }

  #[cfg(windows)]
  #[test]
  fn serializes_device_fields_with_the_react_property_names() {
    let value = serde_json::to_value(super::AudioOutputDevice {
      name: "Test endpoint".to_string(),
      kind: super::AudioOutputKind::Unknown,
      available: true,
    })
    .expect("audio endpoint should serialize");

    assert_eq!(value["name"], "Test endpoint");
    assert_eq!(value["kind"], "unknown");
    assert_eq!(value["available"], true);
  }
}
