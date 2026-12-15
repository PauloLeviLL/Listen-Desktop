import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

await register('./ts-loader.mjs', import.meta.url);
const { getPublicProfileColor, PUBLIC_PROFILE_COLORS } = await import('../src/utils/publicProfileColor.ts');

test('a username always maps to the same profile color, regardless of case or surrounding spaces', () => {
  assert.equal(getPublicProfileColor('ListenFan'), getPublicProfileColor('listenfan'));
  assert.equal(getPublicProfileColor(' ListenFan '), getPublicProfileColor('listenfan'));
});

test('profile colors always come from the curated accessible palette', () => {
  assert.equal(PUBLIC_PROFILE_COLORS.length, 8);
  for (const username of ['violet', 'blue-user', 'turquoise', 'rosa', 'amber', 'coral', 'green', 'lilac', '🎧-listen']) {
    assert.ok(PUBLIC_PROFILE_COLORS.includes(getPublicProfileColor(username)));
  }
});

test('different usernames can receive different profile colors', () => {
  assert.notEqual(getPublicProfileColor('alice'), getPublicProfileColor('bob'));
});

test('profile color selection does not depend on Math.random or mutable random state', () => {
  const expected = getPublicProfileColor('steady-profile');
  const randomDescriptor = Object.getOwnPropertyDescriptor(Math, 'random');
  try {
    Object.defineProperty(Math, 'random', { configurable: true, value: () => { throw new Error('randomness must not be used'); } });
    assert.equal(getPublicProfileColor('steady-profile'), expected);
  } finally {
    if (randomDescriptor) Object.defineProperty(Math, 'random', randomDescriptor);
  }
});
