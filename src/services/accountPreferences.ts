export interface AccountPreferences {
  defaultVolume: number;
  reduceMotion: boolean;
}

export const DEFAULT_ACCOUNT_PREFERENCES: AccountPreferences = {
  defaultVolume: 80,
  reduceMotion: false,
};

const STORAGE_KEY = 'listen.account.preferences';

export function readAccountPreferences(): AccountPreferences {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return DEFAULT_ACCOUNT_PREFERENCES;

  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('defaultVolume' in parsed) ||
    !('reduceMotion' in parsed) ||
    typeof parsed.defaultVolume !== 'number' ||
    !Number.isFinite(parsed.defaultVolume) ||
    parsed.defaultVolume < 0 ||
    parsed.defaultVolume > 100 ||
    typeof parsed.reduceMotion !== 'boolean'
  ) {
    return DEFAULT_ACCOUNT_PREFERENCES;
  }

  return {
    defaultVolume: Math.round(parsed.defaultVolume),
    reduceMotion: parsed.reduceMotion,
  };
}

export function saveAccountPreferences(preferences: AccountPreferences): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
}
