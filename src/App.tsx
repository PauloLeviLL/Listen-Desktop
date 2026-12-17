import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { Check, Download, ListPlus, Play, X } from 'lucide-react';
import { AccountSettingsPage } from './components/AccountSettingsPage.tsx';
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
import { PlaylistStudioPage } from './components/PlaylistStudioPage.tsx';
import { PublicListenUserPage } from './components/PublicListenUserPage.tsx';
import { TopBar } from './components/TopBar.tsx';
import { FlowButton } from './components/ui/flow-button';
import { IconButton } from './components/ui/icon-button';
import { WarpGradient } from './components/ui/warp-gradient.tsx';
import { useAlbumArtworkTheme } from './hooks/useAlbumArtworkTheme.ts';
import { AlbumArt } from './covers';
import {
  addTrackToPlaylist,
  checkRemoteTrackAvailability,
  clearPlaybackHistory,
  createPlaylist,
  deletePlaylist,
  formatTime,
  FollowedTrackLikersRequestGuard,
  getArtistProfile,
  getArtistAlbums,
  getAlbumTracklist,
  getCurrentUser,
  getMyPublicProfile,
  getPublicListenUser,
  getFollowedTrackLikers,
  getLikedTracks,
  getPlaybackHistory,
  getPlaybackSession,
  getPlaylistDetail,
  getPlaylists,
  getRecommendations,
  getStoredToken,
  getTrackKey,
  isCurrentSearchRequest,
  getTrackLyrics,
  getTrendingTracks,
  prefetchArtistProfile,
  recordListeningEvent,
  recordPlaybackHistory,
  recordSearchQuery,
  removeTrackFromPlaylist,
  reorderPlaylistTracks,
  resolveTrackDownloadUrl,
  resolveTrackPlayback,
  savePlaybackSession,
  searchListenUsers,
  searchCatalogOverview,
  setStoredToken,
  streamCatalogSearch,
  toggleLikeTrack,
  updatePlaylist,
  type ArtistProfile,
  type AuthResponse,
  type AuthUser,
  type FollowedTrackLikersResponse,
  type CatalogSearchOverview,
  type CatalogTrack,
  type LyricLine,
  type PlaylistDetail,
  type PlaylistSummary,
  type PublicListenUser,
  type RecommendationShelf,
  type RecommendedAlbum,
  type RepeatMode,
} from './services/listenApi';
import { useQueueBridge } from './hooks/useQueueBridge';
import { startTrackRadioForPlayback, TrackRadioLoader, waitForTrackRadioBeforeNext, type TrackRadioUiState } from './services/trackRadio';
import { PlaybackFailureRecovery } from './services/playbackFailureRecovery';
import { TRACK_RADIO_ENABLED } from './config/trackRadio';
import {
  cacheAudioFromStream,
  downloadedRecordToCatalogTrack,
} from './services/mediaStorage';
import {
  computeCollectionSummary,
  getAlbumCollectionId,
  offlineDownloadManager,
  type OfflineLibrarySnapshot,
} from './services/offlineDownloads';
import {
  PlaybackEndEventGuard,
  PlaybackManager,
  type PlaybackLifecycleState,
  type PlaybackModality,
} from './services/playbackManager';
import { setSavedPlaylistCover } from './services/playlistCoverStorage';
import { getAppElapsedMs, recordPerformance, setPlaybackMetricsActive } from './services/performanceMetrics';
import { createSearchPerformanceTracker } from './services/searchPerformance';
import {
  DEFAULT_ACCOUNT_PREFERENCES,
  readAccountPreferences,
  type AccountPreferences,
} from './services/accountPreferences';
import {
  extractYouTubeVideoId,
  ListenYouTubeEmbedAdapter,
} from './services/youtubeEmbedAdapter';
import { NavigationHistory, type NavigationAvailability } from './services/navigationHistory';

type AppNavigationLocation =
  | { type: 'catalog'; section: SectionTab; searchQuery: string }
  | { type: 'album'; album: RecommendedAlbum }
  | { type: 'artist'; name: string }
  | { type: 'public-user'; username: string }
  | { type: 'playlist'; id: string }
  | { type: 'create-playlist' }
  | { type: 'account' };

function getAppNavigationKey(location: AppNavigationLocation): string {
  switch (location.type) {
    case 'catalog': return `catalog:${location.section}`;
    case 'album': return `album:${location.album.id}`;
    case 'artist': return `artist:${location.name.toLocaleLowerCase()}`;
    case 'public-user': return `public-user:${location.username.toLocaleLowerCase()}`;
    case 'playlist': return `playlist:${location.id}`;
    case 'create-playlist': return 'create-playlist';
    case 'account': return 'account';
  }
}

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
  const [appNavigation] = useState(() => typeof window === 'undefined'
    ? null
    : new NavigationHistory(window.history, window, getAppNavigationKey));
  const [navigationAvailability, setNavigationAvailability] = useState<NavigationAvailability>({
    canGoBack: false,
    canGoForward: false,
  });
  const restoringNavigationKeyRef = useRef<string | null>(null);
  const restoreNavigationHandlerRef = useRef<(location: AppNavigationLocation) => void>(() => {});
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const lastPanelRef = useRef<PanelTab>('nowPlaying');
  const reportedCompletionKeyRef = useRef<string | null>(null);
  const searchRequestIdRef = useRef(0);
  const searchMetricsRef = useRef<ReturnType<typeof createSearchPerformanceTracker> | null>(null);
  const playbackStartAtRef = useRef<number | null>(null);
  const albumOpenStartAtRef = useRef<number | null>(null);
  const playlistOpenStartAtRef = useRef<number | null>(null);
  const artistRequestIdRef = useRef(0);
  const publicUserRequestIdRef = useRef(0);
  const publicUserRequestControllerRef = useRef<AbortController | null>(null);
  const albumTracklistRequestIdRef = useRef(0);
  const albumTracklistControllerRef = useRef<AbortController | null>(null);
  const artistRequestStartedAtRef = useRef(0);
  const homeAlbumsRequestIdRef = useRef(0);
  const playbackRequestIdRef = useRef(0);
  const playbackActivityVersionRef = useRef(0);
  const audioCacheControllerRef = useRef<AbortController | null>(null);
  const consumedDeepLinkTokensRef = useRef<Set<string>>(new Set());

  const initialAccountPreferences = useMemo(() => {
    try {
      return readAccountPreferences();
    } catch {
      return DEFAULT_ACCOUNT_PREFERENCES;
    }
  }, []);

  const playbackManagerRef = useRef<PlaybackManager | null>(null);
  const embedAdapterRef = useRef<ListenYouTubeEmbedAdapter | null>(null);
  const currentTrackSyncRef = useRef<string | null>(null);
  const currentTrackRef = useRef<CatalogTrack | null>(null);
  const playbackEndEventGuardRef = useRef(new PlaybackEndEventGuard());
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const shuffleRef = useRef(false);
  const repeatRef = useRef<RepeatMode>('off');
  const currentUserRef = useRef<AuthUser | null>(null);
  const flushTrackTelemetryRef = useRef<
    (
      track: CatalogTrack | null,
      listenedSec: number,
      totalSec: number,
      endedNaturally: boolean,
    ) => void
  >(() => {});
  const persistSessionNowRef = useRef<(posSeconds?: number) => void>(() => {});
  const pushTrackToHistoryRef = useRef<(track: CatalogTrack) => void>(() => {});
  const handleNextRef = useRef<(auto?: boolean, endedTrack?: CatalogTrack) => void>(() => {});

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [trendingTracks, setTrendingTracks] = useState<CatalogTrack[]>([]);
  const [recommendationShelves, setRecommendationShelves] = useState<RecommendationShelf[]>([]);
  const [recommendedAlbums, setRecommendedAlbums] = useState<RecommendedAlbum[]>([]);
  const [homeAlbumsStatus, setHomeAlbumsStatus] = useState<'loading' | 'success' | 'empty' | 'error' | 'unavailable'>('loading');
  const [activeAlbum, setActiveAlbum] = useState<RecommendedAlbum | null>(null);
  const [albumTracklistStatus, setAlbumTracklistStatus] = useState<'idle' | 'loading' | 'loaded' | 'partial' | 'empty' | 'unavailable' | 'error' | 'timeout'>('idle');
  const [activeArtist, setActiveArtist] = useState<ArtistProfile | null>(null);
  const [isArtistLoading, setIsArtistLoading] = useState(false);
  const [artistAlbumsStatus, setArtistAlbumsStatus] = useState<'loading' | 'success' | 'empty' | 'error' | 'timeout'>('success');
  const [artistAlbumsRetry, setArtistAlbumsRetry] = useState(0);
  const [searchOverview, setSearchOverview] = useState<CatalogSearchOverview>(EMPTY_OVERVIEW);
  const [searchTracksLoading, setSearchTracksLoading] = useState(false);
  const [searchAlbumsLoading, setSearchAlbumsLoading] = useState(false);
  const [searchArtistsLoading, setSearchArtistsLoading] = useState(false);
  const [searchUsers, setSearchUsers] = useState<PublicListenUser[]>([]);
  const [searchUsersLoading, setSearchUsersLoading] = useState(false);
  const [searchUsersError, setSearchUsersError] = useState<string | null>(null);
  const [activePublicUsername, setActivePublicUsername] = useState<string | null>(null);
  const [activePublicUser, setActivePublicUser] = useState<PublicListenUser | null>(null);
  const [myPublicProfile, setMyPublicProfile] = useState<PublicListenUser | null>(null);
  const myPublicUsernameRef = useRef<string | null>(null);
  const [isPublicUserLoading, setIsPublicUserLoading] = useState(false);
  const [publicUserError, setPublicUserError] = useState<string | null>(null);
  const [likedTracks, setLikedTracks] = useState<CatalogTrack[]>([]);
  const [historyTracks, setHistoryTracks] = useState<CatalogTrack[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

  const [offlineSnapshot, setOfflineSnapshot] = useState<OfflineLibrarySnapshot>(() =>
    offlineDownloadManager.getSnapshot(),
  );

  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [activePlaylist, setActivePlaylist] = useState<PlaylistDetail | null>(null);
  const [creatingPlaylistPage, setCreatingPlaylistPage] = useState(false);

  const queueBridge = useQueueBridge([]);
  const queue = queueBridge.manual;
  const trackRadioLoaderRef = useRef(new TrackRadioLoader());
  const [trackRadioState, setTrackRadioState] = useState<TrackRadioUiState>({ status: 'idle', seedKey: null });
  const playbackFailureRecoveryRef = useRef(new PlaybackFailureRecovery(8));
  const [currentTrack, setCurrentTrack] = useState<CatalogTrack | null>(null);
  const [followedLikersState, setFollowedLikersState] = useState<{
    cacheKey: string;
    data: FollowedTrackLikersResponse;
  } | null>(null);
  const followedLikersRequestGuardRef = useRef(new FollowedTrackLikersRequestGuard());
  const [playbackState, setPlaybackState] = useState<PlaybackLifecycleState>('idle');
  const [playbackModality, setPlaybackModality] =
    useState<PlaybackModality>('UNAVAILABLE');
  const [lyricsState, setLyricsState] = useState<{
    trackKey: string | null;
    lines: LyricLine[];
  }>({ trackKey: null, lines: [] });
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [volume, setVolume] = useState(initialAccountPreferences.defaultVolume);
  const [muted, setMuted] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(initialAccountPreferences.reduceMotion);

  const [section, setSection] = useState<SectionTab>('Tudo');
  const previousSectionRef = useRef(section);
  const sectionChangeAtRef = useRef<number | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [sidebarFilter, setSidebarFilter] = useState<SidebarFilter | null>(null);
  const [panel, setPanel] = useState<PanelTab | null>('nowPlaying');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);

  useEffect(() => {
    if (previousSectionRef.current !== section) {
      recordPerformance('page_section_commit', sectionChangeAtRef.current === null ? 0 : performance.now() - sectionChangeAtRef.current, {
        from: previousSectionRef.current,
        to: section,
      });
      previousSectionRef.current = section;
      sectionChangeAtRef.current = null;
    }
  }, [section]);

  useEffect(() => {
    const tracker = searchMetricsRef.current;
    if (!tracker) return;
    if (searchOverview.tracks.length === 0 && searchOverview.albums.length === 0 && searchOverview.artists.length === 0) return;
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => tracker.firstVisualUpdate());
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, [searchOverview]);

  useEffect(() => {
    if (!activeAlbum || albumOpenStartAtRef.current === null) return;
    recordPerformance('album_open_to_commit', performance.now() - albumOpenStartAtRef.current, { tracks: activeAlbum.tracks.length });
    albumOpenStartAtRef.current = null;
  }, [activeAlbum]);

  useEffect(() => {
    if (activeAlbum !== null || !albumTracklistControllerRef.current) return;
    albumTracklistRequestIdRef.current += 1;
    albumTracklistControllerRef.current.abort();
    albumTracklistControllerRef.current = null;
  }, [activeAlbum]);

  useEffect(() => {
    if (!activePlaylist || playlistOpenStartAtRef.current === null) return;
    recordPerformance('playlist_open_to_commit', performance.now() - playlistOpenStartAtRef.current, { tracks: activePlaylist.tracks.length });
    playlistOpenStartAtRef.current = null;
  }, [activePlaylist]);

  const handleSectionChange = useCallback((next: SectionTab) => {
    sectionChangeAtRef.current = performance.now();
    setSection(next);
  }, []);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
    const last = currentTrackSyncRef.current;
    const next = currentTrack ? getTrackKey(currentTrack) : null;
    if (last === next) return;
    currentTrackSyncRef.current = next;
    queueBridge.setCurrentTrack(currentTrack);
  }, [currentTrack, queueBridge.setCurrentTrack]);

  const applyResolvedTrackMetadata = useCallback((resolved: CatalogTrack) => {
    setCurrentTrack((current) => current && getTrackKey(current) === getTrackKey(resolved)
      ? { ...current, artist: resolved.artist, title: resolved.title }
      : current);
  }, []);

  useEffect(() => trackRadioLoaderRef.current.subscribe(setTrackRadioState), []);

  useEffect(() => {
    if (!TRACK_RADIO_ENABLED || !currentTrack || !isPlaying) return;
    const loader = trackRadioLoaderRef.current;
    void loader.ensureLoaded(currentTrack, queueBridge.manager, 5, queueBridge.refresh, applyResolvedTrackMetadata);
  }, [currentTrack, isPlaying, queueBridge.manager, queueBridge.refresh, queueBridge.auto.length, applyResolvedTrackMetadata]);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  useEffect(() => {
    shuffleRef.current = shuffle;
  }, [shuffle]);

  useEffect(() => {
    repeatRef.current = repeat;
  }, [repeat]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const currentUserId = currentUser?.id;

  useEffect(() => {
    if (!currentUserId) {
      myPublicUsernameRef.current = null;
      return;
    }
    if (!getStoredToken()) return;
    let active = true;
    void getMyPublicProfile()
      .then((profile) => {
        if (!active) return;
        myPublicUsernameRef.current = profile.username;
        setMyPublicProfile(profile);
      })
      .catch(() => {
        // O perfil público próprio é opcional para busca e navegação.
      });
    return () => {
      active = false;
    };
  }, [currentUserId]);

  const myPublicUsername = currentUser && myPublicProfile ? myPublicProfile.username : null;

  const currentKey = currentTrack ? getTrackKey(currentTrack) : null;
  const artworkTheme = useAlbumArtworkTheme(currentKey, currentTrack?.artworkUrl);
  const followedLikersCacheKey = currentUser && currentKey
    ? `${currentUser.id}:${currentKey}`
    : null;
  const followedTrackLikers = followedLikersCacheKey && followedLikersState?.cacheKey === followedLikersCacheKey
    ? followedLikersState.data
    : null;
  const currentTrackProvider = currentTrack?.provider;
  const currentTrackExternalId = currentTrack?.externalId;
  const currentTrackIsLocal = currentTrack?.isLocal;

  useEffect(() => {
    const requestGuard = followedLikersRequestGuardRef.current;
    const requestVersion = requestGuard.start();
    if (!currentTrackProvider || !currentTrackExternalId || currentTrackIsLocal || !currentUser?.id || !getStoredToken()) {
      return () => requestGuard.cancel(requestVersion);
    }

    const requestCacheKey = `${currentUser.id}:${getTrackKey({ provider: currentTrackProvider, externalId: currentTrackExternalId })}`;
    void getFollowedTrackLikers(currentUser.id, currentTrackProvider, currentTrackExternalId)
      .then((data) => {
        if (requestGuard.isCurrent(requestVersion)) {
          setFollowedLikersState({ cacheKey: requestCacheKey, data });
        }
      })
      .catch(() => {
        // Social metadata is optional and cannot affect playback.
      });

    return () => requestGuard.cancel(requestVersion);
  }, [currentKey, currentTrackProvider, currentTrackExternalId, currentTrackIsLocal, currentUser?.id]);

  const activeLyrics =
    !currentTrack || currentTrack.isLocal || lyricsState.trackKey !== currentKey
      ? []
      : lyricsState.lines;

  const combinedLocalTracks = useMemo(() => {
    const merged: CatalogTrack[] = [];
    const seen = new Set<string>();

    for (const imp of offlineSnapshot.importedTracks) {
      const k = getTrackKey(imp);
      if (!seen.has(k)) {
        seen.add(k);
        merged.push(imp);
      }
    }

    for (const key of offlineSnapshot.standaloneTrackKeys) {
      if (seen.has(key)) continue;
      const entry = offlineSnapshot.trackEntries[key];
      const rec = offlineSnapshot.downloadedRecords[key];
      if (rec && rec.sizeBytes >= 1024 && (!entry || entry.status === 'completed')) {
        seen.add(key);
        merged.push(downloadedRecordToCatalogTrack(rec));
      } else if (entry) {
        seen.add(key);
        merged.push({ ...entry.track, isLocal: false });
      }
    }

    return merged;
  }, [offlineSnapshot]);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    const unsub = offlineDownloadManager.subscribe(() => {
      setOfflineSnapshot(offlineDownloadManager.getSnapshot());
    });
    void offlineDownloadManager.initialize();
    return () => {
      unsub();
      offlineDownloadManager.dispose();
    };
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

  const persistSessionNow = useCallback(
    (posSeconds?: number) => {
      if (!currentUser || !getStoredToken()) return;
      const managerSnap = playbackManagerRef.current?.getSnapshot();
      const effectivePos =
        typeof posSeconds === 'number'
          ? posSeconds
          : managerSnap?.currentTime ?? currentTime;

      const safeTrack =
        currentTrack && !currentTrack.isLocal ? currentTrack : null;

      void savePlaybackSession({
        currentTrack: safeTrack,
        positionSeconds: Math.max(0, Math.floor(effectivePos)),
        shuffle,
        repeatMode: repeat,
        queue: queueBridge.manual.filter((item) => !item.isLocal),
      }).catch(() => {});
    },
    [currentUser, currentTrack, currentTime, shuffle, repeat, queue],
  );

  useEffect(() => {
    persistSessionNowRef.current = persistSessionNow;
  }, [persistSessionNow]);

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
          .then(() => getRecommendations(true))
          .then((r) => {
            setRecommendationShelves(Array.isArray(r?.shelves) ? r.shelves : []);
            setRecommendedAlbums(Array.isArray(r?.albums) ? r.albums : []);
          })
          .catch(() => {});
      }
    },
    [],
  );

  useEffect(() => {
    flushTrackTelemetryRef.current = flushTrackTelemetry;
  }, [flushTrackTelemetry]);

  const pushTrackToHistory = useCallback((track: CatalogTrack) => {
    if (track.isLocal || !getStoredToken()) return;

    const targetKey = getTrackKey(track);
    setHistoryTracks((prev) => {
      const filtered = prev.filter((item) => getTrackKey(item) !== targetKey);
      return [track, ...filtered].slice(0, 30);
    });

    void recordPlaybackHistory(track).catch(() => {});
  }, []);

  useEffect(() => {
    pushTrackToHistoryRef.current = pushTrackToHistory;
  }, [pushTrackToHistory]);

  const playTrackItem = useCallback(
    async (track: CatalogTrack, nextQueue?: readonly CatalogTrack[], newPlaybackSession = true, origin: 'manual' | 'automatic' | 'direct' = 'direct') => {
      const manager = playbackManagerRef.current;
      if (!manager) return;

      const targetKey = getTrackKey(track);
      const activeTrack = currentTrackRef.current;
      const currentTrackKey = activeTrack ? getTrackKey(activeTrack) : null;
      queueBridge.setCurrentTrackOrigin(origin);

      if (nextQueue && nextQueue.length > 0) {
        queueBridge.setManual([...nextQueue]);
      }

      const snap = manager.getSnapshot();
      if (
        targetKey === currentTrackKey &&
        snap.state !== 'idle' &&
        snap.state !== 'unavailable' &&
        snap.state !== 'error'
      ) {
        await manager.togglePlayPause();
        return;
      }

      if (newPlaybackSession) {
        playbackFailureRecoveryRef.current.beginSession();
        trackRadioLoaderRef.current.beginPlaybackSession(track);
        queueBridge.clearAuto('new-playback-session');
      }

      if (activeTrack && snap.currentTime > 0) {
        flushTrackTelemetryRef.current(
          activeTrack,
          snap.currentTime,
          snap.duration || durationRef.current,
          false,
        );
      }

      const reqId = ++playbackRequestIdRef.current;
      const playbackRequestedAt = performance.now();
      playbackStartAtRef.current = playbackRequestedAt;
      reportedCompletionKeyRef.current = null;
      audioCacheControllerRef.current?.abort();
      audioCacheControllerRef.current = null;
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.durationSeconds || 0);
      setError(null);

      await manager.playTrack(track);
      recordPerformance('playback_request_to_ready', performance.now() - playbackRequestedAt, {
        state: manager.getSnapshot().state,
        local: track.isLocal ?? false,
      });
      playbackStartAtRef.current = null;
      if (reqId !== playbackRequestIdRef.current) return;

      const afterSnap = manager.getSnapshot();
      if (afterSnap.state === 'playing' && !track.isLocal) {
        pushTrackToHistoryRef.current(track);
      } else if (
        (afterSnap.state === 'unavailable' || afterSnap.state === 'error') &&
        afterSnap.errorMessage
      ) {
        setError(afterSnap.errorMessage);
      }
    },
    [queueBridge.clearAuto, queueBridge.setCurrentTrackOrigin, queueBridge.setManual],
  );

  const handleNext = useCallback(
    async (auto = false, endedTrack?: CatalogTrack) => {
      const active = currentTrackRef.current;
      const list = queue;
      const endedRequestId = playbackRequestIdRef.current;
      const endedActivityVersion = playbackActivityVersionRef.current;
      const endedTrackKey = active ? getTrackKey(active) : null;

      if (auto) {
        if (endedTrack && getTrackKey(endedTrack) !== endedTrackKey) {
          console.info('[TrackRadio] stale ended event ignored', {
            playbackRequestId: endedRequestId,
            endedTrack: getTrackKey(endedTrack),
            currentTrack: endedTrackKey,
          });
          return;
        }
        if (!playbackEndEventGuardRef.current.claim(endedRequestId)) {
          console.info('[TrackRadio] duplicate ended event ignored', { playbackRequestId: endedRequestId, track: endedTrackKey });
          return;
        }
      }

      const waitForRadioAndContinue = async (selectNext?: () => CatalogTrack | null): Promise<boolean> => {
        if (!auto || !trackRadioLoaderRef.current.hasPendingLoad()) return false;

        console.info('[TrackRadio] automatic advance waiting for recommendations', {
          playbackRequestId: endedRequestId,
          track: endedTrackKey,
        });
        const result = await waitForTrackRadioBeforeNext(
          trackRadioLoaderRef.current,
          () => playbackRequestIdRef.current === endedRequestId
            && playbackActivityVersionRef.current === endedActivityVersion
            && (currentTrackRef.current ? getTrackKey(currentTrackRef.current) : null) === endedTrackKey,
          selectNext ?? (() => queueBridge.nextExcluding(playbackFailureRecoveryRef.current.rejectedKeys())),
        );
        if (!result.waited) return false;

        if (!result.isCurrent) {
          console.info('[TrackRadio] automatic advance discarded after playback changed', {
            playbackRequestId: endedRequestId,
            track: endedTrackKey,
          });
          return true;
        }

        const before = queueBridge.manager.snapshot();
        const nextTrack = result.next;
        if (nextTrack) {
          const source = before.manual.some((item) => getTrackKey(item) === getTrackKey(nextTrack))
            ? 'manual'
            : 'automatic';
          console.info('[TrackRadio] automatic advance resumed', {
            playbackRequestId: endedRequestId,
            selected: getTrackKey(nextTrack),
            source,
          });
          if (active) {
            const snap = playbackManagerRef.current?.getSnapshot();
            flushTrackTelemetryRef.current(
              active,
              snap?.currentTime || currentTimeRef.current,
              snap?.duration || durationRef.current,
              true,
            );
          }
          if (source === 'automatic') queueBridge.clearManual();
          void playTrackItem(nextTrack, undefined, false, source);
        } else {
          setIsPlaying(false);
        }
        return true;
      };

      if (TRACK_RADIO_ENABLED && list.length === 0) {
        const before = queueBridge.manager.snapshot();
        const nextTrack = queueBridge.nextExcluding(playbackFailureRecoveryRef.current.rejectedKeys());
        console.info('[TrackRadio] automatic queue consume attempt', {
          reason: 'manual-queue-empty',
          manualQueueSize: before.manual.length,
          automaticQueueSize: before.auto.length,
          consumedFrom: nextTrack
            ? before.manual.some((item) => getTrackKey(item) === getTrackKey(nextTrack)) ? 'manual' : 'automatic'
            : 'none',
          selected: nextTrack ? getTrackKey(nextTrack) : null,
          outcome: nextTrack ? 'selected' : before.auto.length > 0 ? 'all-candidates-excluded' : 'automatic-queue-empty',
        });
        if (nextTrack) {
          if (active) {
            const snap = playbackManagerRef.current?.getSnapshot();
            flushTrackTelemetryRef.current(
              active,
              snap?.currentTime || currentTimeRef.current,
              snap?.duration || durationRef.current,
              auto,
            );
          }
          const selectedFromManual = before.manual.some((item) => getTrackKey(item) === getTrackKey(nextTrack));
          const source = selectedFromManual ? 'manual' : 'automatic';
          void playTrackItem(nextTrack, undefined, source !== 'automatic' && !auto, source);
          return;
        }
        if (await waitForRadioAndContinue()) return;
      }

      if (!active || list.length === 0) return;

      const snap = playbackManagerRef.current?.getSnapshot();
      flushTrackTelemetryRef.current(
        active,
        snap?.currentTime || currentTimeRef.current,
        snap?.duration || durationRef.current,
        auto,
      );

      if (auto && repeatRef.current === 'one') {
        reportedCompletionKeyRef.current = null;
        void playTrackItem(active, undefined, !auto, 'automatic');
        return;
      }

      const activeTrackKey = getTrackKey(active);
      const rejected = playbackFailureRecoveryRef.current.rejectedKeys();

      if (shuffleRef.current) {
        const candidates = list.filter((t) => getTrackKey(t) !== activeTrackKey && !rejected.has(getTrackKey(t)));
        if (candidates.length > 0) {
          const picked = candidates[Math.floor(Math.random() * candidates.length)];
          void playTrackItem(picked, undefined, !auto);
          return;
        }
      }

      const idx = list.findIndex((t) => getTrackKey(t) === activeTrackKey);
      const isLast = idx >= list.length - 1;

      if (isLast && repeatRef.current === 'off') {
        if (TRACK_RADIO_ENABLED) {
          const before = queueBridge.manager.snapshot();
          const pendingManual = queueBridge.nextManualAfterCurrentExcluding(rejected);
          if (pendingManual) {
            console.info('[TrackRadio] automatic queue consume skipped', {
              reason: 'manual-queue-has-priority',
              automaticQueueSize: before.auto.length,
              selected: getTrackKey(pendingManual),
            });
            void playTrackItem(pendingManual, undefined, false, 'manual');
            return;
          }
          const nextRecommendation = queueBridge.consumeAutoExcluding(rejected);
          console.info('[TrackRadio] automatic queue consume attempt', {
            reason: 'manual-queue-exhausted',
            automaticQueueSize: before.auto.length,
            selected: nextRecommendation ? getTrackKey(nextRecommendation) : null,
            outcome: nextRecommendation ? 'selected' : before.auto.length > 0 ? 'all-candidates-excluded' : 'automatic-queue-empty',
          });
          if (nextRecommendation) {
            queueBridge.clearManual();
            void playTrackItem(nextRecommendation, undefined, false, 'automatic');
            return;
          }
        }
        if (auto) {
          if (await waitForRadioAndContinue(() =>
            queueBridge.nextManualAfterCurrentExcluding(
              rejected,
              shuffleRef.current,
              repeatRef.current === 'all',
            ) ?? queueBridge.consumeAutoExcluding(rejected))) return;
          setIsPlaying(false);
          return;
        }
      }

      const candidates = list.filter((t) => !rejected.has(getTrackKey(t)));
      if (candidates.length === 0) return;
      const candidateIndex = candidates.findIndex((t) => getTrackKey(t) === activeTrackKey);
      const nextIndex = candidateIndex >= 0 ? (candidateIndex + 1) % candidates.length : 0;
      void playTrackItem(candidates[nextIndex], undefined, !auto);
    },
    [playTrackItem, queue, queueBridge],
  );

  useEffect(() => {
    handleNextRef.current = handleNext;
  }, [handleNext]);

  useEffect(() => {
    const manager = new PlaybackManager({
      resolveRemotePlayback: async (track, signal) => {
        const resolved = await resolveTrackPlayback(track, signal);
        if (!resolved) return null;

        if (resolved.available === false || resolved.modality === 'UNAVAILABLE') {
          return {
            provider: resolved.provider || track.provider,
            externalId: resolved.externalId || track.externalId,
            available: false,
            modality: 'UNAVAILABLE',
            reason:
              resolved.reason ||
              'Nenhuma fonte reproduzível disponível para esta faixa.',
          };
        }

        if (resolved.modality === 'LICENSED STREAM' && resolved.streamUrl) {
          return {
            provider: resolved.provider || track.provider,
            externalId: resolved.externalId || track.externalId,
            available: true,
            modality: 'LICENSED STREAM',
            streamUrl: resolved.streamUrl,
            expiresAtUtc: resolved.expiresAtUtc ?? null,
          };
        }

        if (resolved.modality === 'YOUTUBE EMBED') {
          const videoId =
            (resolved.embedVideoId || '').trim() || extractYouTubeVideoId(track);
          if (videoId) {
            return {
              provider: resolved.provider || track.provider,
              externalId: resolved.externalId || track.externalId,
              available: true,
              modality: 'YOUTUBE EMBED',
              embedVideoId: videoId,
            };
          }
          return {
            provider: resolved.provider || track.provider,
            externalId: resolved.externalId || track.externalId,
            available: false,
            modality: 'UNAVAILABLE',
            reason:
              resolved.reason ||
              'Identificador de vídeo indisponível para reprodução incorporada.',
          };
        }

        return resolved;
      },
      checkRemoteAvailability: async (track, signal) => {
        return await checkRemoteTrackAvailability(track, signal);
      },
      onLoadedMetadata: (nextDuration) => {
        setDuration(nextDuration);
      },
      onTimeUpdate: (now, total, track) => {
        setCurrentTime(now);
        if (total > 0) {
          setDuration(total);
          if (!track.isLocal && now >= total * 0.8) {
            flushTrackTelemetryRef.current(track, now, total, false);
          }
        }
      },
      onPlay: (track, modality, fromLocalDisk) => {
        playbackActivityVersionRef.current += 1;
        playbackEndEventGuardRef.current.reset();
        playbackFailureRecoveryRef.current.markPlaying();
        trackRadioLoaderRef.current.markPlayed(track);
        void startTrackRadioForPlayback(
          TRACK_RADIO_ENABLED,
          track,
          trackRadioLoaderRef.current,
          queueBridge.manager,
          queueBridge.refresh,
          applyResolvedTrackMetadata,
        );
        if (playbackStartAtRef.current !== null) {
          recordPerformance('playback_request_to_play', performance.now() - playbackStartAtRef.current, {
            modality,
            local: fromLocalDisk,
          });
          playbackStartAtRef.current = null;
        }
        setPlaybackMetricsActive(true);
        setError(null);
        setIsPlaying(true);
        if (!track.isLocal) {
          pushTrackToHistoryRef.current(track);
          const sourceUrl = playbackManagerRef.current?.getSnapshot().sourceUrl;
          if (!fromLocalDisk && modality === 'LICENSED STREAM' && sourceUrl) {
            const proxyUrl = resolveTrackDownloadUrl({
              externalId: track.externalId,
              streamUrl: sourceUrl,
            });
            if (proxyUrl) {
              const controller = new AbortController();
              audioCacheControllerRef.current = controller;
              void cacheAudioFromStream(track, proxyUrl, controller.signal).then(
                () => {
                  if (audioCacheControllerRef.current === controller) {
                    audioCacheControllerRef.current = null;
                  }
                },
                () => {
                  if (audioCacheControllerRef.current === controller) {
                    audioCacheControllerRef.current = null;
                  }
                },
              );
            }
          }
        }
      },
      onPause: (pos) => {
        setPlaybackMetricsActive(false);
        setIsPlaying(false);
        persistSessionNowRef.current(pos);
      },
      onEnded: (track) => {
        setPlaybackMetricsActive(false);
        handleNextRef.current(true, track);
      },
      onError: (msg) => {
        setPlaybackMetricsActive(false);
        setIsPlaying(false);
        setError(msg);
      },
      onUnavailable: (msg) => {
        setPlaybackMetricsActive(false);
        setIsPlaying(false);
        setError(msg);
      },
      onDefinitiveFailure: (message, failedTrack) => {
        const active = currentTrackRef.current;
        const decision = playbackFailureRecoveryRef.current.rejectIfCurrent(
          getTrackKey(failedTrack),
          active ? getTrackKey(active) : null,
        );
        if (!decision) return;
        if (decision.duplicate || !decision.canAdvance) return;
        trackRadioLoaderRef.current.rejectTrack(failedTrack);
        const rejected = playbackFailureRecoveryRef.current.rejectedKeys();

        const nextManual = queueBridge.nextManualAfterCurrentExcluding(
          rejected,
          shuffleRef.current,
          repeatRef.current === 'all',
        );
        let next = nextManual;
        if (!next && TRACK_RADIO_ENABLED) next = queueBridge.nextExcluding(rejected);
        if (!next) {
          setIsPlaying(false);
          setError(message);
          return;
        }
        setError(message);
        void playTrackItem(next, undefined, false);
      },
    });

    const embedAdapter = new ListenYouTubeEmbedAdapter({
      onLoadedMetadata: (dur, track) => {
        manager.notifyEmbedLoadedMetadata(dur, track);
      },
      onTimeUpdate: (now, dur, track) => {
        manager.notifyEmbedTimeUpdate(now, dur, track);
      },
      onPlay: (track) => {
        manager.notifyEmbedPlay(track);
      },
      onPause: (pos, track) => {
        manager.notifyEmbedPause(pos, track);
      },
      onEnded: (track) => {
        manager.notifyEmbedEnded(track);
      },
      onError: (msg, track) => {
        manager.notifyEmbedFailure(msg, track, 'error');
      },
      onUnavailable: (msg, track) => {
        manager.notifyEmbedFailure(msg, track, 'unavailable');
      },
      onDefinitiveUnavailable: (msg, track) => {
        manager.notifyEmbedFailure(msg, track, 'definitive');
      },
    });

    manager.setYouTubeEmbedAdapter(embedAdapter);
    manager.setVolumeAndMute(80, false);

    playbackManagerRef.current = manager;
    embedAdapterRef.current = embedAdapter;

    const unsub = manager.subscribe((snap) => {
      setPlaybackState(snap.state);
      setPlaybackModality(snap.modality);
      setCurrentTime(snap.currentTime);
      if (snap.duration > 0) {
        setDuration(snap.duration);
      }
      setVolume(snap.volume0To100);
      setMuted(snap.muted);
      setIsPlaying(snap.state === 'playing');
      if (snap.track) {
        setCurrentTrack(snap.track);
      }
    });

    return () => {
      unsub();
      audioCacheControllerRef.current?.abort();
      audioCacheControllerRef.current = null;
      manager.setYouTubeEmbedAdapter(null);
      embedAdapter.dispose();
      manager.dispose();
      if (playbackManagerRef.current === manager) {
        playbackManagerRef.current = null;
      }
      if (embedAdapterRef.current === embedAdapter) {
        embedAdapterRef.current = null;
      }
    };
  }, []);

  const syncUserLibrary = useCallback(async (forceRefresh = false) => {
    const homeRequestId = ++homeAlbumsRequestIdRef.current;
    const startedAt = performance.now();
    setHomeAlbumsStatus('loading');
    const [likesData, playlistsData, historyData, recsData, sessionData] = await Promise.all([
      getLikedTracks(forceRefresh),
      getPlaylists(forceRefresh),
      getPlaybackHistory(forceRefresh),
      getRecommendations(forceRefresh).catch(() => {
        return null;
      }),
      getPlaybackSession().catch(() => null),
    ]);

    setLikedTracks(likesData);
    setLikedIds(new Set(likesData.map((item) => item.externalId)));
    setPlaylists(playlistsData);
    setHistoryTracks(historyData);
    if (homeRequestId === homeAlbumsRequestIdRef.current) {
      const receivedAlbums = Array.isArray(recsData?.albums) ? recsData.albums : [];
      const validAlbums = receivedAlbums.filter((album) => album?.tracks?.length > 0);
      setRecommendationShelves(Array.isArray(recsData?.shelves) ? recsData.shelves : []);
      setRecommendedAlbums(receivedAlbums);
      setHomeAlbumsStatus(!recsData ? 'error' : (receivedAlbums.length > 0 ? 'success' : 'empty'));
      console.info('[Perf.HomeAlbums] state_committed', {
        requested: 12,
        received: receivedAlbums.length,
        valid: validAlbums.length,
        durationMs: performance.now() - startedAt,
      });
    }

    if (sessionData) {
      if (sessionData.queue.length > 0) {
        queueBridge.setManual(sessionData.queue);
      }
      if (sessionData.currentTrack) {
        setCurrentTrack(sessionData.currentTrack);
        setCurrentTime(sessionData.positionSeconds || 0);
        setDuration(sessionData.currentTrack.durationSeconds || 0);
        await playbackManagerRef.current?.prepareSessionTrack(
          sessionData.currentTrack,
          sessionData.positionSeconds || 0,
        );
      }
      setShuffle(sessionData.shuffle);
      setRepeat(sessionData.repeatMode);
    }
  }, []);

  const handleRetryHomeAlbums = useCallback(() => {
    const homeRequestId = ++homeAlbumsRequestIdRef.current;
    setHomeAlbumsStatus('loading');
    void getRecommendations(true).then((data) => {
      if (homeRequestId !== homeAlbumsRequestIdRef.current) return;
      setRecommendationShelves(data.shelves);
      setRecommendedAlbums(data.albums);
      setHomeAlbumsStatus(data.albums.length ? 'success' : 'empty');
      console.info('[Perf.HomeAlbums] retry_state_committed', { requested: 12, received: data.albums.length });
    }).catch((err) => {
      console.warn('[Perf.HomeAlbums] retry_failed', { errorType: err instanceof Error ? err.name : 'UnknownError' });
      if (homeRequestId === homeAlbumsRequestIdRef.current) setHomeAlbumsStatus('error');
    });
  }, []);

  useEffect(() => {
    let active = true;

    async function loadInitial() {
      setIsInitialLoading(true);
      setError(null);
      const startedAt = performance.now();
      recordPerformance('app_first_effect', getAppElapsedMs());

      const token = getStoredToken();

      const trendingPromise = getTrendingTracks()
        .then((trendingData) => {
          if (!active) return;
          setTrendingTracks(trendingData);
          if (queue.length === 0) queueBridge.setManual(trendingData);
          recordPerformance('home_data_ready', performance.now() - startedAt, { items: trendingData.length });
        })
        .catch((err) => {
          if (!active) return;
          setError(err instanceof Error ? err.message : 'Erro ao conectar na API');
          recordPerformance('home_data_error', performance.now() - startedAt);
        });

      const userPromise = token
        ? getCurrentUser(token)
            .then(async (profile) => {
              if (!active) return;
              setCurrentUser(profile);
              await syncUserLibrary();
            })
            .catch(() => {
              setStoredToken(null);
              if (!active) return;
              setCurrentUser(null);
              setFollowedLikersState(null);
              setLikedTracks([]);
              setLikedIds(new Set());
              setPlaylists([]);
              setHistoryTracks([]);
              setRecommendationShelves([]);
              setRecommendedAlbums([]);
              setHomeAlbumsStatus('unavailable');
              setActiveAlbum(null);
              setActiveArtist(null);
              setIsArtistLoading(false);
              setActivePlaylist(null);
              setCreatingPlaylistPage(false);
            })
        : Promise.resolve().then(() => {
            if (active) setHomeAlbumsStatus('unavailable');
          });

      await trendingPromise;
      if (active) {
        setIsInitialLoading(false);
        recordPerformance('home_usable', performance.now() - startedAt);
      }
      const hydrationStartedAt = performance.now();
      await userPromise;
      if (active) recordPerformance('secondary_hydration_complete', performance.now() - hydrationStartedAt);
    }

    void loadInitial();
    return () => {
      active = false;
    };
  }, [syncUserLibrary]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    searchMetricsRef.current = null;
    if (trimmed.length < 2) return;

    const controller = new AbortController();
    const requestId = ++searchRequestIdRef.current;
    const searchStartedAt = performance.now();
    const correlationId = crypto.randomUUID();
    const searchMetrics = createSearchPerformanceTracker(correlationId, searchStartedAt);
    searchMetricsRef.current = searchMetrics;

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
      setSearchUsers([]);
      setSearchUsersLoading(true);
      setSearchUsersError(null);
      setError(null);

      void searchListenUsers(trimmed, controller.signal, myPublicUsernameRef.current)
        .then((users) => {
          if (!isCurrentSearchRequest(requestId, searchRequestIdRef.current, controller.signal)) return;
          setSearchUsers(users);
        })
        .catch(() => {
          if (!isCurrentSearchRequest(requestId, searchRequestIdRef.current, controller.signal)) return;
          setSearchUsersError('Não foi possível carregar usuários da Listen.');
        })
        .finally(() => {
          if (isCurrentSearchRequest(requestId, searchRequestIdRef.current, controller.signal)) {
            setSearchUsersLoading(false);
          }
        });

      let receivedAnyEvent = false;

      try {
        await streamCatalogSearch(
          trimmed,
          {
            onTracks: (tracks) => {
              if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
              receivedAnyEvent = true;
              searchMetrics.response('tracks', tracks.length);
              const unique = new Map<string, CatalogTrack>();
              for (const track of tracks) unique.set(`${track.provider.toLowerCase()}::${track.externalId}`, track);
              setSearchOverview((prev) => ({ ...prev, query: trimmed, tracks: [...unique.values()] }));
              setSearchTracksLoading(false);
            },
            onAlbums: (albums) => {
              if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
              receivedAnyEvent = true;
              searchMetrics.response('albums', albums.length);
              setSearchOverview((prev) => ({ ...prev, query: trimmed, albums }));
              setSearchAlbumsLoading(false);
            },
            onArtists: (artists) => {
              if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
              receivedAnyEvent = true;
              searchMetrics.response('artists', artists.length);
              setSearchOverview((prev) => ({ ...prev, query: trimmed, artists }));
              setSearchArtistsLoading(false);
              if (artists[0]?.name) {
                prefetchArtistProfile(artists[0].name);
              }
            },
            onDone: () => {
              if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
              searchMetrics.complete();
              setSearchTracksLoading(false);
              setSearchAlbumsLoading(false);
              setSearchArtistsLoading(false);
            },
          },
          controller.signal,
          correlationId,
        );
        if (!controller.signal.aborted && requestId === searchRequestIdRef.current) {
          searchMetrics.flowEnded();
        }

        if (!controller.signal.aborted && requestId === searchRequestIdRef.current) {
          void recordSearchQuery(trimmed).catch(() => {});
        }
      } catch (err) {
        if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;

        if (!receivedAnyEvent) {
          try {
            const overview = await searchCatalogOverview(trimmed, controller.signal, correlationId);
            if (controller.signal.aborted || requestId !== searchRequestIdRef.current) return;
            searchMetrics.response('overview');
            setSearchOverview(overview);
            searchMetrics.response('artists', overview.artists.length);
            searchMetrics.response('albums', overview.albums.length);
            searchMetrics.complete();
            searchMetrics.flowEnded();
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
          searchMetrics.flowEnded();
          setSearchTracksLoading(false);
          setSearchAlbumsLoading(false);
          setSearchArtistsLoading(false);
        }
      }
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, [searchQuery]);

  useEffect(() => {
    playbackManagerRef.current?.setVolumeAndMute(volume, muted);
  }, [volume, muted]);

  useEffect(() => {
    if (!currentUser || !getStoredToken()) return;

    const timer = window.setTimeout(() => {
      persistSessionNow();
    }, 800);

    return () => window.clearTimeout(timer);
  }, [currentUser, currentTrack, shuffle, repeat, queue, persistSessionNow]);

  useEffect(() => {
    if (!currentUser || !getStoredToken() || !isPlaying) return;

    const interval = window.setInterval(() => {
      persistSessionNow();
    }, 10000);

    return () => window.clearInterval(interval);
  }, [currentUser, isPlaying, persistSessionNow]);

  const handleDownloadTrack = useCallback((track: CatalogTrack) => {
    if (track.isLocal) return;
    offlineDownloadManager.enqueueStandaloneTrack(track, true);
    setSidebarFilter('Locais');
    setLibraryOpen(true);
  }, []);

  const handleDownloadAlbum = useCallback(
    (album: RecommendedAlbum) => {
      const validTracks = Array.isArray(album.tracks)
        ? album.tracks.filter((t) => !t.isLocal)
        : [];
      if (validTracks.length === 0) {
        notify('Este álbum não possui faixas para baixar.');
        return;
      }
      offlineDownloadManager.enqueueAlbum(album, false);
      setSidebarFilter('Locais');
      setLibraryOpen(true);
      notify(`Álbum "${album.title}" adicionado aos downloads`);
    },
    [notify],
  );

  const handleDownloadPlaylist = useCallback(
    (playlist: PlaylistDetail) => {
      const validTracks = Array.isArray(playlist.tracks)
        ? playlist.tracks.filter((t) => !t.isLocal)
        : [];
      if (validTracks.length === 0) {
        notify('Esta playlist não possui faixas para baixar.');
        return;
      }
      offlineDownloadManager.enqueuePlaylist(playlist, false);
      setSidebarFilter('Locais');
      setLibraryOpen(true);
      notify(`Playlist "${playlist.name}" adicionada aos downloads`);
    },
    [notify],
  );

  const handleOpenAlbum = useCallback(
    (album: RecommendedAlbum, autoplayFirst = false) => {
      albumOpenStartAtRef.current = performance.now();
      const albumTracks = Array.isArray(album.tracks) ? album.tracks : [];
      albumTracklistControllerRef.current?.abort();
      albumTracklistControllerRef.current = null;
      const requestId = ++albumTracklistRequestIdRef.current;
      artistRequestIdRef.current += 1;
      setIsArtistLoading(false);
      setActiveArtist(null);
      setActivePlaylist(null);
      setCreatingPlaylistPage(false);
      setSearchQuery('');
      setSearchOverview(EMPTY_OVERVIEW);
      setActiveAlbum({
        ...album,
        trackCount: album.trackCount || albumTracks.length,
        tracks: albumTracks,
      });

      if (autoplayFirst && albumTracks.length > 0) {
        void playTrackItem(albumTracks[0], albumTracks);
      }

      const needsTracklist = albumTracks.length === 0
        && album.tracksLoaded === false
        && Boolean(album.sourceProvider && album.sourceAlbumId);
      if (needsTracklist) {
        const controller = new AbortController();
        albumTracklistControllerRef.current = controller;
        setAlbumTracklistStatus('loading');
        const timeout = window.setTimeout(() => controller.abort(), 28_000);
        console.info('[Perf.AlbumTracklist] request_started', { albumId: album.id, provider: album.sourceProvider });
        void getAlbumTracklist(album, controller.signal)
          .then((payload) => {
            if (requestId !== albumTracklistRequestIdRef.current || controller.signal.aborted) return;
            const rawTracks = Array.isArray(payload.tracks) ? payload.tracks : [];
            const tracks = rawTracks.map((track) => ({
              ...track,
              artist: track.artist || album.artist,
              album: track.album || album.title,
              artworkUrl: track.artworkUrl || album.artworkUrl,
            }));
            console.info('[Perf.AlbumTracklist] response_received', {
              albumId: album.id,
              status: payload.status,
              tracks: tracks.length,
              expectedTracks: payload.expectedTracks,
            });
            setActiveAlbum((current) => current?.id === album.id
              ? {
                  ...current,
                  artworkUrl: current.artworkUrl || tracks[0]?.artworkUrl || '',
                  tracks,
                  trackCount: payload.expectedTracks || tracks.length || current.trackCount,
                  tracksLoaded: payload.status === 'loaded' || payload.status === 'empty',
                }
              : current);
            setAlbumTracklistStatus(payload.status);
            if (autoplayFirst && tracks.length > 0) void playTrackItem(tracks[0], tracks);
          })
          .catch((error: unknown) => {
            if (requestId !== albumTracklistRequestIdRef.current) return;
            const isTimeout = controller.signal.aborted;
            console.warn('[Perf.AlbumTracklist] request_failed', {
              albumId: album.id,
              errorType: error instanceof Error ? error.name : 'UnknownError',
              timeout: isTimeout,
            });
            setAlbumTracklistStatus(isTimeout ? 'timeout' : 'error');
          })
          .finally(() => {
            window.clearTimeout(timeout);
            if (albumTracklistControllerRef.current === controller) albumTracklistControllerRef.current = null;
          });
      } else if (albumTracks.length === 0 && album.tracksLoaded !== false) {
        setAlbumTracklistStatus('empty');
        notify('Este álbum não possui faixas carregadas');
      } else if (albumTracks.length > 0) {
        setAlbumTracklistStatus(album.tracksLoaded === false ? 'partial' : 'loaded');
      } else {
        setAlbumTracklistStatus('error');
      }
    },
    [notify, playTrackItem],
  );

  const handleRetryAlbumTracklist = useCallback(() => {
    if (!activeAlbum) return;
    handleOpenAlbum({ ...activeAlbum, tracks: [], tracksLoaded: false }, false);
  }, [activeAlbum, handleOpenAlbum]);

  const handleOpenArtist = useCallback(
    async (artistName: string) => {
      const clean = artistName.trim();
      if (!clean || clean === 'Arquivo Local') return;

      albumTracklistControllerRef.current?.abort();
      albumTracklistControllerRef.current = null;
      albumTracklistRequestIdRef.current += 1;
      const requestId = ++artistRequestIdRef.current;
      const matchedArtistCard = searchOverview.artists.find(
        (a) => a.name.toLowerCase() === clean.toLowerCase(),
      );

      setError(null);
      setActiveAlbum(null);
      setActivePlaylist(null);
      setCreatingPlaylistPage(false);
      setSearchQuery('');
      setSearchOverview(EMPTY_OVERVIEW);
      setActiveArtist(createLoadingArtistProfile(clean, matchedArtistCard?.avatarUrl ?? ''));
      setIsArtistLoading(true);
      artistRequestStartedAtRef.current = performance.now();
      console.info('[Perf.ArtistProfile] request_started', { artist: clean, requestId });
      setArtistAlbumsStatus('loading');
      console.info('[Perf.ArtistAlbums] request_dispatched', { artist: clean, requestId });
      void getArtistAlbums(clean, artistAlbumsRetry > 0)
        .then((albums) => {
          if (requestId !== artistRequestIdRef.current) return;
          setArtistAlbumsStatus(albums.length ? 'success' : 'empty');
          setActiveArtist((previous) => previous?.name.toLowerCase() === clean.toLowerCase()
            ? { ...previous, albums }
            : previous);
        })
        .catch((err) => {
          if (requestId !== artistRequestIdRef.current) return;
          console.warn('[Perf.ArtistAlbums] request_failed', {
            artist: clean,
            errorType: err instanceof Error ? err.name : 'UnknownError',
          });
          setArtistAlbumsStatus(err instanceof DOMException && err.name === 'TimeoutError' ? 'timeout' : 'error');
        });

      try {
        const profile = await getArtistProfile(clean);
        if (requestId !== artistRequestIdRef.current) return;
        console.info('[Perf.ArtistProfile] response_received', {
          artist: clean,
          tracks: profile.topTracks.length,
          singles: profile.singles.length,
          albums: profile.albums.length,
          durationMs: performance.now() - artistRequestStartedAtRef.current,
        });
        setActiveArtist((previous) => previous?.name.toLowerCase() === clean.toLowerCase()
          ? { ...profile, albums: previous.albums }
          : profile);
      } catch (err) {
        if (requestId !== artistRequestIdRef.current) return;
        console.warn('[Perf.ArtistProfile] request_failed', {
          artist: clean,
          errorType: err instanceof Error ? err.name : 'UnknownError',
          durationMs: performance.now() - artistRequestStartedAtRef.current,
        });
        setActiveArtist(null);
        setError(err instanceof Error ? err.message : 'Erro ao abrir página do artista');
      } finally {
        if (requestId === artistRequestIdRef.current) {
          setIsArtistLoading(false);
        }
      }
    },
    [artistAlbumsRetry, searchOverview.artists],
  );

  const handleRetryArtistAlbums = useCallback(() => {
    if (!activeArtist) return;
    setArtistAlbumsRetry((value) => value + 1);
    setArtistAlbumsStatus('loading');
    const requestId = artistRequestIdRef.current;
    void getArtistAlbums(activeArtist.name, true)
      .then((albums) => {
        if (requestId !== artistRequestIdRef.current) return;
        setArtistAlbumsStatus(albums.length ? 'success' : 'empty');
        setActiveArtist((previous) => previous?.name === activeArtist.name ? { ...previous, albums } : previous);
      })
      .catch(() => {
        if (requestId === artistRequestIdRef.current) setArtistAlbumsStatus('error');
      });
  }, [activeArtist]);

  useEffect(() => {
    if (!activeArtist) return;
    console.info('[Perf.ArtistProfile] state_committed', {
      artist: activeArtist.name,
      tracks: activeArtist.topTracks.length,
      singles: activeArtist.singles.length,
      albums: activeArtist.albums.length,
      durationMs: artistRequestStartedAtRef.current
        ? performance.now() - artistRequestStartedAtRef.current
        : undefined,
    });
  }, [activeArtist]);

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
      if (playNext) queueBridge.addManualNext(track);
      else queueBridge.addManual(track);
      notify(playNext ? `"${track.title}" toca a seguir` : `"${track.title}" adicionada à fila`);
    },
    [queueBridge, notify],
  );

  const handleQueueShelf = useCallback(
    (tracks: readonly CatalogTrack[]) => {
      if (tracks.length === 0) return;
      const existing = new Set(queue.map((item) => getTrackKey(item)));
      const additions = tracks.filter((item) => !existing.has(getTrackKey(item)));
      if (queue.length === 0) queueBridge.setManual([...tracks]);
      else additions.forEach((track) => queueBridge.addManual(track));
      notify(`${tracks.length} recomendações adicionadas à fila`);
    },
    [queue, queueBridge, notify],
  );

  const handleMoveQueueItem = useCallback((index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (index < 0 || target < 0 || target >= queue.length) return;
    queueBridge.reorderManual(index, target);
  }, [queue.length, queueBridge]);

  const handleRemoveQueueItem = useCallback((index: number) => {
    queueBridge.removeManual(index);
  }, [queueBridge]);

  const handlePrev = useCallback(() => {
    if (!currentTrack) return;
    const snap = playbackManagerRef.current?.getSnapshot();

    if (snap && snap.currentTime > 4) {
      void playbackManagerRef.current?.seek(0);
      setCurrentTime(0);
      return;
    }

    const activeTrackKey = getTrackKey(currentTrack);
    const idx = queue.findIndex((t) => getTrackKey(t) === activeTrackKey);
    if (idx < 0) {
      // Automatic tracks are consumed from their queue, so they are no longer in the manual list.
      // Avoid deriving queue[-1]; restart the active track when there is no manual predecessor.
      console.info('[TrackRadio] previous-track action', { currentTrack: activeTrackKey, reason: 'automatic-track-not-in-manual-queue', action: 'restart-current' });
      void playbackManagerRef.current?.seek(0);
      setCurrentTime(0);
      return;
    }
    const prevIndex = idx > 0 ? idx - 1 : queue.length - 1;
    void playTrackItem(queue[prevIndex]);
  }, [currentTrack, queue, playTrackItem]);

  const handleTogglePlayPause = useCallback(() => {
    if (!currentTrack || !playbackManagerRef.current) return;
    void playbackManagerRef.current.togglePlayPause();
  }, [currentTrack]);

  const handleSeek = useCallback(
    (seconds: number) => {
      if (!playbackManagerRef.current) return;
      void playbackManagerRef.current.seek(seconds);
      setCurrentTime(seconds);
      persistSessionNow(seconds);
    },
    [persistSessionNow],
  );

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
        const now = playbackManagerRef.current?.getSnapshot().currentTime ?? 0;
        handleSeek(Math.min(duration || 0, now + 10));
      } else if (e.key === 'ArrowLeft') {
        const now = playbackManagerRef.current?.getSnapshot().currentTime ?? 0;
        handleSeek(Math.max(0, now - 10));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [duration, handleSeek, handleTogglePlayPause]);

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
      void playbackManagerRef.current?.togglePlayPause();
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      void playbackManagerRef.current?.togglePlayPause();
    });
    navigator.mediaSession.setActionHandler('previoustrack', handlePrev);
    navigator.mediaSession.setActionHandler('nexttrack', () => handleNext(false));
  }, [currentTrack, isPlaying, handlePrev, handleNext]);

  const handleOpenPublicUser = useCallback(async (username: string) => {
    const cleanUsername = username.trim().replace(/^@/, '');
    if (!cleanUsername) return;

    artistRequestIdRef.current += 1;
    publicUserRequestControllerRef.current?.abort();
    const controller = new AbortController();
    publicUserRequestControllerRef.current = controller;
    const requestId = ++publicUserRequestIdRef.current;

    setAccountSettingsOpen(false);
    setActiveAlbum(null);
    setActiveArtist(null);
    setIsArtistLoading(false);
    setActivePlaylist(null);
    setCreatingPlaylistPage(false);
    setSearchQuery('');
    setSearchOverview(EMPTY_OVERVIEW);
    searchInputRef.current?.blur();
    setActivePublicUsername(cleanUsername);
    setActivePublicUser(null);
    setIsPublicUserLoading(true);
    setPublicUserError(null);

    try {
      const profile = await getPublicListenUser(cleanUsername, controller.signal);
      if (controller.signal.aborted || requestId !== publicUserRequestIdRef.current) return;
      setActivePublicUser(profile);
    } catch {
      if (controller.signal.aborted || requestId !== publicUserRequestIdRef.current) return;
      setPublicUserError('Não foi possível carregar este perfil público.');
    } finally {
      if (!controller.signal.aborted && requestId === publicUserRequestIdRef.current) {
        setIsPublicUserLoading(false);
      }
    }
  }, []);

  const handleClosePublicUser = useCallback(() => {
    publicUserRequestControllerRef.current?.abort();
    publicUserRequestIdRef.current += 1;
    setActivePublicUsername(null);
    setActivePublicUser(null);
    setIsPublicUserLoading(false);
    setPublicUserError(null);
  }, []);

  const handleOpenOwnPublicUser = useCallback(async () => {
    artistRequestIdRef.current += 1;
    publicUserRequestControllerRef.current?.abort();
    const controller = new AbortController();
    publicUserRequestControllerRef.current = controller;
    const requestId = ++publicUserRequestIdRef.current;

    setAccountSettingsOpen(false);
    setActiveAlbum(null);
    setActiveArtist(null);
    setIsArtistLoading(false);
    setActivePlaylist(null);
    setCreatingPlaylistPage(false);
    setSearchQuery('');
    setSearchOverview(EMPTY_OVERVIEW);
    searchInputRef.current?.blur();
    if (myPublicUsernameRef.current) {
      setActivePublicUsername(myPublicUsernameRef.current);
    }
    setActivePublicUser(null);
    setIsPublicUserLoading(true);
    setPublicUserError(null);

    try {
      const profile = await getMyPublicProfile(controller.signal);
      if (controller.signal.aborted || requestId !== publicUserRequestIdRef.current) return;
      myPublicUsernameRef.current = profile.username;
      setMyPublicProfile(profile);
      setActivePublicUsername(profile.username);
      setActivePublicUser(profile);
    } catch {
      if (controller.signal.aborted || requestId !== publicUserRequestIdRef.current) return;
      setPublicUserError('Não foi possível carregar este perfil público.');
    } finally {
      if (!controller.signal.aborted && requestId === publicUserRequestIdRef.current) {
        setIsPublicUserLoading(false);
      }
    }
  }, []);

  const handleSearchChange = useCallback((value: string) => {
    searchRequestIdRef.current += 1;
    artistRequestIdRef.current += 1;
    publicUserRequestControllerRef.current?.abort();
    publicUserRequestIdRef.current += 1;
    setActivePublicUsername(null);
    setActivePublicUser(null);
    setIsPublicUserLoading(false);
    setPublicUserError(null);
    setSearchQuery(value);
    setSearchOverview(EMPTY_OVERVIEW);
    setSearchUsers([]);
    setSearchUsersError(null);
    setSearchUsersLoading(false);
    setActiveAlbum(null);
    setActiveArtist(null);
    setIsArtistLoading(false);
    setActivePlaylist(null);
    setCreatingPlaylistPage(false);
    if (value.trim().length < 2) {
      setSearchTracksLoading(false);
      setSearchAlbumsLoading(false);
      setSearchArtistsLoading(false);
      setIsLoading(false);
    }
  }, []);

  const handleAuthenticated = useCallback(
    async (auth: AuthResponse) => {
      setCurrentUser(auth.user);
      setFollowedLikersState(null);
      try {
        await syncUserLibrary(true);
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

        try {
          const parsed = new URL(rawUrl);
          if (parsed.protocol !== 'listen:') continue;

          const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
          const token =
            parsed.searchParams.get('token')?.trim() ||
            parsed.searchParams.get('accessToken')?.trim() ||
            hashParams.get('token')?.trim() ||
            hashParams.get('accessToken')?.trim();

          if (!token || consumedDeepLinkTokensRef.current.has(token)) {
            continue;
          }

          consumedDeepLinkTokensRef.current.add(token);
          setStoredToken(token, true);
          void getCurrentUser(token)
            .then(async (profile) => {
              if (cancelled) return;
              await handleAuthenticated({ accessToken: token, user: profile });
              setAuthModalOpen(false);
              notify(`Bem-vindo, ${profile.displayName || profile.email}`);
            })
            .catch((err) => {
              consumedDeepLinkTokensRef.current.delete(token);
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
        consumeAuthUrls(initialUrls);

        unlistenDeepLink = await deepLinkMod.onOpenUrl((urls) => {
          consumeAuthUrls(urls);
        });

        unlistenCustomEvent = await eventMod.listen<string[]>(
          'listen-deep-link',
          (event) => {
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
    setMyPublicProfile(null);
    setFollowedLikersState(null);
    setAccountSettingsOpen(false);
    setLikedTracks([]);
    setLikedIds(new Set());
    setPlaylists([]);
    setHistoryTracks([]);
    setRecommendationShelves([]);
    setRecommendedAlbums([]);
    setHomeAlbumsStatus('unavailable');
    setActiveAlbum(null);
    setActiveArtist(null);
    setIsArtistLoading(false);
    setActivePlaylist(null);
    setCreatingPlaylistPage(false);
  }, []);

  const handleAccountPreferencesChange = useCallback(
    (preferences: AccountPreferences) => {
      setVolume(preferences.defaultVolume);
      setReduceMotion(preferences.reduceMotion);
    },
    [],
  );

  const trayActionsRef = useRef<Record<string, () => void>>({});
  useEffect(() => {
    trayActionsRef.current = {
      toggle: handleTogglePlayPause,
      prev: handlePrev,
      next: () => handleNextRef.current(),
    };
  }, [handleTogglePlayPause, handlePrev]);

  useEffect(() => {
    if (!('__TAURI_INTERNALS__' in window)) return;
    let showHint = false;
    const onFocus = () => {
      if (!showHint) return;
      showHint = false;
      localStorage.setItem('listen.trayHint', '1');
      notify('O Listen continua na bandeja. Para encerrar, use "Sair" no ícone.');
    };
    window.addEventListener('focus', onFocus);
    const unlisten = import('@tauri-apps/api/event').then(({ listen }) =>
      Promise.all([
        listen<string>('tray-command', (e) => trayActionsRef.current[e.payload]?.()),
        listen('tray-hidden', () => {
          showHint = !localStorage.getItem('listen.trayHint');
        }),
      ]),
    );
    return () => {
      window.removeEventListener('focus', onFocus);
      void unlisten.then((fns) => fns.forEach((fn) => fn()));
    };
  }, [notify]);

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
        const recs = await getRecommendations(true).catch(() => null);
        if (recs) {
          setRecommendationShelves(Array.isArray(recs?.shelves) ? recs.shelves : []);
          setRecommendedAlbums(Array.isArray(recs?.albums) ? recs.albums : []);
        }
        notify(wasLiked ? 'Removida das curtidas' : 'Adicionada às curtidas');
      } catch {
        await syncUserLibrary(true).catch(() => {});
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
      await syncUserLibrary(true).catch(() => {});
    }
  }, [currentUser, notify, syncUserLibrary]);

  const handleSelectFilter = useCallback(
    (filter: SidebarFilter | null) => {
      artistRequestIdRef.current += 1;
      setIsArtistLoading(false);
      setActiveAlbum(null);
      setActiveArtist(null);
      setActivePlaylist(null);
      setCreatingPlaylistPage(false);
      if (filter === 'Playlists' && (!currentUser || !getStoredToken())) {
        setAuthModalOpen(true);
        return;
      }
      if (filter === 'Locais') {
        void offlineDownloadManager.initialize();
      }
      setSidebarFilter(filter);
    },
    [currentUser],
  );

  const handleOpenCreatePlaylistPage = useCallback(() => {
    if (!currentUser || !getStoredToken()) {
      setAuthModalOpen(true);
      return;
    }
    artistRequestIdRef.current += 1;
    setIsArtistLoading(false);
    setActiveAlbum(null);
    setActiveArtist(null);
    setActivePlaylist(null);
    setSearchQuery('');
    setSearchOverview(EMPTY_OVERVIEW);
    setCreatingPlaylistPage(true);
  }, [currentUser]);

  const handleCreatePlaylistFromStudio = useCallback(
    async (name: string, coverUrl: string | null): Promise<PlaylistDetail | null> => {
      if (!currentUser || !getStoredToken()) {
        setAuthModalOpen(true);
        return null;
      }
      const created = await createPlaylist(name);
      if (coverUrl) {
        setSavedPlaylistCover(created.id, coverUrl);
      }
      setPlaylists((prev) => [created, ...prev]);
      const detail = await getPlaylistDetail(created.id, true);
      setCreatingPlaylistPage(false);
      setActivePlaylist(detail);
      notify(`Playlist "${created.name}" criada`);
      return detail;
    },
    [currentUser, notify],
  );

  const handleCreatePlaylist = useCallback(
    async (name: string) => {
      if (!currentUser || !getStoredToken()) {
        setAuthModalOpen(true);
        return;
      }
      const created = await createPlaylist(name);
      setPlaylists((prev) => [created, ...prev]);
      const detail = await getPlaylistDetail(created.id, true);
      artistRequestIdRef.current += 1;
      setIsArtistLoading(false);
      setActiveAlbum(null);
      setActiveArtist(null);
      setCreatingPlaylistPage(false);
      setActivePlaylist(detail);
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
      playlistOpenStartAtRef.current = performance.now();
      setError(null);
      artistRequestIdRef.current += 1;
      setIsArtistLoading(false);
      setActiveAlbum(null);
      setActiveArtist(null);
      setCreatingPlaylistPage(false);
      try {
        const detail = await getPlaylistDetail(playlistId);
        setActivePlaylist(detail);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao abrir playlist');
      } finally {
        setIsLoading(false);
      }
    },
    [currentUser],
  );

  const handleUpdatePlaylistStudio = useCallback(
    async (playlistId: string, name: string, coverUrl: string | null) => {
      const updatedSummary = await updatePlaylist(playlistId, name);
      setSavedPlaylistCover(playlistId, coverUrl);
      setPlaylists((prev) =>
        prev.map((p) => (p.id === updatedSummary.id ? updatedSummary : p)),
      );
      setActivePlaylist((prev) =>
        prev && prev.id === playlistId
          ? {
              ...prev,
              name: updatedSummary.name,
              updatedAtUtc: updatedSummary.updatedAtUtc,
            }
          : prev,
      );
      notify('Playlist atualizada');
    },
    [notify],
  );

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
        const fresh = await getPlaylistDetail(activePlaylist.id, true);
        setActivePlaylist(fresh);
      }
    },
    [activePlaylist],
  );

  const handleDeletePlaylistById = useCallback(
    async (playlistId: string) => {
      await deletePlaylist(playlistId);
      setSavedPlaylistCover(playlistId, null);
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      if (activePlaylist?.id === playlistId) {
        setActivePlaylist(null);
      }
      setCreatingPlaylistPage(false);
      notify('Playlist excluída');
    },
    [activePlaylist?.id, notify],
  );

  const handleAddTrackToPlaylist = useCallback(
    async (playlistId: string, track: CatalogTrack) => {
      if (!currentUser || !getStoredToken()) {
        setAuthModalOpen(true);
        return;
      }
      try {
        await addTrackToPlaylist(playlistId, track);
        await syncUserLibrary(true);
        if (activePlaylist?.id === playlistId) {
          const updated = await getPlaylistDetail(playlistId, true);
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
      await syncUserLibrary(true);
      notify(`Criada "${name}" e faixa adicionada`);
    },
    [currentUser, notify, syncUserLibrary],
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    async (track: CatalogTrack) => {
      if (!activePlaylist) return;
      await removeTrackFromPlaylist(activePlaylist.id, track.provider, track.externalId);
      const updated = await getPlaylistDetail(activePlaylist.id, true);
      setActivePlaylist(updated);
      await syncUserLibrary(true);
      notify('Faixa removida da playlist');
    },
    [activePlaylist, notify, syncUserLibrary],
  );

  const handleImportLocalFiles = useCallback(
    (files: FileList) => {
      const imported = offlineDownloadManager.addImportedFiles(files);
      if (imported.length === 0) return;

      artistRequestIdRef.current += 1;
      setIsArtistLoading(false);
      setActiveAlbum(null);
      setActiveArtist(null);
      setActivePlaylist(null);
      setCreatingPlaylistPage(false);
      setSidebarFilter('Locais');
      setLibraryOpen(true);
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

  const activeAlbumCollectionId = activeAlbum
    ? getAlbumCollectionId(activeAlbum)
    : null;
  const activeAlbumCollection = activeAlbumCollectionId
    ? offlineSnapshot.collections[activeAlbumCollectionId]
    : undefined;

  const activeAlbumSummary = useMemo(() => {
    if (!activeAlbum || activeAlbum.tracks.length === 0) return null;
    const trackKeys = activeAlbum.tracks.map((t) => getTrackKey(t));
    const base = activeAlbumCollection ?? {
      id: getAlbumCollectionId(activeAlbum),
      kind: 'album' as const,
      title: activeAlbum.title,
      subtitle: activeAlbum.artist,
      artworkUrl: activeAlbum.artworkUrl,
      trackKeys,
      tracksByKey: Object.fromEntries(
        activeAlbum.tracks.map((t) => [getTrackKey(t), t]),
      ),
      updatedAt: 0,
    };
    return computeCollectionSummary(
      base,
      offlineSnapshot.trackEntries,
      offlineSnapshot.downloadedRecords,
    );
  }, [
    activeAlbum,
    activeAlbumCollection,
    offlineSnapshot.trackEntries,
    offlineSnapshot.downloadedRecords,
  ]);

  const navigationLocation = useMemo<AppNavigationLocation>(() => {
    if (accountSettingsOpen) return { type: 'account' };
    if (activePublicUsername) return { type: 'public-user', username: activePublicUsername };
    if (activeAlbum) return { type: 'album', album: activeAlbum };
    if (activeArtist) return { type: 'artist', name: activeArtist.name };
    if (activePlaylist) return { type: 'playlist', id: activePlaylist.id };
    if (creatingPlaylistPage) return { type: 'create-playlist' };
    return { type: 'catalog', section, searchQuery };
  }, [accountSettingsOpen, activePublicUsername, activeAlbum, activeArtist, activePlaylist, creatingPlaylistPage, section, searchQuery]);
  const navigationLocationRef = useRef(navigationLocation);

  const handleRestoreNavigation = useCallback(async (location: AppNavigationLocation) => {
    setAccountSettingsOpen(false);
    handleClosePublicUser();

    switch (location.type) {
      case 'album':
        handleOpenAlbum(location.album, false);
        break;
      case 'artist':
        await handleOpenArtist(location.name);
        break;
      case 'public-user':
        await handleOpenPublicUser(location.username);
        break;
      case 'playlist':
        restoringNavigationKeyRef.current = getAppNavigationKey(location);
        await handleSelectPlaylist(location.id);
        restoringNavigationKeyRef.current = null;
        break;
      case 'create-playlist':
        handleOpenCreatePlaylistPage();
        break;
      case 'account':
        setActiveAlbum(null);
        setActiveArtist(null);
        setActivePlaylist(null);
        setCreatingPlaylistPage(false);
        setAccountSettingsOpen(Boolean(currentUser));
        break;
      case 'catalog':
        setActiveAlbum(null);
        setActiveArtist(null);
        setIsArtistLoading(false);
        setActivePlaylist(null);
        setCreatingPlaylistPage(false);
        setAccountSettingsOpen(false);
        handleSearchChange(location.searchQuery);
        handleSectionChange(location.section);
        break;
    }
  }, [currentUser, handleClosePublicUser, handleOpenAlbum, handleOpenArtist, handleOpenPublicUser, handleSelectPlaylist, handleOpenCreatePlaylistPage, handleSearchChange, handleSectionChange]);

  useEffect(() => {
    navigationLocationRef.current = navigationLocation;
  }, [navigationLocation]);

  useEffect(() => {
    restoreNavigationHandlerRef.current = (location) => { void handleRestoreNavigation(location); };
  }, [handleRestoreNavigation]);

  useEffect(() => {
    const navigation = appNavigation;
    if (!navigation) return;
    navigation.initialize(
      navigationLocationRef.current,
      (location) => restoreNavigationHandlerRef.current(location),
      setNavigationAvailability,
    );
    return () => navigation.dispose();
  }, [appNavigation]);

  useEffect(() => {
    const navigation = appNavigation;
    if (!navigation) return;
    const pendingKey = restoringNavigationKeyRef.current;
    if (pendingKey && pendingKey !== getAppNavigationKey(navigationLocation)) return;
    if (pendingKey) restoringNavigationKeyRef.current = null;
    navigation.navigate(navigationLocation);
  }, [appNavigation, navigationLocation]);

  return (
    <MotionConfig reducedMotion={reduceMotion ? 'always' : 'user'}>
      <div
        data-playback-state={playbackState}
        data-playback-modality={playbackModality}
        className="relative flex h-screen flex-col overflow-hidden bg-canvas text-white"
      >
      {toast && (
        <div className="fixed right-4 top-15.5 z-50 rounded-lg border border-line bg-surface px-4 py-2.5 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      <div className="relative z-20">
        <TopBar
          searchQuery={searchQuery}
          searchInputRef={searchInputRef}
          currentUser={currentUser}
          canGoBack={navigationAvailability.canGoBack}
          canGoForward={navigationAvailability.canGoForward}
          onNavigateBack={() => appNavigation?.back()}
          onNavigateForward={() => appNavigation?.forward()}
          onSearchChange={handleSearchChange}
          onClearSearch={() => handleSearchChange('')}
          onHomeClick={() => {
            setAccountSettingsOpen(false);
            handleSearchChange('');
            handleClosePublicUser();
            setActiveAlbum(null);
            setActiveArtist(null);
            setIsArtistLoading(false);
            setActivePlaylist(null);
            setCreatingPlaylistPage(false);
            setIsLoading(false);
            handleSectionChange('Tudo');
          }}
          onOpenLikes={() => {
            setAccountSettingsOpen(false);
            handleClosePublicUser();
            artistRequestIdRef.current += 1;
            setIsArtistLoading(false);
            setActiveAlbum(null);
            setActiveArtist(null);
            setActivePlaylist(null);
            setCreatingPlaylistPage(false);
            handleSectionChange('Curtidas');
          }}
          onOpenHistory={() => {
            setAccountSettingsOpen(false);
            handleClosePublicUser();
            artistRequestIdRef.current += 1;
            setIsArtistLoading(false);
            setActiveAlbum(null);
            setActiveArtist(null);
            setActivePlaylist(null);
            setCreatingPlaylistPage(false);
            handleSectionChange('Histórico');
          }}
          onToggleLibrary={() => setLibraryOpen((prev) => !prev)}
          onOpenAccount={() => {
            handleClosePublicUser();
            setActiveAlbum(null);
            setActiveArtist(null);
            setActivePlaylist(null);
            setCreatingPlaylistPage(false);
            setAccountSettingsOpen(true);
          }}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenOwnProfile={() => void handleOpenOwnPublicUser()}
          onLogout={handleLogout}
        />
      </div>

      <div className="relative z-10 flex min-h-0 flex-1 gap-2.5 px-2.5 pb-2.5">
        <div
          className={`relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-canvas ${
            activeArtist || activePublicUsername ? '-mt-15.5' : ''
          }`}
        >
          {accountSettingsOpen && currentUser ? (
            <AccountSettingsPage
              user={currentUser}
              onLogout={handleLogout}
              onPreferencesChange={handleAccountPreferencesChange}
            />
          ) : activePublicUsername ? (
            <PublicListenUserPage
              username={activePublicUsername}
              profile={activePublicUser}
              isLoading={isPublicUserLoading}
              error={publicUserError}
              currentTrackKey={currentKey}
              isPlaying={isPlaying}
              likedIds={likedIds}
              onBack={handleClosePublicUser}
              onOpenAccountSettings={() => {
                handleClosePublicUser();
                setActiveAlbum(null);
                setActiveArtist(null);
                setActivePlaylist(null);
                setCreatingPlaylistPage(false);
                setAccountSettingsOpen(true);
              }}
              isAuthenticated={Boolean(currentUser)}
              isOwnProfile={Boolean(
                myPublicUsername
                && activePublicUsername.trim().toLowerCase() === myPublicUsername.trim().toLowerCase(),
              )}
              onRetry={() =>
                void (myPublicUsername
                && activePublicUsername.trim().toLowerCase() === myPublicUsername.trim().toLowerCase()
                  ? handleOpenOwnPublicUser()
                  : handleOpenPublicUser(activePublicUsername))
              }
              onPlayTrack={(track, list) => void playTrackItem(track, list)}
              onQueueTrack={handleQueueTrack}
              onToggleLike={(track) => void handleToggleLike(track)}
            />
          ) : activeAlbum ? (
            <main className="catalog-panel-gradient relative z-10 min-w-0 flex-1 overflow-y-auto p-6 sm:p-7">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
                <div className="flex min-w-0 flex-1 items-end gap-4.5">
                  <AlbumArt
                    artworkUrl={activeAlbum.artworkUrl}
                    alt={activeAlbum.title}
                    className="size-32 shrink-0 rounded-lg shadow-lg"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium uppercase tracking-wider text-pale-slate">
                      Álbum
                    </p>
                    <h1 className="mt-1 truncate text-2xl font-bold tracking-tight text-white sm:text-3xl">
                      {activeAlbum.title}
                    </h1>
                    <p className="mt-1 text-sm text-pale-slate">
                      <button
                        type="button"
                        onMouseEnter={() => prefetchArtistProfile(activeAlbum.artist)}
                        onClick={() => void handleOpenArtist(activeAlbum.artist)}
                        className="hover:text-white hover:underline"
                      >
                        {activeAlbum.artist}
                      </button>
                      {' · '}
                      {activeAlbum.tracks.length > 0
                        ? `${activeAlbum.tracks.length} ${activeAlbum.tracks.length === 1 ? 'faixa' : 'faixas'}`
                        : activeAlbum.trackCount > 0
                          ? `${activeAlbum.trackCount} faixas${albumTracklistStatus === 'loading' ? ' · carregando' : ''}`
                          : albumTracklistStatus === 'loading' ? 'carregando faixas' : 'tracklist indisponível'}
                      {activeAlbumCollection && activeAlbumSummary
                        ? ` · ${activeAlbumSummary.label}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeAlbum.tracks.length > 0 && (
                    <>
                      <FlowButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        withArrow={false}
                        onClick={() => handleDownloadAlbum(activeAlbum)}
                      >
                        {activeAlbumSummary?.status === 'completed' ? (
                          <Check className="size-4 text-emerald-300" />
                        ) : (
                          <Download className="size-4" />
                        )}
                        <span>
                          {activeAlbumSummary?.status === 'completed'
                            ? 'Baixado offline'
                            : 'Baixar álbum'}
                        </span>
                      </FlowButton>
                      <FlowButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        withArrow={false}
                        onClick={() => handleQueueShelf(activeAlbum.tracks)}
                      >
                        <ListPlus className="size-4" />
                        <span>Na fila</span>
                      </FlowButton>
                      <FlowButton
                        type="button"
                        variant="primary"
                        size="sm"
                        withArrow={false}
                        onClick={() =>
                          void playTrackItem(activeAlbum.tracks[0], activeAlbum.tracks)
                        }
                      >
                        <Play className="size-3.5 fill-black" />
                        <span>Tocar</span>
                      </FlowButton>
                    </>
                  )}
                  <FlowButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    withArrow={false}
                    onClick={() => setActiveAlbum(null)}
                  >
                    <X className="size-4" />
                    <span>Voltar</span>
                  </FlowButton>
                </div>
              </div>

              {activeAlbum.tracks.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-12 text-center text-sm text-pale-slate">
                  {albumTracklistStatus === 'loading' ? (
                    <p role="status">Carregando faixas do álbum…</p>
                  ) : albumTracklistStatus === 'error' || albumTracklistStatus === 'timeout' ? (
                    <>
                      <p>{albumTracklistStatus === 'timeout' ? 'A tracklist demorou demais para responder.' : 'Não foi possível carregar a tracklist.'}</p>
                      <FlowButton type="button" onClick={handleRetryAlbumTracklist}>Tentar novamente</FlowButton>
                    </>
                  ) : albumTracklistStatus === 'unavailable' ? (
                    <>
                      <p>O provedor não disponibilizou faixas reproduzíveis para este álbum.</p>
                      <FlowButton type="button" onClick={handleRetryAlbumTracklist}>Tentar novamente</FlowButton>
                    </>
                  ) : albumTracklistStatus === 'empty' ? (
                    <p>Este álbum não possui faixas confirmadas pelo provedor.</p>
                  ) : (
                    <p>As faixas deste álbum ainda não foram carregadas.</p>
                  )}
                </div>
              ) : (
                <>
                {albumTracklistStatus === 'partial' && (
                  <p className="mt-4 text-sm text-amber-200" role="status">
                    {activeAlbum.tracks.length >= activeAlbum.trackCount
                      ? 'A tracklist está completa, mas algumas faixas ainda não têm fonte de reprodução.'
                      : `${activeAlbum.tracks.length} de ${activeAlbum.trackCount} faixas foram carregadas; a tracklist está incompleta.`}
                    <button type="button" className="ml-2 underline" onClick={handleRetryAlbumTracklist}>Tentar novamente</button>
                  </p>
                )}
                <div className="mt-4 space-y-1.5">
                  {activeAlbum.tracks.map((track, idx) => {
                    const key = getTrackKey(track);
                    const isCurrent = currentKey === key;
                    const isLiked = likedIds.has(track.externalId);
                    return (
                      <div
                        key={key}
                        className={`flex items-center justify-between gap-2.5 rounded-lg p-2.5 transition-colors ${
                          isCurrent ? 'bg-surface' : 'hover:bg-surface/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void playTrackItem(track, activeAlbum.tracks)}
                          className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                        >
                          <span className="w-6 text-center text-xs tabular-nums text-pale-slate">
                            {isCurrent && isPlaying ? '▶' : idx + 1}
                          </span>
                          <AlbumArt
                            artworkUrl={track.artworkUrl}
                            alt={track.title}
                            className="size-11 rounded"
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
                          className="rounded-md px-2.5 py-1 text-xs text-pale-slate transition-colors hover:bg-gunmetal hover:text-white"
                        >
                          A seguir
                        </button>

                        <IconButton
                          label="Adicionar à fila"
                          size="sm"
                          onClick={() => handleQueueTrack(track, false)}
                        >
                          <ListPlus className="size-4" />
                        </IconButton>

                        <IconButton
                          label={isLiked ? 'Descurtir' : 'Curtir'}
                          size="sm"
                          active={isLiked}
                          onClick={() => void handleToggleLike(track)}
                        >
                          <span className="text-xs">{isLiked ? '♥' : '♡'}</span>
                        </IconButton>
                      </div>
                    );
                  })}
                </div>
                </>
              )}
            </main>
          ) : activeArtist ? (
            <ArtistPage
              profile={activeArtist}
              isLoading={isArtistLoading}
              albumsStatus={artistAlbumsStatus}
              onRetryAlbums={handleRetryArtistAlbums}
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
          ) : activePlaylist || creatingPlaylistPage ? (
            <PlaylistStudioPage
              key={activePlaylist?.id ?? (creatingPlaylistPage ? 'draft' : 'none')}
              playlist={activePlaylist}
              draftMode={creatingPlaylistPage}
              trendingTracks={trendingTracks}
              likedTracks={likedTracks}
              downloadEntries={offlineSnapshot.trackEntries}
              offlineCollections={offlineSnapshot.collections}
              downloadedRecords={offlineSnapshot.downloadedRecords}
              currentTrackKey={currentKey}
              isPlaying={isPlaying}
              onBack={() => {
                setActivePlaylist(null);
                setCreatingPlaylistPage(false);
              }}
              onCreatePlaylist={handleCreatePlaylistFromStudio}
              onUpdatePlaylistName={handleUpdatePlaylistStudio}
              onDeletePlaylist={handleDeletePlaylistById}
              onDownloadPlaylist={handleDownloadPlaylist}
              onRetryPlaylistFailed={(collectionId) =>
                offlineDownloadManager.retryFailedInCollection(collectionId)
              }
              onDownloadTrack={handleDownloadTrack}
              onAddTrack={(playlistId, track) =>
                handleAddTrackToPlaylist(playlistId, track)
              }
              onRemoveTrack={handleRemoveTrackFromPlaylist}
              onMoveTrack={handleMovePlaylistTrack}
              onPlayTrack={(track, list) => void playTrackItem(track, list)}
              onQueueTrack={handleQueueTrack}
              onSelectArtist={(name) => void handleOpenArtist(name)}
              onNotify={notify}
            />
          ) : (
            <div className="relative min-h-0 flex-1 overflow-y-auto bg-canvas">
              <WarpGradient
                preset="tide"
                grain={0.18}
                className="pointer-events-none inset-x-0 -top-15.5 z-0 h-[calc(100%+3.875rem)]"
              />
              <div className="relative z-10 flex min-h-full flex-col">
                <CatalogFeed
                  section={section}
                  searchQuery={searchQuery}
                  trendingTracks={trendingTracks}
                  recommendationShelves={recommendationShelves}
                  recommendedAlbums={recommendedAlbums}
                  homeAlbumsStatus={homeAlbumsStatus}
                  onRetryHomeAlbums={handleRetryHomeAlbums}
                  searchOverview={searchOverview}
                  searchUsers={searchUsers}
                  searchUsersLoading={searchQuery.trim().length >= 2 && searchUsersLoading}
                  searchUsersError={searchUsersError}
                  searchTracksLoading={searchQuery.trim().length >= 2 && searchTracksLoading}
                  searchAlbumsLoading={searchQuery.trim().length >= 2 && searchAlbumsLoading}
                  searchArtistsLoading={searchQuery.trim().length >= 2 && searchArtistsLoading}
                  likedTracks={likedTracks}
                  historyTracks={historyTracks}
                  queueTracks={queue}
                  playlists={playlists}
                  downloadEntries={offlineSnapshot.trackEntries}
                  downloadedRecords={offlineSnapshot.downloadedRecords}
                  currentTrackKey={currentKey}
                  isPlaying={isPlaying}
                  isLoading={isLoading || isInitialLoading}
                  error={error}
                  likedIds={likedIds}
                  onSelectSection={handleSectionChange}
                  onPlayTrack={(track, list) => void playTrackItem(track, list)}
                  onDownloadTrack={handleDownloadTrack}
                  onDownloadAlbum={handleDownloadAlbum}
                  onOpenAlbum={(album) => handleOpenAlbum(album, false)}
                  onPlayAlbum={(album) => handleOpenAlbum(album, true)}
                  onQueueTrack={handleQueueTrack}
                  onQueueShelf={handleQueueShelf}
                  onSelectArtist={(name) => void handleOpenArtist(name)}
                  onOpenUser={(username) => void handleOpenPublicUser(username)}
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
            localTracks={combinedLocalTracks}
            downloadEntries={offlineSnapshot.trackEntries}
            offlineCollections={offlineSnapshot.collections}
            downloadedRecords={offlineSnapshot.downloadedRecords}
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
              setCreatingPlaylistPage(false);
              handleSectionChange('Curtidas');
            }}
            onSelectPlaylist={(id) => void handleSelectPlaylist(id)}
            onOpenCreatePlaylistPage={handleOpenCreatePlaylistPage}
            onCreatePlaylist={handleCreatePlaylist}
            onFocusSearch={() => searchInputRef.current?.focus()}
            onImportLocalFiles={handleImportLocalFiles}
            onPlayTrack={(track, list) => void playTrackItem(track, list)}
            onRetryTrackDownload={(track) =>
              offlineDownloadManager.enqueueStandaloneTrack(track, true)
            }
            onCancelTrackDownload={(key) =>
              void offlineDownloadManager.cancelTrackDownload(key)
            }
            onRetryCollectionFailed={(collectionId) =>
              offlineDownloadManager.retryFailedInCollection(collectionId)
            }
            onNotify={notify}
          />
        </div>

        {panel !== null && (
          <NowPlayingPanel
            panel={panel}
            track={currentTrack}
            artworkTheme={artworkTheme}
            followedTrackLikers={followedTrackLikers}
            currentTime={currentTime}
            lyrics={activeLyrics}
            isLiked={isCurrentLiked}
            queue={queue}
            automaticQueue={queueBridge.auto}
            playlists={playlists}
            onClose={() => setPanel(null)}
            onToggleLike={(track) => void handleToggleLike(track)}
            onAddTrackToPlaylist={(playlistId, track) =>
              void handleAddTrackToPlaylist(playlistId, track)
            }
            onPlayTrack={(track, list) => void playTrackItem(track, list)}
            onPlayAutomaticTrack={(track) => {
              const removed = queueBridge.removeAutoTrack(track, 'user-selected-recommendation');
              console.info('[TrackRadio] automatic recommendation selected', {
                track: getTrackKey(track),
                removedFromAutomaticQueue: removed,
                currentTrack: currentTrackRef.current ? getTrackKey(currentTrackRef.current) : null,
                currentTrackOrigin: 'automatic',
              });
              void playTrackItem(track, undefined, false, 'automatic');
            }}
            trackRadioState={trackRadioState}
            onRetryTrackRadio={() => {
              void trackRadioLoaderRef.current.retry(
                currentTrack,
                queueBridge.manager,
                queueBridge.refresh,
                applyResolvedTrackMetadata,
              );
            }}
            onMoveQueueItem={handleMoveQueueItem}
            onRemoveQueueItem={handleRemoveQueueItem}
            onSelectArtist={(name) => void handleOpenArtist(name)}
            onOpenUser={(username) => void handleOpenPublicUser(username)}
            onItemPress={handleNowPlayingItemPress}
          />
        )}
      </div>

      <div className="relative z-20">
        <PlayerBar
          track={currentTrack}
          artworkTheme={artworkTheme}
          followedTrackLikers={followedTrackLikers}
          isPlaying={isPlaying}
          playbackState={playbackState}
          statusMessage={error}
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
          onOpenUser={(username) => void handleOpenPublicUser(username)}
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
    </MotionConfig>
  );
}

export default App;
