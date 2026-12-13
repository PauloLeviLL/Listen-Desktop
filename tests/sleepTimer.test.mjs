import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./ts-loader.mjs', import.meta.url);
const { remainingMs } = await import('../src/services/sleepTimer.ts');

test('tempo restante nunca é negativo', () => {
  assert.equal(remainingMs(5000, 1000), 4000);
  assert.equal(remainingMs(1000, 5000), 0);
});
