import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Trash2 } from 'lucide-react';
import { AuthModal } from './components/AuthModal.tsx';
import { CatalogFeed, type SectionTab } from './components/CatalogFeed.tsx';
import {
  LibrarySidebar,
  type SidebarFilter,
} from './components/LibrarySidebar.tsx';
import { NowPlayingPanel, type PanelTab } from './components/NowPlayingPanel.tsx';
import { PlayerBar } from './components/PlayerBar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { AlbumArt } from './covers.tsx';
import {
  addTrackToPlaylist,
  clearPlaybackHistory,
  createPlaylist,
  deletePlaylist,
  formatTime,
  getCurrentUser,
  getLikedTracks,
  getPlaybackHistory,
  getPlaylistDetail,
  getPlaylists,
  getStoredToken,
  getTrackKey,
  getTrendingTracks,
  recordPlaybackHistory,
  removeTrackFromPlaylist,
  searchCatalogTracks,
  setStoredToken,
  toggleLikeTrack,
  type AuthResponse,
  type AuthUser,
  type CatalogTrack,
  type PlaylistDetail,
  type PlaylistSummary,
  type RepeatMode,
} from './services/listenApi.ts';

export function App() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const lastPanelRef = useRef<PanelTab>('nowPlaying');

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [trendingTracks, setTrendingTracks] = useState<CatalogTrack[]>([]);
  const [searchResults, setSearchResults] = useState<CatalogTrack[]>([]);
  const [likedTracks, setLikedTracks] = useState<CatalogTrack[]>([]);
  const [historyTracks, setHistoryTracks] = useState<CatalogTrack[]>([]);
  const [localTracks, setLocalTracks] = useState<CatalogTrack[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [activePlaylist, setActivePlaylist] = useState<PlaylistDetail | null>(null);

  const [queue, setQueue] = useState<CatalogTrack[]>([]);
  const [currentTrack, setCurrentTrack] = useState<CatalogTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [volume, setVolume] = useState(80);
  const [muted, setMuted] = useState(false);

  const [section, setSection] = useState<SectionTab>('Tudo');
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [sidebarFilter, setSidebarFilter] = useState<SidebarFilter | null>(null);
  const [panel, setPanel] = useState<PanelTab | null>('nowPlaying');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const syncUserLibrary = useCallback(async () => {
    const [likesData, playlistsData, historyData] = await Promise.all([
      getLikedTracks(),
      getPlaylists(),
      getPlaybackHistory(),
    ]);
    setLikedTracks(likesData);
    setLikedIds(new Set(likesData.map((item) => item.externalId)));
    setPlaylists(playlistsData);
    setHistoryTracks(historyData);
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
        setQueue(trendingData);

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
    if (!trimmed) return;

    const controller = new AbortController();

    const timeoutId = window.setTimeout(async () => {
      setIsLoading(true);
      setError(null);
      try {
        const results = await searchCatalogTracks(trimmed, controller.signal);
        if (controller.signal.aborted) return;
        setSearchResults(results);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Erro na busca');
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }, 120);

    return () => {
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, [searchQuery]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = muted;
    audio.volume = Math.min(1, Math.max(0, volume / 100));
  }, [volume, muted]);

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
        pushTrackToHistory(track);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao reproduzir áudio');
      }
    },
    [currentTrack, pushTrackToHistory],
  );

  const handleNext = useCallback(
    (auto = false) => {
      if (!currentTrack || queue.length === 0) return;

      if (auto && repeat === 'one') {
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
          void playTrackItem(picked);
          return;
        }
      }

      const idx = queue.findIndex((t) => getTrackKey(t) === currentKey);
      const isLast = idx >= queue.length - 1;

      if (auto && isLast && repeat === 'off') {
        setIsPlaying(false);
        return;
      }

      const nextIndex = idx >= 0 ? (idx + 1) % queue.length : 0;
      void playTrackItem(queue[nextIndex]);
    },
    [currentTrack, queue, repeat, shuffle, playTrackItem],
  );

  const handlePrev = useCallback(() => {
    if (!currentTrack || queue.length === 0) return;
    const audio = audioRef.current;

    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    const currentKey = getTrackKey(currentTrack);
    const idx = queue.findIndex((t) => getTrackKey(t) === currentKey);
    const prevIndex = idx > 0 ? idx - 1 : queue.length - 1;
    void playTrackItem(queue[prevIndex]);
  }, [currentTrack, queue, playTrackItem]);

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
  }, [handleNext]);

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

  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value);
    setActivePlaylist(null);
    if (!value.trim()) {
      setSearchResults([]);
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
      }
    },
    [syncUserLibrary],
  );

  const handleLogout = useCallback(() => {
    setStoredToken(null);
    setCurrentUser(null);
    setLikedTracks([]);
    setLikedIds(new Set());
    setPlaylists([]);
    setHistoryTracks([]);
    setActivePlaylist(null);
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
        await syncUserLibrary();
      } catch {
        await syncUserLibrary().catch(() => {});
      }
    },
    [currentUser, likedIds, syncUserLibrary],
  );

  const handleClearHistory = useCallback(async () => {
    if (!currentUser || !getStoredToken()) return;
    setHistoryTracks([]);
    try {
      await clearPlaybackHistory();
    } catch {
      await syncUserLibrary().catch(() => {});
    }
  }, [currentUser, syncUserLibrary]);

  const handleSelectFilter = useCallback(
    (filter: SidebarFilter | null) => {
      setActivePlaylist(null);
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
      setActivePlaylist(detail);
    },
    [currentUser],
  );

  const handleSelectPlaylist = useCallback(
    async (playlistId: string) => {
      if (!currentUser || !getStoredToken()) {
        setAuthModalOpen(true);
        return;
      }
      setIsLoading(true);
      setError(null);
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

  const handleDeleteActivePlaylist = useCallback(async () => {
    if (!activePlaylist) return;
    await deletePlaylist(activePlaylist.id);
    setPlaylists((prev) => prev.filter((p) => p.id !== activePlaylist.id));
    setActivePlaylist(null);
  }, [activePlaylist]);

  const handleAddTrackToPlaylist = useCallback(
    async (playlistId: string, track: CatalogTrack) => {
      if (!currentUser || !getStoredToken()) {
        setAuthModalOpen(true);
        return;
      }
      await addTrackToPlaylist(playlistId, track);
      await syncUserLibrary();
      if (activePlaylist?.id === playlistId) {
        const updated = await getPlaylistDetail(playlistId);
        setActivePlaylist(updated);
      }
    },
    [currentUser, syncUserLibrary, activePlaylist],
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
    },
    [currentUser, syncUserLibrary],
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    async (track: CatalogTrack) => {
      if (!activePlaylist) return;
      await removeTrackFromPlaylist(activePlaylist.id, track.provider, track.externalId);
      const updated = await getPlaylistDetail(activePlaylist.id);
      setActivePlaylist(updated);
      await syncUserLibrary();
    },
    [activePlaylist, syncUserLibrary],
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

  const currentKey = currentTrack ? getTrackKey(currentTrack) : null;
  const isCurrentLiked = currentTrack ? likedIds.has(currentTrack.externalId) : false;
  const currentIndex = currentKey
    ? queue.findIndex((item) => getTrackKey(item) === currentKey)
    : -1;
  const upNext = currentIndex >= 0 ? queue.slice(currentIndex + 1) : queue.slice(0, 8);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-white">
      <audio ref={audioRef} preload="metadata" />

      <TopBar
        searchQuery={searchQuery}
        searchInputRef={searchInputRef}
        currentUser={currentUser}
        onSearchChange={handleSearchChange}
        onClearSearch={() => {
          setSearchQuery('');
          setSearchResults([]);
          setIsLoading(false);
        }}
        onHomeClick={() => {
          setSearchQuery('');
          setSearchResults([]);
          setActivePlaylist(null);
          setIsLoading(false);
          setSection('Tudo');
        }}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      <div className="flex min-h-0 flex-1 gap-2 px-2 pb-2">
        <LibrarySidebar
          expanded={sidebarExpanded}
          likedTracks={likedTracks}
          trendingTracks={trendingTracks}
          localTracks={localTracks}
          playlists={playlists}
          selectedPlaylistId={activePlaylist?.id ?? null}
          activeFilter={sidebarFilter}
          currentTrackKey={currentKey}
          isPlaying={isPlaying}
          onToggleExpanded={setSidebarExpanded}
          onSelectFilter={handleSelectFilter}
          onOpenLikesTab={() => {
            setActivePlaylist(null);
            setSection('Curtidas');
          }}
          onSelectPlaylist={(id) => void handleSelectPlaylist(id)}
          onCreatePlaylist={handleCreatePlaylist}
          onFocusSearch={() => searchInputRef.current?.focus()}
          onImportLocalFiles={handleImportLocalFiles}
          onPlayTrack={(track, list) => void playTrackItem(track, list)}
        />

        {activePlaylist ? (
          <main className="min-w-0 flex-1 overflow-y-auto rounded-xl border border-line bg-panel p-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-pale-slate">
                  Playlist
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
                  {activePlaylist.name}
                </h1>
                {activePlaylist.description && (
                  <p className="mt-1 text-sm text-pale-slate">
                    {activePlaylist.description}
                  </p>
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
                      className={`flex items-center justify-between gap-3 rounded-lg p-2 transition-colors ${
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
          <CatalogFeed
            section={section}
            searchQuery={searchQuery}
            trendingTracks={trendingTracks}
            searchResults={searchResults}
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
            onToggleLike={(track) => void handleToggleLike(track)}
            onClearHistory={() => void handleClearHistory()}
            onAddTrackToPlaylist={(playlistId, track) =>
              void handleAddTrackToPlaylist(playlistId, track)
            }
            onQuickCreatePlaylistAndAdd={(name, track) =>
              void handleQuickCreatePlaylistAndAdd(name, track)
            }
          />
        )}

        {panel !== null && (
          <NowPlayingPanel
            panel={panel}
            track={currentTrack}
            isLiked={isCurrentLiked}
            upNext={upNext}
            playlists={playlists}
            onClose={() => setPanel(null)}
            onToggleLike={(track) => void handleToggleLike(track)}
            onAddTrackToPlaylist={(playlistId, track) =>
              void handleAddTrackToPlaylist(playlistId, track)
            }
            onPlayTrack={(track, list) => void playTrackItem(track, list)}
          />
        )}
      </div>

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

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(auth) => void handleAuthenticated(auth)}
      />
    </div>
  );
}

export default App;