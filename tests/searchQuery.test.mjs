import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

await register('./ts-loader.mjs', import.meta.url);
const listenApi = await import('../src/services/listenApi.ts');

test('recordSearchQuery posts the authenticated query to the library searches endpoint', async () => {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
  let request;

  globalThis.window = { localStorage: storage, sessionStorage: storage };
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(null, { status: 204 });
  };

  try {
    listenApi.setStoredToken('search-test-token');
    await listenApi.recordSearchQuery('Radiohead');

    assert.equal(request.url, `${listenApi.API_BASE_URL}/api/library/searches`);
    assert.equal(request.options.method, 'POST');
    assert.equal(request.options.headers['Content-Type'], 'application/json');
    assert.equal(request.options.headers.Authorization, 'Bearer search-test-token');
    assert.deepEqual(JSON.parse(request.options.body), { query: 'Radiohead' });
  } finally {
    listenApi.setStoredToken(null);
    globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  }
});
