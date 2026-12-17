import { invoke } from '@tauri-apps/api/core';

export type AudioOutputKind = 'headphones' | 'speaker' | 'unknown';

export interface AudioOutputDevice {
  name: string;
  kind: AudioOutputKind;
  available: true;
}

type NativeCommand = (command: string) => Promise<unknown>;

export function normalizeAudioOutputDevice(value: unknown): AudioOutputDevice | null {
  if (!value || typeof value !== 'object') return null;

  const device = value as Record<string, unknown>;
  if (device.available !== true || typeof device.name !== 'string' || !device.name.trim()) {
    return null;
  }

  const kind: AudioOutputKind = device.kind === 'headphones' || device.kind === 'speaker'
    ? device.kind
    : 'unknown';

  return { name: device.name, kind, available: true };
}

export function updateAudioOutputDevice(
  _current: AudioOutputDevice | null,
  next: unknown,
): AudioOutputDevice | null {
  return normalizeAudioOutputDevice(next);
}

export async function readDefaultAudioOutput(command: NativeCommand = invoke): Promise<AudioOutputDevice | null> {
  return normalizeAudioOutputDevice(await command('get_default_audio_output'));
}

export async function openBluetoothSettings(command: NativeCommand = invoke): Promise<void> {
  await command('open_bluetooth_settings');
}
