import { useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  readDefaultAudioOutput,
  updateAudioOutputDevice,
  type AudioOutputDevice,
} from '../services/audioOutputDevice.ts';
import { isTauriRuntime } from '../services/mediaStorage.ts';

export function useAudioOutputDevice(): AudioOutputDevice | null {
  const [device, setDevice] = useState<AudioOutputDevice | null>(null);
  const requestVersion = useRef(0);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    console.info(`[AudioOutput] React state=${device ? `available kind=${device.kind}` : 'unavailable'}`);
  }, [device]);

  useEffect(() => {
    if (!isTauriRuntime()) return;

    let disposed = false;
    let unlistenDevice: (() => void) | undefined;
    let unlistenFocus: (() => void) | undefined;

    const refresh = async () => {
      const version = ++requestVersion.current;
      try {
        const next = await readDefaultAudioOutput();
        if (disposed || version !== requestVersion.current) return;
        console.info(`[AudioOutput] command outcome=${next ? `endpoint_found kind=${next.kind}` : 'no_endpoint'}`);
        setDevice((current) => updateAudioOutputDevice(current, next));
      } catch (error) {
        if (import.meta.env.DEV) {
          console.warn('[AudioOutput] command outcome=failed; retaining last known endpoint.', error);
        }
      }
    };

    void listen('audio-output-changed', () => {
      if (import.meta.env.DEV) console.info('[AudioOutput] event received=audio-output-changed');
      void refresh();
    }).then((unlisten) => {
      if (disposed) {
        unlisten();
        return;
      }
      unlistenDevice = unlisten;
      if (import.meta.env.DEV) console.info('[AudioOutput] event subscription=ready');
      void refresh();
    }).catch((error: unknown) => {
      if (import.meta.env.DEV) console.warn('[AudioOutput] event subscription=failed', error);
      void refresh();
    });

    void getCurrentWindow().onFocusChanged(({ payload }) => {
      if (payload) {
        if (import.meta.env.DEV) console.info('[AudioOutput] window focus=returned');
        void refresh();
      }
    }).then((unlisten) => {
      if (disposed) {
        unlisten();
        return;
      }
      unlistenFocus = unlisten;
    }).catch((error: unknown) => {
      if (import.meta.env.DEV) console.warn('[AudioOutput] focus subscription=failed', error);
    });

    return () => {
      disposed = true;
      unlistenDevice?.();
      unlistenFocus?.();
    };
  }, []);

  return device;
}
