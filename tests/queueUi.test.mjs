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

test('queue UI shows loading indicator while fetching and removes it after loaded', () => {
  const current = track('manual-creep', 'Creep');
  const baseProps = {
    panel: 'queue',
    track: current,
    currentTime: 0,
    isLiked: false,
    queue: [],
    playlists: [],
    onClose() {},
    onToggleLike() {},
    onAddTrackToPlaylist() {},
    onPlayTrack() {},
    onMoveQueueItem() {},
    onRemoveQueueItem() {},
    onSelectArtist() {},
  };

  const loadingHtml = renderToStaticMarkup(createElement(NowPlayingPanel, {
    ...baseProps,
    automaticQueue: [],
    trackRadioState: { status: 'loading', seedKey: 'youtube:manual-creep' },
  }));
  assert.match(loadingHtml, /Buscando…/);
  assert.match(loadingHtml, /Carregando recomendações/);
  assert.doesNotMatch(loadingHtml, /Nenhuma faixa na fila/);

  const loadedHtml = renderToStaticMarkup(createElement(NowPlayingPanel, {
    ...baseProps,
    automaticQueue: [track('radio-karma', 'Karma Police')],
    trackRadioState: { status: 'loaded', seedKey: 'youtube:manual-creep' },
  }));
  assert.doesNotMatch(loadedHtml, /Buscando…/);
  assert.match(loadedHtml, /Karma Police/);
});

test('queue UI shows temporary error and empty states for Track Radio', () => {
  const current = track('manual-creep', 'Creep');
  const baseProps = {
    panel: 'queue',
    track: current,
    currentTime: 0,
    isLiked: false,
    queue: [],
    automaticQueue: [],
    playlists: [],
    onClose() {},
    onToggleLike() {},
    onAddTrackToPlaylist() {},
    onPlayTrack() {},
    onMoveQueueItem() {},
    onRemoveQueueItem() {},
    onSelectArtist() {},
  };

  const errorHtml = renderToStaticMarkup(createElement(NowPlayingPanel, {
    ...baseProps,
    trackRadioState: { status: 'error', seedKey: 'youtube:manual-creep' },
    onRetryTrackRadio() {},
  }));
  assert.match(errorHtml, /Falha temporária ao carregar recomendações/);
  assert.match(errorHtml, /Tentar novamente/);

  const emptyHtml = renderToStaticMarkup(createElement(NowPlayingPanel, {
    ...baseProps,
    trackRadioState: { status: 'empty', seedKey: 'youtube:manual-creep' },
  }));
  assert.match(emptyHtml, /Nenhuma nova recomendação disponível para esta faixa/);
});
