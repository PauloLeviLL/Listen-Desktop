import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

await register('./ts-loader.mjs', import.meta.url);
const { NowPlayingPanel } = await import('../src/components/NowPlayingPanel.tsx');

function track(externalId, title) {
  return {
    provider: 'youtube', externalId, title, artist: 'Radiohead', album: '',
    durationSeconds: 240, artworkUrl: null, streamUrl: '',
  };
}

test('queue UI renders automatic recommendations separately from the manual queue', () => {
  const manual = track('manual-creep', 'Creep');
  const automatic = track('radio-karma', 'Karma Police');
  const html = renderToStaticMarkup(createElement(NowPlayingPanel, {
    panel: 'queue',
    track: manual,
    currentTime: 0,
    isLiked: false,
    queue: [manual],
    automaticQueue: [automatic],
    playlists: [],
    onClose() {},
    onToggleLike() {},
    onAddTrackToPlaylist() {},
    onPlayTrack() {},
    onMoveQueueItem() {},
    onRemoveQueueItem() {},
    onSelectArtist() {},
  }));

  assert.match(html, /Fila manual/);
  assert.match(html, /Rádio da faixa/);
  assert.match(html, /Creep/);
  assert.match(html, /Karma Police/);
});
