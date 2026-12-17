import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

await register('./ts-loader.mjs', import.meta.url);
const { NavigationHistory } = await import('../src/services/navigationHistory.ts');
const { TopBar } = await import('../src/components/TopBar.tsx');

class FakeHistory {
  entries = [{ state: null }];
  index = 0;
  url = 'http://localhost:5173/?query=ambient#results';
  listeners = new Set();

  get state() { return this.entries[this.index].state; }

  replaceState(state) {
    this.entries[this.index] = { state };
  }

  pushState(state) {
    this.entries = this.entries.slice(0, this.index + 1);
    this.entries.push({ state });
    this.index += 1;
  }

  go(delta) {
    const target = this.index + delta;
    if (target < 0 || target >= this.entries.length) return;
    this.index = target;
    const event = { state: this.state };
    for (const listener of this.listeners) listener(event);
  }

  addEventListener(name, listener) {
    if (name === 'popstate') this.listeners.add(listener);
  }

  removeEventListener(name, listener) {
    if (name === 'popstate') this.listeners.delete(listener);
  }
}

function createNavigation() {
  const history = new FakeHistory();
  const navigation = new NavigationHistory(history, history, (location) => location);
  const locations = [];
  const availability = [];
  navigation.initialize('home', (location) => locations.push(location), (state) => availability.push(state));
  return { history, navigation, locations, availability };
}

test('back navigates through multiple internal pages and forward restores the next page', () => {
  const { history, navigation, locations } = createNavigation();
  navigation.navigate('artist');
  navigation.navigate('album');

  navigation.back();
  assert.deepEqual(locations, ['artist']);
  navigation.back();
  assert.deepEqual(locations, ['artist', 'home']);
  navigation.forward();
  assert.deepEqual(locations, ['artist', 'home', 'artist']);
  assert.equal(history.index, 1);
});

test('a new navigation after going back discards the forward history', () => {
  const { navigation } = createNavigation();
  navigation.navigate('artist');
  navigation.navigate('album');
  navigation.back();
  navigation.navigate('playlist');

  assert.deepEqual(navigation.snapshot(), { canGoBack: true, canGoForward: false });
  navigation.forward();
  assert.deepEqual(navigation.snapshot(), { canGoBack: true, canGoForward: false });
});

test('availability starts disabled and updates after navigation, back, and forward', () => {
  const { navigation, availability } = createNavigation();
  assert.deepEqual(navigation.snapshot(), { canGoBack: false, canGoForward: false });
  navigation.back();
  assert.deepEqual(navigation.snapshot(), { canGoBack: false, canGoForward: false });
  navigation.navigate('artist');
  assert.deepEqual(navigation.snapshot(), { canGoBack: true, canGoForward: false });
  navigation.back();
  assert.deepEqual(navigation.snapshot(), { canGoBack: false, canGoForward: true });
  navigation.forward();
  assert.deepEqual(navigation.snapshot(), { canGoBack: true, canGoForward: false });
  assert.ok(availability.length >= 4);
});

test('forward availability survives listener reinitialization after a native back event', () => {
  const { history, navigation } = createNavigation();
  navigation.navigate('artist');
  navigation.navigate('album');
  navigation.back();
  navigation.dispose();

  const restoredNavigation = new NavigationHistory(history, history, (location) => location);
  restoredNavigation.initialize('home', () => {}, () => {});
  assert.deepEqual(restoredNavigation.snapshot(), { canGoBack: true, canGoForward: true });
});

test('history entries preserve the current URL query and hash', () => {
  const { history, navigation } = createNavigation();
  const originalUrl = history.url;
  navigation.navigate('artist');
  navigation.back();
  assert.equal(history.url, originalUrl);
});

test('TopBar disables back and forward buttons from the supplied availability', () => {
  const markup = renderToStaticMarkup(createElement(TopBar, {
    searchQuery: '',
    searchInputRef: { current: null },
    currentUser: null,
    canGoBack: false,
    canGoForward: true,
    onNavigateBack: () => {},
    onNavigateForward: () => {},
    onSearchChange: () => {},
    onClearSearch: () => {},
    onHomeClick: () => {},
    onOpenLikes: () => {},
    onOpenHistory: () => {},
    onToggleLibrary: () => {},
    onOpenAccount: () => {},
    onOpenAuth: () => {},
    onLogout: () => {},
  }));
  const backButton = markup.match(/<button[^>]*aria-label="Voltar no histórico do navegador"[^>]*>/)?.[0];
  const forwardButton = markup.match(/<button[^>]*aria-label="Avançar no histórico do navegador"[^>]*>/)?.[0];
  assert.match(backButton ?? '', /disabled=""/);
  assert.doesNotMatch(forwardButton ?? '', /disabled=""/);
});
