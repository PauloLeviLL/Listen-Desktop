import { useEffect, useRef } from 'react';
import type { ActionDispatch } from 'react';
import type { Track } from '../data.ts';
import type { PlayerAction, PlayerState } from '../player.ts';

interface UseAudioEngineOptions {
  player: PlayerState;
  track: Track;
  volume: number;
  muted: boolean;
  dispatch: ActionDispatch<[action: PlayerAction]>;
  onDurationResolved?: (trackId: string, duration: number) => void;
}

export function useAudioEngine({
  player,
  track,
  volume,
  muted,
  dispatch,
  onDurationResolved,
}: UseAudioEngineOptions) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSeekRef = useRef<number>(player.time);
  const latestTimeRef = useRef<number>(player.time);
  const trackIdRef = useRef<string>(track.id);
  const onDurationRef = useRef(onDurationResolved);

  const audioUrl = track.audioUrl;

  useEffect(() => {
    latestTimeRef.current = player.time;
  }, [player.time]);

  useEffect(() => {
    trackIdRef.current = track.id;
    onDurationRef.current = onDurationResolved;
  }, [track.id, onDurationResolved]);

  // Instancia o elemento de áudio uma única vez
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audioRef.current = audio;

    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        onDurationRef.current?.(trackIdRef.current, Math.round(audio.duration));
      }
    };

    const handleTimeUpdate = () => {
      const nextTime = Math.floor(audio.currentTime);
      lastSeekRef.current = nextTime;
      dispatch({ type: 'seek', time: nextTime });
    };

    const handleEnded = () => {
      dispatch({ type: 'next', rand: Math.random() });
    };

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.pause();
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audioRef.current = null;
    };
  }, [dispatch]);

  // Volume e mute
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = muted;
    audio.volume = Math.min(1, Math.max(0, volume / 100));
  }, [volume, muted]);

  // Troca de faixa ou estado play/pause
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!audioUrl) {
      audio.pause();
      audio.removeAttribute('src');
      return;
    }

    if (audio.src !== audioUrl) {
      audio.src = audioUrl;
      audio.currentTime = latestTimeRef.current;
      lastSeekRef.current = latestTimeRef.current;
    }

    if (player.playing) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [track.id, audioUrl, player.playing]);

  // Sincroniza seek manual (slider ou letra)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;

    const diff = Math.abs(audio.currentTime - player.time);
    if (diff > 1.5 && player.time !== lastSeekRef.current) {
      audio.currentTime = player.time;
      lastSeekRef.current = player.time;
    }
  }, [player.time, audioUrl]);

  // Integração com teclas de mídia e overlay do sistema (Windows)
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album,
    });

    navigator.mediaSession.playbackState = player.playing ? 'playing' : 'paused';

    navigator.mediaSession.setActionHandler('play', () => dispatch({ type: 'toggle' }));
    navigator.mediaSession.setActionHandler('pause', () => dispatch({ type: 'toggle' }));
    navigator.mediaSession.setActionHandler('previoustrack', () => dispatch({ type: 'prev' }));
    navigator.mediaSession.setActionHandler('nexttrack', () =>
      dispatch({ type: 'next', rand: Math.random() }),
    );
  }, [track.title, track.artist, track.album, player.playing, dispatch]);

  // Fallback de 1s apenas para faixas mockadas sem audioUrl
  useEffect(() => {
    if (!player.playing || audioUrl) return;
    const id = window.setInterval(() => {
      dispatch({ type: 'tick', rand: Math.random() });
    }, 1000);
    return () => window.clearInterval(id);
  }, [player.playing, audioUrl, dispatch]);
}