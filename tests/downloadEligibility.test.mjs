import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

await register('./ts-loader.mjs', import.meta.url);
const { resolveDownloadEligibility } = await import('../src/services/offlineDownloads.ts');

const base = { provider: 'youtube', externalId: 'dQw4w9WgXcQ' };

test('downloadAvailable=true libera download mesmo com modality YOUTUBE EMBED', () => {
  const result = resolveDownloadEligibility({
    ...base,
    available: true,
    modality: 'YOUTUBE EMBED',
    downloadAvailable: true,
    downloadReason: null,
  });
  assert.equal(result.eligible, true);
  assert.equal(result.reason, null);
});

test('downloadAvailable=false bloqueia e usa downloadReason da API', () => {
  const result = resolveDownloadEligibility({
    ...base,
    available: false,
    modality: 'UNAVAILABLE',
    downloadAvailable: false,
    downloadReason: 'A fonte atual não possui autorização offline confirmada.',
  });
  assert.equal(result.eligible, false);
  assert.equal(
    result.reason,
    'A fonte atual não possui autorização offline confirmada.',
  );
});

test('downloadAvailable=false sem downloadReason cai para reason/fallback', () => {
  const comReason = resolveDownloadEligibility({
    ...base,
    available: false,
    modality: 'UNAVAILABLE',
    reason: 'motivo legado',
    downloadAvailable: false,
    downloadReason: null,
  });
  assert.equal(comReason.eligible, false);
  assert.equal(comReason.reason, 'motivo legado');

  const semMotivo = resolveDownloadEligibility({
    ...base,
    available: false,
    modality: 'UNAVAILABLE',
    downloadAvailable: false,
  });
  assert.equal(semMotivo.eligible, false);
  assert.ok(semMotivo.reason && semMotivo.reason.length > 0);
});

test('retrocompatibilidade: sem downloadAvailable, EMBED disponível é elegível', () => {
  const result = resolveDownloadEligibility({
    ...base,
    available: true,
    modality: 'YOUTUBE EMBED',
  });
  assert.equal(result.eligible, true);
});

test('retrocompatibilidade: sem downloadAvailable, LICENSED STREAM é elegível', () => {
  const result = resolveDownloadEligibility({
    ...base,
    available: true,
    modality: 'LICENSED STREAM',
  });
  assert.equal(result.eligible, true);
});

test('retrocompatibilidade: sem downloadAvailable, UNAVAILABLE não é elegível', () => {
  const result = resolveDownloadEligibility({
    ...base,
    available: false,
    modality: 'UNAVAILABLE',
    reason: 'indisponível',
  });
  assert.equal(result.eligible, false);
  assert.equal(result.reason, 'indisponível');
});

test('availability nula não é elegível', () => {
  const result = resolveDownloadEligibility(null);
  assert.equal(result.eligible, false);
  assert.ok(result.reason && result.reason.length > 0);
});
