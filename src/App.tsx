import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  ListPlus,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { ArtistPage } from './components/ArtistPage.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { CatalogFeed, type SectionTab } from './components/CatalogFeed.tsx';
import {
  LibraryDock,
  type SidebarFilter,
} from './components/LibraryDock.tsx';
import {
  NowPlayingPanel,
  type NowPlayingClickTarget,
  type PanelTab,
} from './components/NowPlayingPanel.tsx';
import { PlayerBar } from './components/PlayerBar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { WarpGradient } from './components/ui/warp-gradient.tsx';
import { AlbumArt } from './covers.tsx';
import {
  addTrackToPlaylist,
  clearPlaybackHistory,
  createPlaylist,
  deletePlaylist,
  formatTime,
  getArtistProfile,
  getCurrentUser,
  getLikedTracks,
  getPlaybackHistory,
  getPlaybackSession,
  getPlaylistDetail,
  getPlaylists,
  getRecommendations,
  getStoredToken,
  getTrackKey,
  getTrackLyrics,
  getTrendingTracks,
  recordListeningEvent,
  recordPlaybackHistory,
  recordSearchQuery,
  removeTrackFromPlaylist,
  reorderPlaylistTracks,
  savePlaybackSession,
  searchCatalogOverview,
  setStoredToken,
  streamCatalogSearch,
  toggleLikeTrack,
  updatePlaylist,
  type ArtistProfile,
  type AuthResponse,
  type AuthUser,
  type CatalogSearchOverview,
  type CatalogTrack,
  type LyricLine,
  type PlaylistDetail,
  type PlaylistSummary,
  type RecommendationShelf,
  type RecommendedAlbum,
  type RepeatMode,
} from './services/listenApi.ts';

const EMPTY_OVERVIEW: CatalogSearchOverview = {
  query: '',
  artists: [],
  albums: [],
  tracks: [],
};

function createLoadingArtistProfile(name: string, avatarUrl = ''): ArtistProfile {
  return {
    name,
    subtitle: 'Artista',
    bannerUrl: '',
    avatarUrl,
    topTracks: [],
    albums: [],
    singles: [],
    libraryTracks: [],
    relatedArtists: [],
  };
}

export function App() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const lastPanelRef = useRef<PanelTab>('nowPlaying');
  const reportedCompletionKeyRef = useRef<string | null>(null);
  const searchRequestIdRef = useRef(0);
  const artistRequestIdRef = useRef(0);

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [trendingTracks, setTrendingTracks] = useState<CatalogTrack[]>([]);
  const [recommendationShelves, setRecommendationShelves] = useState<RecommendationShelf[]>([]);
  const [recommendedAlbums, setRecommendedAlbums] = useState<RecommendedAlbum[]>([]);
  const [activeAlbum, setActiveAlbum] = useState<RecommendedAlbum | null>(null);
  const [activeArtist, setActiveArtist] = useState<ArtistProfile | null>(null);
  const [isArtistLoading, setIsArtistLoading] = useState(false);
  const [searchOverview, setSearchOverview] = useState<CatalogSearchOverview>(EMPTY_OVERVIEW);
  const [searchTracksLoading, setSearchTracksLoading] = useState(false);
  const [searchAlbumsLoading, setSearchAlbumsLoading] = useState(false);
  const [searchArtistsLoading, setSearchArtistsLoading] = useState(false);
  const [likedTracks, setLikedTracks] = useState<CatalogTrack[]>([]);
  const [historyTracks, setHistoryTracks] = useState<CatalogTrack[]>([]);
  const [localTracks, setLocalTracks] = useState<CatalogTrack[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [activePlaylist, setActivePlaylist] = useState<PlaylistDetail | null>(null);
  const [editingPlaylist, setEditingPlaylist] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');

  const [queue, setQueue] = useState<CatalogTrack[]>([]);
  const [currentTrack, setCurrentTrack] = useState<CatalogTrack | null>(null);
  const [lyricsState, setLyricsState] = useState<{
    trackKey: string | null;
    lines: LyricLine[];
  }>({ trackKey: null, lines: [] });
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [volume, setVolume] = useState(80);
  const [muted, setMuted] = useState(false);

  const [section, setSection] = useState<SectionTab>('Tudo');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [sidebarFilter, setSidebarFilter] = useState<SidebarFilter | null>(null);
  const [panel, setPanel] = useState<PanelTab | null>('nowPlaying');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const currentKey = currentTrack ? getTrackKey(currentTrack) : null;
  const activeLyrics =
    !currentTrack || currentTrack.isLocal || lyricsState.trackKey !== currentKey
      ? []
      : lyricsState.lines;

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!currentTrack || currentTrack.isLocal || !currentKey) {
      return;
    }

    const controller = new AbortController();

    void getTrackLyrics(currentTrack, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setLyricsState({
          trackKey: currentKey,
          lines: Array.isArray(res?.lines) ? res.lines : [],
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLyricsState({ trackKey: currentKey, lines: [] });
        }
      });

    return () => {
      controller.abort();
    };
  }, [currentTrack, currentKey]);

  const syncUserLibrary = useCallback(async () => {
    const [likesData, playlistsData, historyData, recsData, sessionData] = await Promise.all([
      getLikedTracks(),
      getPlaylists(),
      getPlaybackHistory(),
      getRecommendations().catch(() => ({ shelves: [], albums: [] })),
      getPlaybackSession().catch(() => null),
    ]);

    setLikedTracks(likesData);
    setLikedIds(new Set(likesData.map((item) => item.externalId)));
    setPlaylists(playlistsData);
    setHistoryTracks(historyData);
    setRecommendationShelves(Array.isArray(recsData?.shelves) ? recsData.shelves : []);
    setRecommendedAlbums(Array.isArray(recsData?.albums) ? recsData.albums : []);

    if (sessionData) {
      if (sessionData.queue.length > 0) {
        setQueue(sessionData.queue);
      }
      if (sessionData.currentTrack) {
        setCurrentTrack(sessionData.currentTrack);
        setCurrentTime(sessionData.positionSeconds || 0);
        setDuration(sessionData.currentTrack.durationSeconds || 0);
        if (audioRef.current) {
          audioRef.current.src = sessionData.currentTrack.streamUrl;
          audioRef.current.load();
          if (sessionData.positionSeconds > 0) {
            audioRef.current.currentTime = sessionData.positionSeconds;
          }
        }
      }
      setShuffle(sessionData.shuffle);
      setRepeat(sessionData.repeatMode);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function loadInitial() {
      setIsLoading(true);
      setError(null);
      try {
        const trendingData = await getTrendingTracks();
        if (!active) return;

        setTrendingTracks(trendingData);
        setQueue((prev) => (prev.length === 0 ? trendingData : prev));

        const token = getStoredToken();
        if (token) {
          try {
            const profile = await getCurrentUser(token);
            if (!active) return;
            setCurrentUser(profile);
            await syncUserLibrary();
          } catch {
            setStoredToken(null);
            if (!active) return;
            setCurrentUser(null);
            setLikedTracks([]);
            setLikedIds(new Set());
            setPlaylists([]);
            setHistoryTracks([]);
            setRecommendationShelves([]);
            setRecommendedAlbums([]);
            setActiveAlbum(null);
            setActiveArtist(null);
            setIsArtistLoading(false);
            setActivePlaylist(null);
          }
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erro ao conectar na API');
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void loadInitial();
    return () => {
      active = false;
    };
  }, [syncUserLibrary]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) return;

    const controller = new AbortController();
    const requestId = ++searchRequestIdRef.current;

    const timeoutId = window.setTimeout(async () => {
      if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;

      setSearchOverview({
        query: trimmed,
        artists: [],
        albums: [],
        tracks: [],
      });
      setSearchTracksLoading(true);
      setSearchAlbumsLoading(true);
      setSearchArtistsLoading(true);
      setError(null);

      let receivedAnyEvent = false;

      try {
        await streamCatalogSearch(
          trimmed,
          {
            onTracks: (tracks) => {
              if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
              receivedAnyEvent = true;
              setSearchOverview((prev) => ({ ...prev, query: trimmed, tracks }));
              setSearchTracksLoading(false);
            },
            onAlbums: (albums) => {
              if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
              receivedAnyEvent = true;
              setSearchOverview((prev) => ({ ...prev, query: trimmed, albums }));
              setSearchAlbumsLoading(false);
            },
            onArtists: (artists) => {
              if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
              receivedAnyEvent = true;
              setSearchOverview((prev) => ({ ...prev, query: trimmed, artists }));
              setSearchArtistsLoading(false);
            },
            onDone: () => {
              if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
              setSearchTracksLoading(false);
              setSearchAlbumsLoading(false);
              setSearchArtistsLoading(false);
            },
          },
          controller.signal,
        );

        if (!controller.signal.aborted && requestId === searchRequestIdRef.current) {
          void recordSearchQuery(trimmed).catch(() => {});
        }
      } catch (err) {
        if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;

        if (!receivedAnyEvent) {
          try {
            const overview = await searchCatalogOverview(trimmed, controller.signal);
            if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
            setSearchOverview(overview);
            void recordSearchQuery(trimmed).catch(() => {});
          } catch (fallbackErr) {
            if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
            setError(fallbackErr instanceof Error ? fallbackErr.message : 'Erro na busca');
          }
        } else {
          setError(err instanceof Error ? err.message : 'Erro na busca');
        }
      } finally {
        if (!controller.signal.aborted && requestId === searchRequestIdRef.current) {
          setSearchTracksLoading(false);
          setSearchAlbumsLoading(false);
          setSearchArtistsLoading(false);
        }
      }
    }, 240);

    return () => {
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, [searchQuery]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = muted;
    audio.volume = Math.min(1, Math.max(0, volume / 100));
  }, [volume, muted]);

  useEffect(() => {
    if (!currentUser || !getStoredToken()) return;

    const timer = window.setTimeout(() => {
      void savePlaybackSession({
        currentTrack,
        positionSeconds: currentTime,
        shuffle,
        repeatMode: repeat,
        queue,
      }).catch(() => {});
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [currentUser, currentTrack, currentTime, shuffle, repeat, queue]);

  const flushTrackTelemetry = useCallback(
    (
      track: CatalogTrack | null,
      listenedSec: number,
      totalSec: number,
      endedNaturally: boolean,
    ) => {
      if (!track || track.isLocal || !getStoredToken()) return;
      const effectiveTotal = totalSec > 0 ? totalSec : track.durationSeconds || 0;
      const reachedCompletion =
        endedNaturally || (effectiveTotal > 0 && listenedSec >= effectiveTotal * 0.8);
      const skippedEarly = !reachedCompletion && listenedSec > 0 && listenedSec < 30;

      if (reachedCompletion && reportedCompletionKeyRef.current === getTrackKey(track)) {
        return;
      }
      if (reachedCompletion) {
        reportedCompletionKeyRef.current = getTrackKey(track);
      }

      if (listenedSec >= 3 || endedNaturally) {
        void recordListeningEvent({
          track,
          listenedSeconds: Math.floor(listenedSec),
          totalSeconds: Math.floor(effectiveTotal),
          completed: reachedCompletion,
          skippedEarly,
        })
          .then(() => getRecommendations())
          .then((r) => {
            setRecommendationShelves(Array.isArray(r?.shelves) ? r.shelves : []);
            setRecommendedAlbums(Array.isArray(r?.albums) ? r.albums : []);
          })
          .catch(() => {});
      }
    },
    [],
  );

  const pushTrackToHistory = useCallback((track: CatalogTrack) => {
    if (track.isLocal || !getStoredToken()) return;

    const targetKey = getTrackKey(track);
    setHistoryTracks((prev) => {
      const filtered = prev.filter((item) => getTrackKey(item) !== targetKey);
      return [track, ...filtered].slice(0, 30);
    });

    void recordPlaybackHistory(track).catch(() => {});
  }, []);

  const playTrackItem = useCallback(
    async (track: CatalogTrack, nextQueue?: readonly CatalogTrack[]) => {
      const audio = audioRef.current;
      if (!audio) return;

      const targetKey = getTrackKey(track);
      const currentTrackKey = currentTrack ? getTrackKey(currentTrack) : null;

      if (nextQueue && nextQueue.length > 0) {
        setQueue([...nextQueue]);
      }

      if (targetKey === currentTrackKey && audio.src) {
        if (audio.paused) {
          await audio.play().catch(() => {});
        } else {
          audio.pause();
        }
        return;
      }

      if (currentTrack && audio.currentTime > 0) {
        flushTrackTelemetry(currentTrack, audio.currentTime, audio.duration || duration, false);
      }

      reportedCompletionKeyRef.current = null;
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.durationSeconds || 0);
      setError(null);

      try {
        audio.src = track.streamUrl;
        audio.load();
        await audio.play();
        pushTrackToHistory(track);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao reproduzir áudio');
      }
    },
    [currentTrack, duration, flushTrackTelemetry, pushTrackToHistory],
  );

  const handleOpenAlbum = useCallback(
    (album: RecommendedAlbum, autoplayFirst = false) => {
      const albumTracks = Array.isArray(album.tracks) ? album.tracks : [];
      artistRequestIdRef.current += 1;
      setIsArtistLoading(false);
      setActiveArtist(null);
      setActivePlaylist(null);
      setEditingPlaylist(false);
      setSearchQuery('');
      setSearchOverview(EMPTY_OVERVIEW);
      setActiveAlbum({
        ...album,
        trackCount: albumTracks.length,
        tracks: albumTracks,
      });

      if (autoplayFirst && albumTracks.length > 0) {
        void playTrackItem(albumTracks[0], albumTracks);
      } else if (albumTracks.length === 0) {
        notify('Este álbum não possui faixas carregadas');
      }
    },
    [notify, playTrackItem],
  );

  const handleOpenArtist = useCallback(
    async (artistName: string) => {
      const clean = artistName.trim();
      if (!clean || clean === 'Arquivo Local') return;

      const requestId = ++artistRequestIdRef.current;
      const matchedArtistCard = searchOverview.artists.find(
        (a) => a.name.toLowerCase() === clean.toLowerCase(),
      );

      setError(null);
      setActiveAlbum(null);
      setActivePlaylist(null);
      setEditingPlaylist(false);
      setSearchQuery('');
      setSearchOverview(EMPTY_OVERVIEW);
      setActiveArtist(createLoadingArtistProfile(clean, matchedArtistCard?.avatarUrl ?? ''));
      setIsArtistLoading(true);

      try {
        const profile = await getArtistProfile(clean);
        if (requestId !== artistRequestIdRef.current) return;
        setActiveArtist(profile);
      } catch (err) {
        if (requestId !== artistRequestIdRef.current) return;
        setError(err instanceof Error ? err.message : 'Erro ao abrir página do artista');
      } finally {
        if (requestId === artistRequestIdRef.current) {
          setIsArtistLoading(false);
        }
      }
    },
    [searchOverview.artists],
  );

  const handleShufflePlay = useCallback(
    (tracks: readonly CatalogTrack[]) => {
      if (tracks.length === 0) return;
      const copy = [...tracks];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      setShuffle(true);
      void playTrackItem(copy[0], copy);
    },
    [playTrackItem],
  );

  const handleQueueTrack = useCallback(
    (track: CatalogTrack, playNext = false) => {
      const key = getTrackKey(track);
      setQueue((prev) => {
        const filtered = prev.filter((item) => getTrackKey(item) !== key);
        if (!playNext) {
          return [...filtered, track];
        }
        const currIdx = currentTrack
          ? filtered.findIndex((item) => getTrackKey(item) === getTrackKey(currentTrack))
          : -1;
        const insertAt = currIdx >= 0 ? currIdx + 1 : 0;
        const next = [...filtered];
        next.splice(insertAt, 0, track);
        return next;
      });
      notify(playNext ? `"${track.title}" toca a seguir` : `"${track.title}" adicionada à fila`);
    },
    [currentTrack, notify],
  );

  const handleQueueShelf = useCallback(
    (tracks: readonly CatalogTrack[]) => {
      if (tracks.length === 0) return;
      setQueue((prev) => {
        const existing = new Set(prev.map((item) => getTrackKey(item)));
        const additions = tracks.filter((item) => !existing.has(getTrackKey(item)));
        return prev.length === 0 ? [...tracks] : [...prev, ...additions];
      });
      notify(`${tracks.length} recomendações adicionadas à fila`);
    },
    [notify],
  );

  const handleMoveQueueItem = useCallback((index: number, direction: -1 | 1) => {
    setQueue((prev) => {
      const target = index + direction;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }, []);

  const handleRemoveQueueItem = useCallback((index: number) => {
    setQueue((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const handleNext = useCallback(
    (auto = false) => {
      if (!currentTrack || queue.length === 0) return;

      const audio = audioRef.current;
      flushTrackTelemetry(
        currentTrack,
        audio?.currentTime || currentTime,
        audio?.duration || duration,
        auto,
      );

      if (auto && repeat === 'one') {
        if (audio) {
          reportedCompletionKeyRef.current = null;
          audio.currentTime = 0;
          void audio.play().catch(() => {});
        }
        return;
      }

      const activeTrackKey = getTrackKey(currentTrack);

      if (shuffle) {
        const candidates = queue.filter((t) => getTrackKey(t) !== activeTrackKey);
        if (candidates.length > 0) {
          const picked = candidates[Math.floor(Math.random() * candidates.length)];
          void playTrackItem(picked);
          return;
        }
      }

      const idx = queue.findIndex((t) => getTrackKey(t) === activeTrackKey);
      const isLast = idx >= queue.length - 1;

      if (auto && isLast && repeat === 'off') {
        setIsPlaying(false);
        return;
      }

      const nextIndex = idx >= 0 ? (idx + 1) % queue.length : 0;
      void playTrackItem(queue[nextIndex]);
    },
    [currentTrack, currentTime, duration, flushTrackTelemetry, playTrackItem, queue, repeat, shuffle],
  );

  const handlePrev = useCallback(() => {
    if (!currentTrack || queue.length === 0) return;
    const audio = audioRef.current;

    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    const activeTrackKey = getTrackKey(currentTrack);
    const idx = queue.findIndex((t) => getTrackKey(t) === activeTrackKey);
    const prevIndex = idx > 0 ? idx - 1 : queue.length - 1;
    void playTrackItem(queue[prevIndex]);
  }, [currentTrack, queue, playTrackItem]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      const now = audio.currentTime || 0;
      setCurrentTime(now);
      const total =
        Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
      if (currentTrack && total > 0 && now >= total * 0.8) {
        flushTrackTelemetry(currentTrack, now, total, false);
      }
    };
    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => handleNext(true);

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
    };
  }, [currentTrack, duration, flushTrackTelemetry, handleNext]);

  const handleTogglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (audio.paused) {
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [currentTrack]);

  const handleSeek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = seconds;
    setCurrentTime(seconds);
  }, []);

  const handleNowPlayingItemPress = useCallback(
    (target: NowPlayingClickTarget) => {
      if (target.kind === 'lyric' && typeof target.timeSeconds === 'number') {
        handleSeek(target.timeSeconds);
      }
    },
    [handleSeek],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (isInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlayPause();
      } else if (e.key.toLowerCase() === 'm') {
        setMuted((prev) => !prev);
      } else if (e.key === 'ArrowRight') {
        handleSeek(Math.min(duration || 0, currentTime + 10));
      } else if (e.key === 'ArrowLeft') {
        handleSeek(Math.max(0, currentTime - 10));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentTime, duration, handleSeek, handleTogglePlayPause]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;

    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      artwork: currentTrack.artworkUrl
        ? [{ src: currentTrack.artworkUrl, sizes: '480x480', type: 'image/jpeg' }]
        : [],
    });
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    navigator.mediaSession.setActionHandler('play', () => {
      void audioRef.current?.play().catch(() => {});
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      audioRef.current?.pause();
    });
    navigator.mediaSession.setActionHandler('previoustrack', handlePrev);
    navigator.mediaSession.setActionHandler('nexttrack', () => handleNext(false));
  }, [currentTrack, isPlaying, handlePrev, handleNext]);

  const handleSearchChange = useCallback((value: string) => {
    searchRequestIdRef.current += 1;
    artistRequestIdRef.current += 1;
    setSearchQuery(value);
    setActiveAlbum(null);
    setActiveArtist(null);
    setIsArtistLoading(false);
    setActivePlaylist(null);
    setEditingPlaylist(false);
    if (value.trim().length < 2) {
      setSearchOverview(EMPTY_OVERVIEW);
      setSearchTracksLoading(false);
      setSearchAlbumsLoading(false);
      setSearchArtistsLoading(false);
      setIsLoading(false);
    }
  }, []);

  const handleAuthenticated = useCallback(
    async (auth: AuthResponse) => {
      setCurrentUser(auth.user);
      try {
        await syncUserLibrary();
      } catch {
        setLikedTracks([]);
        setLikedIds(new Set());
        setPlaylists([]);
        setHistoryTracks([]);
        setRecommendationShelves([]);
        setRecommendedAlbums([]);
      }
    },
    [syncUserLibrary],
  );

  useEffect(() => {
    const isDesktop =
      typeof window !== 'undefined' &&
      ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
    if (!isDesktop) return;

    let cancelled = false;
    let unlistenDeepLink: (() => void) | undefined;
    let unlistenCustomEvent: (() => void) | undefined;

    const consumeAuthUrls = (urls?: string[] | null) => {
      if (cancelled || !Array.isArray(urls)) return;

      for (const rawUrl of urls) {
        if (!rawUrl) continue;
        console.log('[DEEP LINK url]', rawUrl);

        try {
          const parsed = new URL(rawUrl);
          if (parsed.protocol !== 'listen:') continue;

          const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
          const token =
            parsed.searchParams.get('token')?.trim() ||
            parsed.searchParams.get('accessToken')?.trim() ||
            hashParams.get('token')?.trim() ||
            hashParams.get('accessToken')?.trim();

          if (!token) {
            console.warn('[DEEP LINK] Sem token na URL:', rawUrl);
            continue;
          }

          setStoredToken(token, true);
          void getCurrentUser(token)
            .then(async (profile) => {
              if (cancelled) return;
              await handleAuthenticated({ accessToken: token, user: profile });
              setAuthModalOpen(false);
              notify(`Bem-vindo, ${profile.displayName || profile.email}`);
            })
            .catch((err) => {
              console.error('[DEEP LINK] Erro ao validar sessão:', err);
            });
          break;
        } catch (err) {
          console.error('[DEEP LINK] URL inválida:', rawUrl, err);
        }
      }
    };

    void Promise.all([
      import('@tauri-apps/plugin-deep-link'),
      import('@tauri-apps/api/event'),
    ])
      .then(async ([deepLinkMod, eventMod]) => {
        if (cancelled) return;

        const initialUrls = await deepLinkMod.getCurrent().catch(() => null);
        console.log('[DEEP LINK getCurrent]', initialUrls);
        consumeAuthUrls(initialUrls);

        unlistenDeepLink = await deepLinkMod.onOpenUrl((urls) => {
          console.log('[DEEP LINK onOpenUrl]', urls);
          consumeAuthUrls(urls);
        });

        unlistenCustomEvent = await eventMod.listen<string[]>(
          'listen-deep-link',
          (event) => {
            console.log('[DEEP LINK listen-deep-link]', event.payload);
            consumeAuthUrls(event.payload);
          },
        );
      })
      .catch((err) => {
        console.error('[DEEP LINK] Falha ao inicializar listeners:', err);
      });

    return () => {
      cancelled = true;
      if (unlistenDeepLink) unlistenDeepLink();
      if (unlistenCustomEvent) unlistenCustomEvent();
    };
  }, [handleAuthenticated, notify]);

  const handleLogout = useCallback(() => {
    setStoredToken(null);
    setCurrentUser(null);
    setLikedTracks([]);
    setLikedIds(new Set());
    setPlaylists([]);
    setHistoryTracks([]);
    setRecommendationShelves([]);
    setRecommendedAlbums([]);
    setActiveAlbum(null);
    setActiveArtist(null);
    setIsArtistLoading(false);
    setActivePlaylist(null);
    setEditingPlaylist(false);
  }, []);

  const handleToggleLike = useCallback(
    async (track: CatalogTrack) => {
      if (track.isLocal) return;

      if (!currentUser || !getStoredToken()) {
        setAuthModalOpen(true);
        return;
      }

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
        const recs = await getRecommendations().catch(() => null);
        if (recs) {
          setRecommendationShelves(Array.isArray(recs?.shelves) ? recs.shelves : []);
          setRecommendedAlbums(Array.isArray(recs?.albums) ? recs.albums : []);
        }
        notify(wasLiked ? 'Removida das curtidas' : 'Adicionada às curtidas');
      } catch {
        await syncUserLibrary().catch(() => {});
      }
    },
    [currentUser, likedIds, notify, syncUserLibrary],
  );

  const handleClearHistory = useCallback(async () => {
    if (!currentUser || !getStoredToken()) return;
    setHistoryTracks([]);
    try {
      await clearPlaybackHistory();
      notify('Histórico limpo');
    } catch {
      await syncUserLibrary().catch(() => {});
    }
  }, [currentUser, notify, syncUserLibrary]);

  const handleSelectFilter = useCallback(
    (filter: SidebarFilter | null) => {
      artistRequestIdRef.current += 1;
      setIsArtistLoading(false);
      setActiveAlbum(null);
      setActiveArtist(null);
      setActivePlaylist(null);
      setEditingPlaylist(false);
      if (filter === 'Playlists' && (!currentUser || !getStoredToken())) {
        setAuthModalOpen(true);
        return;
      }
      setSidebarFilter(filter);
    },
    [currentUser],
  );

  const handleCreatePlaylist = useCallback(
    async (name: string, description?: string) => {
      if (!currentUser || !getStoredToken()) {
        setAuthModalOpen(true);
        return;
      }
      const created = await createPlaylist(name, description);
      setPlaylists((prev) => [created, ...prev]);
      const detail = await getPlaylistDetail(created.id);
      artistRequestIdRef.current += 1;
      setIsArtistLoading(false);
      setActiveAlbum(null);
      setActiveArtist(null);
      setActivePlaylist(detail);
      setEditingPlaylist(false);
      notify(`Playlist "${created.name}" criada`);
    },
    [currentUser, notify],
  );

  const handleSelectPlaylist = useCallback(
    async (playlistId: string) => {
      if (!currentUser || !getStoredToken()) {
        setAuthModalOpen(true);
        return;
      }
      setIsLoading(true);
      setError(null);
      artistRequestIdRef.current += 1;
      setIsArtistLoading(false);
      setActiveAlbum(null);
      setActiveArtist(null);
      setEditingPlaylist(false);
      try {
        const detail = await getPlaylistDetail(playlistId);
        setActivePlaylist(detail);
        setEditName(detail.name);
        setEditDescription(detail.description ?? '');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao abrir playlist');
      } finally {
        setIsLoading(false);
      }
    },
    [currentUser],
  );

  const handleSavePlaylistDetails = useCallback(async () => {
    if (!activePlaylist || !editName.trim()) return;
    const updatedSummary = await updatePlaylist(
      activePlaylist.id,
      editName.trim(),
      editDescription.trim() || undefined,
    );
    setPlaylists((prev) =>
      prev.map((p) => (p.id === updatedSummary.id ? updatedSummary : p)),
    );
    setActivePlaylist((prev) =>
      prev
        ? {
            ...prev,
            name: updatedSummary.name,
            description: updatedSummary.description,
            updatedAtUtc: updatedSummary.updatedAtUtc,
          }
        : null,
    );
    setEditingPlaylist(false);
    notify('Playlist atualizada');
  }, [activePlaylist, editDescription, editName, notify]);

  const handleMovePlaylistTrack = useCallback(
    async (index: number, direction: -1 | 1) => {
      if (!activePlaylist) return;
      const target = index + direction;
      if (index < 0 || target < 0 || target >= activePlaylist.tracks.length) return;

      const reordered = [...activePlaylist.tracks];
      const [moved] = reordered.splice(index, 1);
      reordered.splice(target, 0, moved);

      setActivePlaylist((prev) => (prev ? { ...prev, tracks: reordered } : null));
      try {
        await reorderPlaylistTracks(activePlaylist.id, reordered);
      } catch {
        const fresh = await getPlaylistDetail(activePlaylist.id);
        setActivePlaylist(fresh);
      }
    },
    [activePlaylist],
  );

  const handleDeleteActivePlaylist = useCallback(async () => {
    if (!activePlaylist) return;
    await deletePlaylist(activePlaylist.id);
    setPlaylists((prev) => prev.filter((p) => p.id !== activePlaylist.id));
    setActivePlaylist(null);
    setEditingPlaylist(false);
    notify('Playlist excluída');
  }, [activePlaylist, notify]);

  const handleAddTrackToPlaylist = useCallback(
    async (playlistId: string, track: CatalogTrack) => {
      if (!currentUser || !getStoredToken()) {
        setAuthModalOpen(true);
        return;
      }
      try {
        await addTrackToPlaylist(playlistId, track);
        await syncUserLibrary();
        if (activePlaylist?.id === playlistId) {
          const updated = await getPlaylistDetail(playlistId);
          setActivePlaylist(updated);
        }
        notify(`"${track.title}" adicionada à playlist`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Não foi possível adicionar');
      }
    },
    [currentUser, notify, syncUserLibrary, activePlaylist],
  );

  const handleQuickCreatePlaylistAndAdd = useCallback(
    async (name: string, track: CatalogTrack) => {
      if (!currentUser || !getStoredToken()) {
        setAuthModalOpen(true);
        return;
      }
      const created = await createPlaylist(name);
      await addTrackToPlaylist(created.id, track);
      await syncUserLibrary();
      notify(`Criada "${name}" e faixa adicionada`);
    },
    [currentUser, notify, syncUserLibrary],
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    async (track: CatalogTrack) => {
      if (!activePlaylist) return;
      await removeTrackFromPlaylist(activePlaylist.id, track.provider, track.externalId);
      const updated = await getPlaylistDetail(activePlaylist.id);
      setActivePlaylist(updated);
      await syncUserLibrary();
      notify('Faixa removida da playlist');
    },
    [activePlaylist, notify, syncUserLibrary],
  );

  const handleImportLocalFiles = useCallback(
    (files: FileList) => {
      const imported: CatalogTrack[] = Array.from(files).map((file, index) => ({
        provider: 'local',
        externalId: `${file.name}-${file.size}-${Date.now()}-${index}`,
        title: file.name.replace(/\.[^/.]+$/, ''),
        artist: 'Arquivo Local',
        album: 'Biblioteca Local',
        durationSeconds: 0,
        artworkUrl: null,
        streamUrl: URL.createObjectURL(file),
        isLocal: true,
      }));

      if (imported.length === 0) return;

      setLocalTracks((prev) => [...imported, ...prev]);
      artistRequestIdRef.current += 1;
      setIsArtistLoading(false);
      setActiveAlbum(null);
      setActiveArtist(null);
      setActivePlaylist(null);
      setSidebarFilter('Locais');
      void playTrackItem(imported[0], imported);
    },
    [playTrackItem],
  );

  const handleTogglePanel = (tab: PanelTab) => {
    if (panel === tab) {
      setPanel(null);
    } else {
      lastPanelRef.current = tab;
      setPanel(tab);
    }
  };

  const handleToggleSidebarPanel = () => {
    setPanel((prev) => (prev === null ? lastPanelRef.current : null));
  };

  const isCurrentLiked = currentTrack ? likedIds.has(currentTrack.externalId) : false;

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-canvas text-white">
      <audio ref={audioRef} preload="metadata" />

      {toast && (
        <div className="fixed right-4 top-14 z-50 rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      <div className="relative z-20">
        <TopBar
          searchQuery={searchQuery}
          searchInputRef={searchInputRef}
          currentUser={currentUser}
          onSearchChange={handleSearchChange}
          onClearSearch={() => {
            searchRequestIdRef.current += 1;
            artistRequestIdRef.current += 1;
            setSearchQuery('');
            setSearchOverview(EMPTY_OVERVIEW);
            setSearchTracksLoading(false);
            setSearchAlbumsLoading(false);
            setSearchArtistsLoading(false);
            setIsArtistLoading(false);
            setIsLoading(false);
          }}
          onHomeClick={() => {
            searchRequestIdRef.current += 1;
            artistRequestIdRef.current += 1;
            setSearchQuery('');
            setSearchOverview(EMPTY_OVERVIEW);
            setSearchTracksLoading(false);
            setSearchAlbumsLoading(false);
            setSearchArtistsLoading(false);
            setActiveAlbum(null);
            setActiveArtist(null);
            setIsArtistLoading(false);
            setActivePlaylist(null);
            setEditingPlaylist(false);
            setIsLoading(false);
            setSection('Tudo');
          }}
          onOpenLikes={() => {
            artistRequestIdRef.current += 1;
            setIsArtistLoading(false);
            setActiveAlbum(null);
            setActiveArtist(null);
            setActivePlaylist(null);
            setSection('Curtidas');
          }}
          onOpenHistory={() => {
            artistRequestIdRef.current += 1;
            setIsArtistLoading(false);
            setActiveAlbum(null);
            setActiveArtist(null);
            setActivePlaylist(null);
            setSection('Histórico');
          }}
          onToggleLibrary={() => setLibraryOpen((prev) => !prev)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onLogout={handleLogout}
        />
      </div>

      <div className="relative z-10 flex min-h-0 flex-1 gap-2 px-2 pb-2">
        <div
          className={`relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-canvas ${
            activeArtist ? '-mt-14' : ''
          }`}
        >
          {activeAlbum ? (
            <main className="catalog-panel-gradient relative z-10 min-w-0 flex-1 overflow-y-auto p-6">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
                <div className="flex min-w-0 flex-1 items-end gap-4">
                  <AlbumArt
                    artworkUrl={activeAlbum.artworkUrl}
                    alt={activeAlbum.title}
                    className="size-28 shrink-0 rounded-lg shadow-lg"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium uppercase tracking-wider text-pale-slate">
                      Álbum
                    </p>
                    <h1 className="mt-1 truncate text-2xl font-bold tracking-tight text-white">
                      {activeAlbum.title}
                    </h1>
                    <p className="mt-1 text-sm text-pale-slate">
                      <button
                        type="button"
                        onClick={() => void handleOpenArtist(activeAlbum.artist)}
                        className="hover:text-white hover:underline"
                      >
                        {activeAlbum.artist}
                      </button>
                      {' · '}
                      {activeAlbum.tracks.length}{' '}
                      {activeAlbum.tracks.length === 1 ? 'faixa' : 'faixas'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {activeAlbum.tracks.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleQueueShelf(activeAlbum.tracks)}
                        className="flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-medium text-pale-slate transition-colors hover:text-white"
                      >
                        <ListPlus className="size-3.5" />
                        Na fila
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void playTrackItem(activeAlbum.tracks[0], activeAlbum.tracks)
                        }
                        className="flex h-9 items-center gap-2 rounded-full bg-white px-4 text-xs font-semibold text-black transition-colors hover:bg-zinc-200"
                      >
                        <Play className="size-3.5 fill-black" />
                        Tocar
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveAlbum(null)}
                    className="flex h-9 items-center gap-1 rounded-full border border-line bg-surface px-3.5 text-xs font-medium text-pale-slate transition-colors hover:text-white"
                  >
                    <X className="size-3.5" />
                    Voltar
                  </button>
                </div>
              </div>

              {activeAlbum.tracks.length === 0 ? (
                <p className="py-12 text-center text-sm text-pale-slate">
                  Nenhuma faixa encontrada neste álbum.
                </p>
              ) : (
                <div className="mt-4 space-y-1">
                  {activeAlbum.tracks.map((track, idx) => {
                    const key = getTrackKey(track);
                    const isCurrent = currentKey === key;
                    const isLiked = likedIds.has(track.externalId);
                    return (
                      <div
                        key={key}
                        className={`flex items-center justify-between gap-2 rounded-lg p-2 transition-colors ${
                          isCurrent ? 'bg-surface' : 'hover:bg-surface/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void playTrackItem(track, activeAlbum.tracks)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <span className="w-6 text-center text-xs tabular-nums text-pale-slate">
                            {isCurrent && isPlaying ? '▶' : idx + 1}
                          </span>
                          <AlbumArt
                            artworkUrl={track.artworkUrl}
                            alt={track.title}
                            className="size-10 rounded"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-white">
                              {track.title}
                            </span>
                            <span className="block truncate text-xs text-pale-slate">
                              {track.artist}
                            </span>
                          </span>
                        </button>

                        <span className="text-xs tabular-nums text-pale-slate">
                          {formatTime(track.durationSeconds)}
                        </span>

                        <button
                          type="button"
                          title="Tocar a seguir"
                          onClick={() => handleQueueTrack(track, true)}
                          className="rounded-md px-2 py-1 text-[11px] text-pale-slate transition-colors hover:bg-gunmetal hover:text-white"
                        >
                          A seguir
                        </button>

                        <button
                          type="button"
                          title="Adicionar à fila"
                          onClick={() => handleQueueTrack(track, false)}
                          className="rounded-md p-1.5 text-pale-slate transition-colors hover:bg-gunmetal hover:text-white"
                        >
                          <ListPlus className="size-4" />
                        </button>

                        <button
                          type="button"
                          title={isLiked ? 'Descurtir' : 'Curtir'}
                          onClick={() => void handleToggleLike(track)}
                          className={`rounded-md p-1.5 text-pale-slate transition-colors hover:bg-gunmetal hover:text-white ${
                            isLiked ? 'text-white' : ''
                          }`}
                        >
                          <span className="text-xs">{isLiked ? '♥' : '♡'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </main>
          ) : activeArtist ? (
            <ArtistPage
              profile={activeArtist}
              isLoading={isArtistLoading}
              currentTrackKey={currentKey}
              isPlaying={isPlaying}
              likedIds={likedIds}
              onBack={() => {
                artistRequestIdRef.current += 1;
                setIsArtistLoading(false);
                setActiveArtist(null);
              }}
              onPlayTrack={(track, list) => void playTrackItem(track, list)}
              onShufflePlay={handleShufflePlay}
              onOpenAlbum={(album) => handleOpenAlbum(album, false)}
              onPlayAlbum={(album) => handleOpenAlbum(album, true)}
              onSelectArtist={(name) => void handleOpenArtist(name)}
              onQueueTrack={handleQueueTrack}
              onToggleLike={(track) => void handleToggleLike(track)}
            />
          ) : activePlaylist ? (
            <main className="catalog-panel-gradient relative z-10 min-w-0 flex-1 overflow-y-auto p-6">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium uppercase tracking-wider text-pale-slate">
                    Playlist
                  </p>
                  {editingPlaylist ? (
                    <div className="mt-2 max-w-md space-y-2">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Nome da playlist"
                        className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-white outline-none focus:border-white/40"
                      />
                      <input
                        type="text"
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        placeholder="Descrição (opcional)"
                        className="w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-pale-slate outline-none focus:border-white/40"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSavePlaylistDetails()}
                          className="flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-black"
                        >
                          <Check className="size-3.5" />
                          Salvar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPlaylist(false)}
                          className="flex h-8 items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs text-pale-slate"
                        >
                          <X className="size-3.5" />
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
                        {activePlaylist.name}
                      </h1>
                      {activePlaylist.description && (
                        <p className="mt-1 text-sm text-pale-slate">
                          {activePlaylist.description}
                        </p>
                      )}
                    </>
                  )}
                  <p className="mt-2 text-xs text-pale-slate">
                    {activePlaylist.tracks.length}{' '}
                    {activePlaylist.tracks.length === 1 ? 'faixa' : 'faixas'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {activePlaylist.tracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        void playTrackItem(activePlaylist.tracks[0], activePlaylist.tracks)
                      }
                      className="flex h-9 items-center gap-2 rounded-full bg-white px-4 text-xs font-semibold text-black transition-colors hover:bg-zinc-200"
                    >
                      <Play className="size-3.5 fill-black" />
                      Tocar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditName(activePlaylist.name);
                      setEditDescription(activePlaylist.description ?? '');
                      setEditingPlaylist((prev) => !prev);
                    }}
                    className="flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-medium text-pale-slate transition-colors hover:text-white"
                  >
                    <Edit3 className="size-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteActivePlaylist()}
                    className="flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-medium text-pale-slate transition-colors hover:border-red-500/40 hover:text-red-200"
                  >
                    <Trash2 className="size-3.5" />
                    Excluir
                  </button>
                </div>
              </div>

              {activePlaylist.tracks.length === 0 ? (
                <p className="py-12 text-center text-sm text-pale-slate">
                  Esta playlist ainda não tem faixas.
                </p>
              ) : (
                <div className="mt-4 space-y-1">
                  {activePlaylist.tracks.map((track, idx) => {
                    const key = getTrackKey(track);
                    const isCurrent = currentKey === key;
                    return (
                      <div
                        key={key}
                        className={`flex items-center justify-between gap-2 rounded-lg p-2 transition-colors ${
                          isCurrent ? 'bg-surface' : 'hover:bg-surface/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void playTrackItem(track, activePlaylist.tracks)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <span className="w-6 text-center text-xs tabular-nums text-pale-slate">
                            {idx + 1}
                          </span>
                          <AlbumArt
                            artworkUrl={track.artworkUrl}
                            alt={track.title}
                            className="size-10 rounded"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-white">
                              {track.title}
                            </span>
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleOpenArtist(track.artist);
                              }}
                              className="block truncate text-xs text-pale-slate hover:text-white hover:underline"
                            >
                              {track.artist}
                            </span>
                          </span>
                        </button>

                        <span className="text-xs tabular-nums text-pale-slate">
                          {formatTime(track.durationSeconds)}
                        </span>

                        <button
                          type="button"
                          title="Mover para cima"
                          disabled={idx === 0}
                          onClick={() => void handleMovePlaylistTrack(idx, -1)}
                          className="rounded-md p-1.5 text-pale-slate transition-colors hover:bg-gunmetal hover:text-white disabled:opacity-30"
                        >
                          <ArrowUp className="size-4" />
                        </button>
                        <button
                          type="button"
                          title="Mover para baixo"
                          disabled={idx === activePlaylist.tracks.length - 1}
                          onClick={() => void handleMovePlaylistTrack(idx, 1)}
                          className="rounded-md p-1.5 text-pale-slate transition-colors hover:bg-gunmetal hover:text-white disabled:opacity-30"
                        >
                          <ArrowDown className="size-4" />
                        </button>
                        <button
                          type="button"
                          title="Adicionar à fila"
                          onClick={() => handleQueueTrack(track, false)}
                          className="rounded-md p-1.5 text-pale-slate transition-colors hover:bg-gunmetal hover:text-white"
                        >
                          <ListPlus className="size-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Remover da playlist"
                          onClick={() => void handleRemoveTrackFromPlaylist(track)}
                          className="rounded-md p-1.5 text-pale-slate transition-colors hover:bg-gunmetal hover:text-white"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </main>
          ) : (
            <div className="relative min-h-0 flex-1 overflow-y-auto bg-canvas">
              <WarpGradient
                preset="tide"
                grain={0.18}
                className="pointer-events-none inset-x-0 -top-14 z-0 h-[calc(100%+3.5rem)]"
              />
              <div className="relative z-10 flex min-h-full flex-col">
                <CatalogFeed
                  section={section}
                  searchQuery={searchQuery}
                  trendingTracks={trendingTracks}
                  recommendationShelves={recommendationShelves}
                  recommendedAlbums={recommendedAlbums}
                  searchOverview={searchOverview}
                  searchTracksLoading={searchQuery.trim().length >= 2 && searchTracksLoading}
                  searchAlbumsLoading={searchQuery.trim().length >= 2 && searchAlbumsLoading}
                  searchArtistsLoading={searchQuery.trim().length >= 2 && searchArtistsLoading}
                  likedTracks={likedTracks}
                  historyTracks={historyTracks}
                  queueTracks={queue}
                  playlists={playlists}
                  currentTrackKey={currentKey}
                  isPlaying={isPlaying}
                  isLoading={isLoading}
                  error={error}
                  likedIds={likedIds}
                  onSelectSection={setSection}
                  onPlayTrack={(track, list) => void playTrackItem(track, list)}
                  onOpenAlbum={(album) => handleOpenAlbum(album, false)}
                  onPlayAlbum={(album) => handleOpenAlbum(album, true)}
                  onQueueTrack={handleQueueTrack}
                  onQueueShelf={handleQueueShelf}
                  onSelectArtist={(name) => void handleOpenArtist(name)}
                  onToggleLike={(track) => void handleToggleLike(track)}
                  onClearHistory={() => void handleClearHistory()}
                  onAddTrackToPlaylist={(playlistId, track) =>
                    void handleAddTrackToPlaylist(playlistId, track)
                  }
                  onQuickCreatePlaylistAndAdd={(name, track) =>
                    void handleQuickCreatePlaylistAndAdd(name, track)
                  }
                />
              </div>
            </div>
          )}

          <LibraryDock
            expanded={libraryOpen}
            likedTracks={likedTracks}
            trendingTracks={trendingTracks}
            localTracks={localTracks}
            playlists={playlists}
            selectedPlaylistId={activePlaylist?.id ?? null}
            activeFilter={sidebarFilter}
            currentTrackKey={currentKey}
            isPlaying={isPlaying}
            onToggleExpanded={setLibraryOpen}
            onSelectFilter={handleSelectFilter}
            onOpenLikesTab={() => {
              artistRequestIdRef.current += 1;
              setIsArtistLoading(false);
              setActiveAlbum(null);
              setActiveArtist(null);
              setActivePlaylist(null);
              setSection('Curtidas');
            }}
            onSelectPlaylist={(id) => void handleSelectPlaylist(id)}
            onCreatePlaylist={handleCreatePlaylist}
            onFocusSearch={() => searchInputRef.current?.focus()}
            onImportLocalFiles={handleImportLocalFiles}
            onPlayTrack={(track, list) => void playTrackItem(track, list)}
          />
        </div>

        {panel !== null && (
          <NowPlayingPanel
            panel={panel}
            track={currentTrack}
            currentTime={currentTime}
            lyrics={activeLyrics}
            isLiked={isCurrentLiked}
            queue={queue}
            playlists={playlists}
            onClose={() => setPanel(null)}
            onToggleLike={(track) => void handleToggleLike(track)}
            onAddTrackToPlaylist={(playlistId, track) =>
              void handleAddTrackToPlaylist(playlistId, track)
            }
            onPlayTrack={(track, list) => void playTrackItem(track, list)}
            onMoveQueueItem={handleMoveQueueItem}
            onRemoveQueueItem={handleRemoveQueueItem}
            onSelectArtist={(name) => void handleOpenArtist(name)}
            onItemPress={handleNowPlayingItemPress}
          />
        )}
      </div>

      <div className="relative z-20">
        <PlayerBar
          track={currentTrack}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          shuffle={shuffle}
          repeat={repeat}
          isLiked={isCurrentLiked}
          panel={panel}
          volume={volume}
          muted={muted}
          onToggleLike={(track) => void handleToggleLike(track)}
          onToggleShuffle={() => setShuffle((prev) => !prev)}
          onPrev={handlePrev}
          onTogglePlayPause={handleTogglePlayPause}
          onNext={() => handleNext(false)}
          onCycleRepeat={() =>
            setRepeat((prev) =>
              prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off',
            )
          }
          onSeek={handleSeek}
          onTogglePanel={handleTogglePanel}
          onToggleSidebarPanel={handleToggleSidebarPanel}
          onToggleMute={() => setMuted((prev) => !prev)}
          onChangeVolume={(val) => {
            setMuted(false);
            setVolume(val);
          }}
        />
      </div>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(auth) => void handleAuthenticated(auth)}
      />
    </div>
  );
}

export default App;