import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

await register('./ts-loader.mjs', import.meta.url);
const { getAvatarImageFallbackUrl, getAvatarImageUrl } = await import('../src/utils/avatarUrl.ts');

test('Google profile image sizing suffix is upgraded without changing crop flags', () => {
  assert.equal(
    getAvatarImageUrl('https://lh3.googleusercontent.com/a/profile=s96-c'),
    'https://lh3.googleusercontent.com/a/profile=s512-c',
  );
});

test('Google People photo size query is upgraded while other query parameters are preserved', () => {
  assert.equal(
    getAvatarImageUrl('https://lh3.googleusercontent.com/a/photo.jpg?sz=96&source=oauth'),
    'https://lh3.googleusercontent.com/a/photo.jpg?sz=512&source=oauth',
  );
});

test('bare Google profile photo URLs request a 512 pixel source', () => {
  assert.equal(
    getAvatarImageUrl('https://lh3.googleusercontent.com/a/profile'),
    'https://lh3.googleusercontent.com/a/profile=s512',
  );
});

test('Google square crop flags are preserved while sizing is upgraded', () => {
  assert.equal(
    getAvatarImageUrl('https://lh3.googleusercontent.com/a/profile=w96-h96-c'),
    'https://lh3.googleusercontent.com/a/profile=s512-c',
  );
});

test('Google rectangular image sizing upgrades resolution without forcing a square aspect ratio', () => {
  assert.equal(
    getAvatarImageUrl('https://lh3.googleusercontent.com/a/profile=w200-h100'),
    'https://lh3.googleusercontent.com/a/profile=s512',
  );
});

test('non-Google avatar URLs are preserved exactly', () => {
  const url = 'https://avatars.example.test/profile.png?size=48&token=opaque#photo';
  assert.equal(getAvatarImageUrl(url), url);
});

test('missing avatar URLs remain unavailable for the visual fallback', () => {
  assert.equal(getAvatarImageUrl(null), null);
  assert.equal(getAvatarImageUrl('  '), null);
});

test('a failed Google-sized image retries the original URL before initials are needed', () => {
  const original = 'https://lh3.googleusercontent.com/a/profile=s96-c?source=oauth';
  const requested = getAvatarImageUrl(original);

  assert.equal(requested, 'https://lh3.googleusercontent.com/a/profile=s512-c?source=oauth');
  assert.equal(getAvatarImageFallbackUrl(original, requested), original);
  assert.equal(getAvatarImageFallbackUrl(original, original), null);
});

test('valid HTTPS URLs from other providers remain their own image source', () => {
  const original = 'https://cdn.example.test/avatars/paulo.webp?width=96';
  const requested = getAvatarImageUrl(original);

  assert.equal(requested, original);
  assert.equal(getAvatarImageFallbackUrl(original, requested), null);
});
