const configuredValue = (import.meta as ImportMeta & {
  env?: { VITE_TRACK_RADIO_ENABLED?: string };
}).env?.VITE_TRACK_RADIO_ENABLED;

// Enabled in production builds; set VITE_TRACK_RADIO_ENABLED=false to disable.
const disabledValues = new Set(['false', '0', 'off', 'no']);
export function isTrackRadioEnabled(value: string | undefined): boolean {
  return !disabledValues.has((value ?? '').trim().toLowerCase());
}

export const TRACK_RADIO_ENABLED = isTrackRadioEnabled(configuredValue);
