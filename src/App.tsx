import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthModal } from './components/AuthModal.tsx';
import { CatalogFeed, type SectionTab } from './components/CatalogFeed.tsx';
import {
  LibrarySidebar,
  type SidebarFilter,
} from './components/LibrarySidebar.tsx';
import { NowPlayingPanel, type PanelTab } from './components/NowPlayingPanel.tsx';
import { PlayerBar } from './components/PlayerBar.tsx';
import { TopBar } from './components/TopBar.tsx';
import {
  getCurrentUser,
  getLikedTracks,
  getStoredToken,
  getTrackKey,
  getTrendingTracks,
  searchCatalogTracks,
  setStoredToken,
  toggleLikeTrack,
  type AuthResponse,
  type AuthUser,
  type CatalogTrack,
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
  const [localTracks, setLocalTracks] = useState<CatalogTrack[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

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

  const syncLikesForUser = useCallback(async () => {
    const likesData = await getLikedTracks();
    setLikedTracks(likesData);
    setLikedIds(new Set(likesData.map((item) => item.externalId)));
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
            await syncLikesForUser();
          } catch {
            setStoredToken(null);
            if (!active) return;
            setCurrentUser(null);
            setLikedTracks([]);
            setLikedIds(new Set());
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
  }, [syncLikesForUser]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    let active = true;

    const timeoutId = window.setTimeout(async () => {
      setIsLoading(true);
      setError(null);
      try {
        const results = await searchCatalogTracks(trimmed);
        if (!active) return;
        setSearchResults(results);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erro na busca');
      } finally {
        if (active) setIsLoading(false);
      }
    }, 350);

    return () => {
      active = false;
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
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Falha ao reproduzir áudio');
      }
    },
    [currentTrack],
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
    if (!value.trim()) {
      setSearchResults([]);
      setIsLoading(false);
    }
  }, []);

  const handleAuthenticated = useCallback(
    async (auth: AuthResponse) => {
      setStoredToken(auth.accessToken);
      setCurrentUser(auth.user);
      try {
        await syncLikesForUser();
      } catch {
        setLikedTracks([]);
        setLikedIds(new Set());
      }
    },
    [syncLikesForUser],
  );

  const handleLogout = useCallback(() => {
    setStoredToken(null);
    setCurrentUser(null);
    setLikedTracks([]);
    setLikedIds(new Set());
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
        await syncLikesForUser();
      } catch {
        await syncLikesForUser().catch(() => {});
      }
    },
    [currentUser, likedIds, syncLikesForUser],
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

      <div className="relative">
        <TopBar
          searchQuery={searchQuery}
          searchInputRef={searchInputRef}
          onSearchChange={handleSearchChange}
          onClearSearch={() => {
            setSearchQuery('');
            setSearchResults([]);
            setIsLoading(false);
          }}
          onHomeClick={() => {
            setSearchQuery('');
            setSearchResults([]);
            setIsLoading(false);
            setSection('Tudo');
          }}
        />

        <div className="absolute right-4 top-1/2 z-20 flex -translate-y-1/2 items-center gap-2">
          {currentUser ? (
            <>
              <span className="hidden rounded-full border border-white/10 bg-[#121215] px-3 py-1 text-xs text-zinc-200 sm:inline-block">
                {currentUser.name}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-full border border-white/15 bg-[#121215] px-3 py-1 text-xs font-medium text-zinc-300 transition hover:border-white/30 hover:text-white"
              >
                Sair
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="rounded-full border border-white/15 bg-[#121215] px-3.5 py-1 text-xs font-semibold text-white transition hover:border-white/35 hover:bg-white/10"
            >
              Entrar
            </button>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-2 px-2 pb-2">
        <LibrarySidebar
          expanded={sidebarExpanded}
          likedTracks={likedTracks}
          trendingTracks={trendingTracks}
          localTracks={localTracks}
          activeFilter={sidebarFilter}
          currentTrackKey={currentKey}
          isPlaying={isPlaying}
          onToggleExpanded={setSidebarExpanded}
          onSelectFilter={setSidebarFilter}
          onOpenLikesTab={() => setSection('Curtidas')}
          onFocusSearch={() => searchInputRef.current?.focus()}
          onImportLocalFiles={handleImportLocalFiles}
          onPlayTrack={(track, list) => void playTrackItem(track, list)}
        />

        <CatalogFeed
          section={section}
          searchQuery={searchQuery}
          trendingTracks={trendingTracks}
          searchResults={searchResults}
          likedTracks={likedTracks}
          queueTracks={queue}
          currentTrackKey={currentKey}
          isPlaying={isPlaying}
          isLoading={isLoading}
          error={error}
          likedIds={likedIds}
          onSelectSection={setSection}
          onPlayTrack={(track, list) => void playTrackItem(track, list)}
          onToggleLike={(track) => void handleToggleLike(track)}
        />

        {panel !== null && (
          <NowPlayingPanel
            panel={panel}
            track={currentTrack}
            isLiked={isCurrentLiked}
            upNext={upNext}
            onClose={() => setPanel(null)}
            onToggleLike={(track) => void handleToggleLike(track)}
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