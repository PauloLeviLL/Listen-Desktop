import { useCallback, useEffect, useRef, useState } from "react";
import {
  getLikedTracks,
  getTrackKey,
  getTrendingTracks,
  searchCatalogTracks,
  toggleLikeTrack,
} from "../services/listenApi";
import type { CatalogTrack, RepeatMode } from "../services/listenApi";

export function useListenPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [trending, setTrending] = useState<CatalogTrack[]>([]);
  const [searchResults, setSearchResults] = useState<CatalogTrack[]>([]);
  const [likedTracks, setLikedTracks] = useState<CatalogTrack[]>([]);
  const [localTracks, setLocalTracks] = useState<CatalogTrack[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

  const [queue, setQueue] = useState<CatalogTrack[]>([]);
  const [currentTrack, setCurrentTrack] = useState<CatalogTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [volume, setVolume] = useState(80);
  const [muted, setMuted] = useState(false);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      setIsLoadingCatalog(true);
      setError(null);
      try {
        const [trendingData, likesData] = await Promise.all([
          getTrendingTracks(),
          getLikedTracks(),
        ]);
        if (!active) return;

        setTrending(trendingData);
        setQueue(trendingData);
        setLikedTracks(likesData);
        setLikedIds(new Set(likesData.map((t) => t.externalId)));
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Erro ao conectar na API");
      } finally {
        if (active) setIsLoadingCatalog(false);
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = muted;
    audio.volume = Math.min(1, Math.max(0, volume / 100));
  }, [volume, muted]);

  const playTrack = useCallback(
    async (track: CatalogTrack, nextQueue?: readonly CatalogTrack[]) => {
      const audio = audioRef.current;
      if (!audio) return;

      const targetKey = getTrackKey(track);
      const currentKey = currentTrack ? getTrackKey(currentTrack) : null;

      if (nextQueue && nextQueue.length > 0) {
        setQueue([...nextQueue]);
      }

      if (targetKey === currentKey && audio.src) {
        if (audio.paused) {
          await audio.play().catch(() => {});
        } else {
          audio.pause();
        }
        return;
      }

      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.durationSeconds || 0);
      setError(null);

      try {
        audio.src = track.streamUrl;
        audio.load();
        await audio.play();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Falha ao reproduzir áudio");
      }
    },
    [currentTrack],
  );

  const playNext = useCallback(
    (auto = false) => {
      if (!currentTrack || queue.length === 0) return;

      if (auto && repeat === "one") {
        const audio = audioRef.current;
        if (audio) {
          audio.currentTime = 0;
          void audio.play().catch(() => {});
        }
        return;
      }

      const currentKey = getTrackKey(currentTrack);

      if (shuffle) {
        const candidates = queue.filter((t) => getTrackKey(t) !== currentKey);
        if (candidates.length > 0) {
          const picked = candidates[Math.floor(Math.random() * candidates.length)];
          void playTrack(picked);
          return;
        }
      }

      const idx = queue.findIndex((t) => getTrackKey(t) === currentKey);
      const isLast = idx >= queue.length - 1;

      if (auto && isLast && repeat === "off") {
        setIsPlaying(false);
        return;
      }

      const nextIdx = idx >= 0 ? (idx + 1) % queue.length : 0;
      void playTrack(queue[nextIdx]);
    },
    [currentTrack, queue, repeat, shuffle, playTrack],
  );

  const playPrev = useCallback(() => {
    if (!currentTrack || queue.length === 0) return;
    const audio = audioRef.current;

    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    const currentKey = getTrackKey(currentTrack);
    const idx = queue.findIndex((t) => getTrackKey(t) === currentKey);
    const prevIdx = idx > 0 ? idx - 1 : queue.length - 1;
    void playTrack(queue[prevIdx]);
  }, [currentTrack, queue, playTrack]);

  useEffect(() => {
    if (!currentTrack || !("mediaSession" in navigator)) return;

    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      artwork: currentTrack.artworkUrl
        ? [{ src: currentTrack.artworkUrl, sizes: "480x480", type: "image/jpeg" }]
        : [],
    });
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    navigator.mediaSession.setActionHandler("play", () => {
      void audioRef.current?.play().catch(() => {});
    });
    navigator.mediaSession.setActionHandler("pause", () => {
      audioRef.current?.pause();
    });
    navigator.mediaSession.setActionHandler("previoustrack", playPrev);
    navigator.mediaSession.setActionHandler("nexttrack", () => playNext(false));
  }, [currentTrack, isPlaying, playPrev, playNext]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => playNext(true);

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoadedMetadata);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);

    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoadedMetadata);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
    };
  }, [playNext]);

  const playCatalogTrack = useCallback(
    (track: CatalogTrack, sourceList: readonly CatalogTrack[]) => {
      void playTrack(track, sourceList);
    },
    [playTrack],
  );

  const playLocalFiles = useCallback(
    (files: FileList | File[]) => {
      const fileArray = Array.from(files);
      if (fileArray.length === 0) return;

      const imported: CatalogTrack[] = fileArray.map((file, i) => ({
        provider: "local",
        externalId: `${file.name}-${file.size}-${Date.now()}-${i}`,
        title: file.name.replace(/\.[^/.]+$/, ""),
        artist: "Arquivo Local",
        album: "Biblioteca Local",
        durationSeconds: 0,
        artworkUrl: null,
        streamUrl: URL.createObjectURL(file),
        isLocal: true,
      }));

      setLocalTracks((prev) => [...imported, ...prev]);
      void playTrack(imported[0], imported);
    },
    [playTrack],
  );

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (audio.paused) {
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [currentTrack]);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = seconds;
    setCurrentTime(seconds);
  }, []);

  const handleSearch = useCallback(async (query: string) => {
    if (!query.trim()) {
      setSearchResults([]);
      return;
    }
    setIsLoadingCatalog(true);
    setError(null);
    try {
      const results = await searchCatalogTracks(query);
      setSearchResults(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro na busca");
    } finally {
      setIsLoadingCatalog(false);
    }
  }, []);

  const handleToggleLike = useCallback(
    async (track: CatalogTrack) => {
      if (track.isLocal) return;
      const wasLiked = likedIds.has(track.externalId);

      setLikedIds((prev) => {
        const next = new Set(prev);
        if (wasLiked) next.delete(track.externalId);
        else next.add(track.externalId);
        return next;
      });

      setLikedTracks((prev) => {
        if (wasLiked) {
          return prev.filter((item) => item.externalId !== track.externalId);
        }
        const exists = prev.some((item) => item.externalId === track.externalId);
        return exists ? prev : [track, ...prev];
      });

      try {
        await toggleLikeTrack(track);
        const freshLikes = await getLikedTracks();
        setLikedTracks(freshLikes);
        setLikedIds(new Set(freshLikes.map((t) => t.externalId)));
      } catch {
        const freshLikes = await getLikedTracks().catch(() => []);
        setLikedTracks(freshLikes);
        setLikedIds(new Set(freshLikes.map((t) => t.externalId)));
      }
    },
    [likedIds],
  );

  return {
    audioRef,
    trending,
    searchResults,
    likedTracks,
    localTracks,
    likedIds,
    queue,
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    shuffle,
    repeat,
    volume,
    muted,
    isLoadingCatalog,
    error,
    setShuffle,
    setRepeat,
    setVolume,
    setMuted,
    playTrack,
    playNext,
    playPrev,
    playCatalogTrack,
    playLocalFiles,
    togglePlayPause,
    seekTo,
    handleSearch,
    handleToggleLike,
  };
}