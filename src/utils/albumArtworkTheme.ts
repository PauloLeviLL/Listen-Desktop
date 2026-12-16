export interface AlbumArtworkTheme {
  base: string;
  middle: string;
  lyricsAccent: string;
  lyricsText: string;
  playerBackground: string;
}

export interface ArtworkColorSample {
  red: number;
  green: number;
  blue: number;
  population: number;
  totalPopulation?: number;
}

export const DEFAULT_ALBUM_ARTWORK_THEME: AlbumArtworkTheme = {
  base: '#1f2933',
  middle: '#12171d',
  lyricsAccent: '#26323e',
  lyricsText: '#ffffff',
  playerBackground: '#121212',
};

const TARGET_VIBRANT_CHROMA = 0.16;
const VIBRANT_CHROMA_RANGE = 0.18;
const SELECTED_BASE_LIGHTNESS_SCALE = 0.762;
const SELECTED_BASE_CHROMA_SCALE = 0.944;
const SELECTED_BASE_HUE_SHIFT_DEGREES = -4.18;
const MIDDLE_LIGHTNESS_SCALE = 0.74972;
const MIDDLE_CHROMA_SCALE = 0.592;
const MIDDLE_HUE_SHIFT_DEGREES = 4.4146;
const ACCENT_HUE_SHIFT_DEGREES = -20;
const ACCENT_LIGHTNESS_SCALE = 0.775;
const ACCENT_SATURATION_SCALE = 1.5;
const MAXIMUM_ACCENT_SATURATION = 1;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function srgbToLinear(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(value: number): number {
  const normalized = value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
  return clamp(Math.round(normalized * 255), 0, 255);
}

function rgbToOklab({ red, green, blue }: ArtworkColorSample): [number, number, number] {
  const r = srgbToLinear(red);
  const g = srgbToLinear(green);
  const b = srgbToLinear(blue);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklchToLinearRgb(lightness: number, chroma: number, hue: number): [number, number, number] {
  const radians = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(radians);
  const b = chroma * Math.sin(radians);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function oklchToHex(lightness: number, chroma: number, hue: number): string {
  let linearRgb = oklchToLinearRgb(lightness, chroma, hue);
  for (let attempt = 0; attempt < 12 && linearRgb.some((channel) => channel < 0 || channel > 1); attempt += 1) {
    chroma *= 0.82;
    linearRgb = oklchToLinearRgb(lightness, chroma, hue);
  }
  return rgbToHex(linearRgb.map(linearToSrgb) as [number, number, number]);
}

function rgbToHex([red, green, blue]: [number, number, number]): string {
  return `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function getOklchColor(hex: string): { lightness: number; chroma: number; hue: number } {
  const [red, green, blue] = hexToRgb(hex);
  const [lightness, a, b] = rgbToOklab({ red, green, blue, population: 1 });
  return {
    lightness,
    chroma: Math.hypot(a, b),
    hue: (Math.atan2(b, a) * 180) / Math.PI,
  };
}

export function scoreChromaVibrancy(chroma: number): number {
  const distance = (chroma - TARGET_VIBRANT_CHROMA) / VIBRANT_CHROMA_RANGE;
  return clamp(1 - distance * distance, 0, 1);
}

export function getRelativeLuminance(rgb: [number, number, number]): number {
  const [red, green, blue] = rgb.map(srgbToLinear);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function getContrastRatio(foreground: string, background: string): number {
  const foregroundLuminance = getRelativeLuminance(hexToRgb(foreground));
  const backgroundLuminance = getRelativeLuminance(hexToRgb(background));
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

export function selectVibrantColor(samples: ArtworkColorSample[]): string | null {
  const totalPopulation = Math.max(
    samples.reduce((total, sample) => total + sample.population, 0),
    ...samples.map((sample) => sample.totalPopulation ?? 0),
  );
  const minimumPopulation = Math.max(2, Math.floor(totalPopulation * 0.003));
  const candidates = samples
    .filter((sample) => sample.population >= minimumPopulation)
    .map((sample) => {
      const [lightness, a, b] = rgbToOklab(sample);
      const chroma = Math.hypot(a, b);
      const hue = (Math.atan2(b, a) * 180) / Math.PI;
      return { sample, lightness, chroma, hue };
    })
    .filter(({ sample, lightness, chroma }) =>
      chroma >= 0.055
      && lightness >= 0.25
      && lightness <= 0.8
      && getRelativeLuminance([sample.red, sample.green, sample.blue]) <= 0.17,
    )
    .sort((left, right) => right.sample.population - left.sample.population);

  const distinct: typeof candidates = [];
  for (const candidate of candidates) {
    const [candidateL, candidateA, candidateB] = rgbToOklab(candidate.sample);
    const isSimilar = distinct.some((selected) => {
      const [selectedL, selectedA, selectedB] = rgbToOklab(selected.sample);
      return Math.hypot(candidateL - selectedL, candidateA - selectedA, candidateB - selectedB) < 0.045;
    });
    if (!isSimilar) distinct.push(candidate);
  }

  if (distinct.length === 0) return null;
  const ranked = distinct.map((candidate) => {
    const vibrancy = scoreChromaVibrancy(candidate.chroma);
    const representativity = candidate.sample.population / Math.max(1, totalPopulation);
    const lightnessFit = clamp(1 - Math.abs(candidate.lightness - 0.48) / 0.48, 0, 1);
    return { candidate, score: 0.7 * vibrancy + 0.2 * representativity + 0.1 * lightnessFit };
  });
  const selected = ranked.reduce((best, current) => current.score > best.score ? current : best).candidate;
  return oklchToHex(
    selected.lightness * SELECTED_BASE_LIGHTNESS_SCALE,
    selected.chroma * SELECTED_BASE_CHROMA_SCALE,
    selected.hue + SELECTED_BASE_HUE_SHIFT_DEGREES,
  );
}

function rgbToHsl([red, green, blue]: [number, number, number]): [number, number, number] {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2;
  let hue = 0;
  let saturation = 0;

  if (delta > 0) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1));
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  return [hue, saturation, lightness];
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const section = hue / 60;
  const secondary = chroma * (1 - Math.abs((section % 2) - 1));
  let rgb: [number, number, number];
  if (section < 1) rgb = [chroma, secondary, 0];
  else if (section < 2) rgb = [secondary, chroma, 0];
  else if (section < 3) rgb = [0, chroma, secondary];
  else if (section < 4) rgb = [0, secondary, chroma];
  else if (section < 5) rgb = [secondary, 0, chroma];
  else rgb = [chroma, 0, secondary];
  const offset = lightness - chroma / 2;
  return rgbToHex(rgb.map((channel) => Math.round((channel + offset) * 255)) as [number, number, number]);
}

function gradientBackgroundAt(themeBase: string, themeMiddle: string, position: number): string {
  const base = hexToRgb(themeBase);
  const middle = hexToRgb(themeMiddle);
  const black: [number, number, number] = [0, 0, 0];
  const from = position <= 0.5 ? base : middle;
  const to = position <= 0.5 ? middle : black;
  const localPosition = position <= 0.5 ? position * 2 : (position - 0.5) * 2;
  return rgbToHex(from.map((channel, index) =>
    Math.round(channel + (to[index] - channel) * localPosition),
  ) as [number, number, number]);
}

export function getMinimumLyricsGradientContrast(
  foreground: string,
  base: string,
  middle: string,
): number {
  let minimum = Number.POSITIVE_INFINITY;
  for (let step = 0; step <= 20; step += 1) {
    minimum = Math.min(
      minimum,
      getContrastRatio(foreground, gradientBackgroundAt(base, middle, step / 20)),
    );
  }
  return minimum;
}

export function createAlbumArtworkTheme(base: string | null): AlbumArtworkTheme {
  if (!base) return DEFAULT_ALBUM_ARTWORK_THEME;
  const [red, green, blue] = hexToRgb(base);
  const [lightness, a, b] = rgbToOklab({ red, green, blue, population: 1 });
  const chroma = Math.hypot(a, b);
  const hue = (Math.atan2(b, a) * 180) / Math.PI;
  const middle = oklchToHex(
    lightness * MIDDLE_LIGHTNESS_SCALE,
    chroma * MIDDLE_CHROMA_SCALE,
    hue + MIDDLE_HUE_SHIFT_DEGREES,
  );
  const [hslHue, hslSaturation, hslLightness] = rgbToHsl([red, green, blue]);
  const accentSaturation = Math.min(hslSaturation * ACCENT_SATURATION_SCALE, MAXIMUM_ACCENT_SATURATION);
  const lyricsAccent = hslToHex(
    (hslHue + ACCENT_HUE_SHIFT_DEGREES + 360) % 360,
    accentSaturation,
    hslLightness * ACCENT_LIGHTNESS_SCALE,
  );
  return {
    base,
    middle,
    lyricsAccent,
    lyricsText: '#ffffff',
    playerBackground: '#121212',
  };
}

export function getLyricsPanelGradient(theme: AlbumArtworkTheme): string {
  return `linear-gradient(to bottom, ${theme.base} 0%, ${theme.middle} 50%, #000000 100%)`;
}

export function getLyricsCardStyle(theme: AlbumArtworkTheme) {
  return { backgroundColor: theme.lyricsAccent, color: theme.lyricsText };
}

export function extractArtworkColorSamples(pixels: Uint8ClampedArray): ArtworkColorSample[] {
  const buckets = new Map<number, { red: number; green: number; blue: number; population: number }>();
  let opaquePixels = 0;
  for (let index = 0; index + 3 < pixels.length; index += 4) {
    if (pixels[index + 3] < 200) continue;
    opaquePixels += 1;
    const red = pixels[index];
    const green = pixels[index + 1];
    const blue = pixels[index + 2];
    const bucketKey = ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
    const bucket = buckets.get(bucketKey) ?? { red: 0, green: 0, blue: 0, population: 0 };
    bucket.red += red;
    bucket.green += green;
    bucket.blue += blue;
    bucket.population += 1;
    buckets.set(bucketKey, bucket);
  }

  const minimumPopulation = Math.max(2, Math.floor(opaquePixels * 0.003));
  const candidates = [...buckets.values()]
    .filter(({ population }) => population >= minimumPopulation)
    .sort((left, right) => right.population - left.population)
    .slice(0, 48)
    .map(({ red, green, blue, population }) => ({
      red: Math.round(red / population),
      green: Math.round(green / population),
      blue: Math.round(blue / population),
      population,
      totalPopulation: opaquePixels,
    }));
  const distinct: ArtworkColorSample[] = [];
  for (const candidate of candidates) {
    const [candidateL, candidateA, candidateB] = rgbToOklab(candidate);
    const isSimilar = distinct.some((selected) => {
      const [selectedL, selectedA, selectedB] = rgbToOklab(selected);
      return Math.hypot(candidateL - selectedL, candidateA - selectedA, candidateB - selectedB) < 0.045;
    });
    if (!isSimilar) distinct.push(candidate);
    if (distinct.length === 12) break;
  }
  return distinct;
}

export class AlbumArtworkThemeRequestGuard {
  private version = 0;

  start(): number {
    this.version += 1;
    return this.version;
  }

  isCurrent(version: number): boolean {
    return this.version === version;
  }

  cancel(version: number): void {
    if (this.isCurrent(version)) this.version += 1;
  }
}
