import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

await register('./ts-loader.mjs', import.meta.url);
const themeUtils = await import('../src/utils/albumArtworkTheme.ts');

test('vibrant selection favors vivid colors with meaningful representation', () => {
  const color = themeUtils.selectVibrantColor([
    { red: 95, green: 32, blue: 32, population: 100 },
    { red: 117, green: 48, blue: 48, population: 1000 },
  ]);
  assert.ok(color);
  const selected = themeUtils.getOklchColor(color);
  const representative = themeUtils.getOklchColor('#753030');
  assert.ok(Math.abs(selected.hue - representative.hue) < 5);
  assert.ok(selected.chroma < representative.chroma);
});

test('chroma preference rewards vivid midrange colors and penalizes excessive saturation', () => {
  const moderateScore = themeUtils.scoreChromaVibrancy(0.16);
  assert.ok(moderateScore > themeUtils.scoreChromaVibrancy(0.06));
  assert.ok(moderateScore > themeUtils.scoreChromaVibrancy(0.31));

  const selected = themeUtils.selectVibrantColor([
    { red: 153, green: 51, blue: 51, population: 1000 },
    { red: 192, green: 32, blue: 32, population: 1000 },
  ]);
  assert.ok(selected);
  assert.ok(Math.abs(themeUtils.getOklchColor(selected).hue - themeUtils.getOklchColor('#993333').hue) < 5);
});

test('final selected color reduces chroma while preserving the source hue', () => {
  const source = '#c02020';
  const selected = themeUtils.selectVibrantColor([{ red: 192, green: 32, blue: 32, population: 1000 }]);
  assert.ok(selected);
  const sourceOklch = themeUtils.getOklchColor(source);
  const selectedOklch = themeUtils.getOklchColor(selected);
  assert.ok(selectedOklch.chroma < sourceOklch.chroma);
  assert.ok(selectedOklch.chroma > sourceOklch.chroma * 0.75);
  assert.ok(Math.abs(selectedOklch.hue - sourceOklch.hue) < 5);
});

test('selection discards achromatic, excessively dark, excessively light, and insignificant colors', () => {
  const color = themeUtils.selectVibrantColor([
    { red: 120, green: 118, blue: 117, population: 1000 },
    { red: 3, green: 5, blue: 80, population: 1000 },
    { red: 250, green: 5, blue: 20, population: 1000 },
    { red: 20, green: 40, blue: 180, population: 1 },
  ]);
  assert.equal(color, null);
});

test('color candidates with nearly identical perceptual colors are deduplicated', () => {
  const color = themeUtils.selectVibrantColor([
    { red: 95, green: 32, blue: 32, population: 800 },
    { red: 97, green: 33, blue: 33, population: 700 },
  ]);
  assert.equal(color, '#450b12');
});

test('derived middle color and tonal accent match the requested transformations', () => {
  const theme = themeUtils.createAlbumArtworkTheme('#5f2020');
  assert.equal(theme.middle, '#391714');
  const baseHue = themeUtils.getOklchColor(theme.base).hue;
  const accentHue = themeUtils.getOklchColor(theme.lyricsAccent).hue;
  assert.ok(Math.abs(baseHue - accentHue) > 10 && Math.abs(baseHue - accentHue) < 25);
  assert.ok(themeUtils.getOklchColor(theme.lyricsAccent).chroma < themeUtils.getOklchColor('#65000b').chroma);
});

test('lyrics text meets WCAG AA contrast throughout the gradient', () => {
  const theme = themeUtils.createAlbumArtworkTheme('#5f2020');
  assert.equal(theme.lyricsText, '#ffffff');
  assert.ok(themeUtils.getMinimumLyricsGradientContrast(theme.lyricsText, theme.base, theme.middle) >= 4.5);
});

test('lyrics text keeps WCAG AA contrast over the derived card color', () => {
  for (const base of ['#5f2020', '#0040d0', '#153b2c', '#171717', '#773d18']) {
    const theme = themeUtils.createAlbumArtworkTheme(base);
    assert.ok(themeUtils.getContrastRatio(theme.lyricsText, theme.lyricsAccent) >= 4.5);
  }
});

test('lyrics card style uses its dynamic tonal accent and changes with the artwork theme', () => {
  const redTheme = themeUtils.createAlbumArtworkTheme('#5f2020');
  const blueTheme = themeUtils.createAlbumArtworkTheme('#0040d0');
  const redCard = themeUtils.getLyricsCardStyle(redTheme);
  const blueCard = themeUtils.getLyricsCardStyle(blueTheme);

  assert.deepEqual(redCard, { backgroundColor: redTheme.lyricsAccent, color: redTheme.lyricsText });
  assert.deepEqual(blueCard, { backgroundColor: blueTheme.lyricsAccent, color: blueTheme.lyricsText });
  assert.notEqual(redCard.backgroundColor, blueCard.backgroundColor);
});

test('missing or unusable artwork uses the neutral fallback theme', () => {
  assert.deepEqual(themeUtils.createAlbumArtworkTheme(null), themeUtils.DEFAULT_ALBUM_ARTWORK_THEME);
  assert.equal(themeUtils.selectVibrantColor([]), null);
});

test('request guard ignores results from replaced artwork requests', () => {
  const guard = new themeUtils.AlbumArtworkThemeRequestGuard();
  const oldRequest = guard.start();
  const currentRequest = guard.start();
  assert.equal(guard.isCurrent(oldRequest), false);
  assert.equal(guard.isCurrent(currentRequest), true);
  guard.cancel(currentRequest);
  assert.equal(guard.isCurrent(currentRequest), false);
});

test('lyrics gradient keeps color stops fixed at 0%, 50%, and 100%', () => {
  const theme = themeUtils.createAlbumArtworkTheme('#5f2020');
  assert.equal(
    themeUtils.getLyricsPanelGradient(theme),
    'linear-gradient(to bottom, #5f2020 0%, #391714 50%, #000000 100%)',
  );
});

test('In My Life reference color transforms to the target base, middle, lyrics card, and neutral player surface', () => {
  // The project does not include this track artwork; use the reported current representative color as sample input.
  const base = themeUtils.selectVibrantColor([{ red: 148, green: 84, blue: 47, population: 1000 }]);
  assert.equal(base, '#6d3214');
  assert.deepEqual(themeUtils.createAlbumArtworkTheme(base), {
    base: '#6d3214',
    middle: '#422311',
    lyricsAccent: '#640000',
    lyricsText: '#ffffff',
    playerBackground: '#121212',
  });
});

test('transformed palettes remain bounded, distinct by artwork, and deterministic', () => {
  const palettes = [
    [{ red: 148, green: 84, blue: 47, population: 1000 }],
    [{ red: 26, green: 74, blue: 129, population: 1000 }],
    [{ red: 35, green: 92, blue: 53, population: 1000 }],
  ];
  const themes = palettes.map((palette) => {
    const first = themeUtils.selectVibrantColor(palette);
    const second = themeUtils.selectVibrantColor(palette);
    assert.equal(first, second);
    assert.ok(first);
    const metrics = themeUtils.getOklchColor(first);
    assert.ok(metrics.lightness > 0.2 && metrics.lightness < 0.62);
    assert.ok(metrics.chroma < 0.25);
    return themeUtils.createAlbumArtworkTheme(first);
  });
  assert.equal(new Set(themes.map((theme) => theme.base)).size, themes.length);
  assert.equal(new Set(themes.map((theme) => theme.middle)).size, themes.length);
  assert.equal(new Set(themes.map((theme) => theme.lyricsAccent)).size, themes.length);
  assert.ok(themes.every((theme) => theme.playerBackground === '#121212'));
  assert.ok(themes.every((theme) => theme.lyricsText === '#ffffff'));
});

test('palette sampling keeps representative opaque colors and ignores transparent pixels', () => {
  const samples = themeUtils.extractArtworkColorSamples(new Uint8ClampedArray([
    95, 32, 32, 255,
    95, 32, 32, 255,
    0, 0, 255, 0,
  ]));
  assert.deepEqual(samples, [{ red: 95, green: 32, blue: 32, population: 2, totalPopulation: 2 }]);
});
