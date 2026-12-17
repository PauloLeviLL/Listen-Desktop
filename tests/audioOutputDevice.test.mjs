import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

await register('./ts-loader.mjs', import.meta.url);
const {
  normalizeAudioOutputDevice,
  openBluetoothSettings,
  readDefaultAudioOutput,
  updateAudioOutputDevice,
} = await import('../src/services/audioOutputDevice.ts');

test('no default output device is represented as unavailable', () => {
  assert.equal(normalizeAudioOutputDevice(null), null);
  assert.equal(normalizeAudioOutputDevice({ name: 'Headphones', kind: 'headphones', available: false }), null);
});

test('preserves the friendly name and identifies headphones', () => {
  assert.deepEqual(
    normalizeAudioOutputDevice({ name: 'Headphones (Bluetooth Audio)', kind: 'headphones', available: true }),
    { name: 'Headphones (Bluetooth Audio)', kind: 'headphones', available: true },
  );
});

test('identifies speakers and falls back to generic audio for unknown kinds', () => {
  assert.equal(normalizeAudioOutputDevice({ name: 'Speakers', kind: 'speaker', available: true })?.kind, 'speaker');
  assert.equal(normalizeAudioOutputDevice({ name: 'Display Audio', kind: 'hdmi', available: true })?.kind, 'unknown');
});

test('keeps long friendly names intact for the UI tooltip', () => {
  const name = 'Wireless Headphones with a long device and adapter description';
  assert.equal(normalizeAudioOutputDevice({ name, kind: 'headphones', available: true })?.name, name);
});

test('device updates replace the selected output and disconnect clears it', () => {
  const first = normalizeAudioOutputDevice({ name: 'Speakers', kind: 'speaker', available: true });
  const second = updateAudioOutputDevice(first, { name: 'USB Headset', kind: 'headphones', available: true });

  assert.equal(second?.name, 'USB Headset');
  assert.equal(updateAudioOutputDevice(second, null), null);
});

test('reads the native default output command and tolerates no identified device', async () => {
  const commands = [];
  const device = await readDefaultAudioOutput(async (command) => {
    commands.push(command);
    return { name: 'Living Room Speakers', kind: 'speaker', available: true };
  });

  assert.deepEqual(commands, ['get_default_audio_output']);
  assert.equal(device?.name, 'Living Room Speakers');
});

test('surfaces a failure to open Windows Bluetooth settings', async () => {
  await assert.rejects(
    openBluetoothSettings(async (command) => {
      assert.equal(command, 'open_bluetooth_settings');
      throw new Error('explorer could not start');
    }),
    /explorer could not start/,
  );
});
