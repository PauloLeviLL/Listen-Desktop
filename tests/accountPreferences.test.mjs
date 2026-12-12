import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

await register('./ts-loader.mjs', import.meta.url);
const { DEFAULT_ACCOUNT_PREFERENCES, readAccountPreferences, saveAccountPreferences } =
  await import('../src/services/accountPreferences.ts');

const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  },
};

test('preferences use defaults when storage is empty or invalid', () => {
  assert.deepEqual(readAccountPreferences(), DEFAULT_ACCOUNT_PREFERENCES);

  storage.set('listen.account.preferences', JSON.stringify({
    defaultVolume: 101,
    reduceMotion: true,
  }));
  assert.deepEqual(readAccountPreferences(), DEFAULT_ACCOUNT_PREFERENCES);
});

test('preferences persist and restore valid values', () => {
  const preferences = { defaultVolume: 42, reduceMotion: true };
  saveAccountPreferences(preferences);

  assert.deepEqual(readAccountPreferences(), preferences);
});
