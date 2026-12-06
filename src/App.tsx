import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { CatalogFeed } from './components/CatalogFeed.tsx';
import type { SectionTab } from './components/CatalogFeed.tsx';
import { LibrarySidebar } from './components/LibrarySidebar.tsx';
import { NowPlayingPanel } from './components/NowPlayingPanel.tsx';
import type { PanelTab } from './components/NowPlayingPanel.tsx';
import { PlayerBar } from './components/PlayerBar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { INITIAL_LIKED, LIBRARY_ITEMS, TRACKS, getTrack, getTrackIndex } from './data.ts';
import type { LibraryItem, LibraryType } from './data.ts';
import { INITIAL_PLAYER, playerReducer } from './player.ts';

export default function App() {
  const [player, dispatch] = useReducer(playerReducer, INITIAL_PLAYER);
  const [liked, setLiked] = useState<ReadonlySet<string>>(() => new Set(INITIAL_LIKED));

  const [section, setSection] = useState<SectionTab>('Tudo');
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [libraryFilter, setLibraryFilter] = useState<LibraryType | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeLibraryId, setActiveLibraryId] = useState('lib-1');
  const [panel, setPanel] = useState<PanelTab | null>('nowPlaying');

  const [volume, setVolume] = useState(76);
  const [muted, setMuted] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const track = getTrack(player.trackId);
  const isLiked = liked.has(track.id);

  useEffect(() => {
    if (!player.playing) return;
    const id = window.setInterval(() => {
      dispatch({ type: 'tick', rand: Math.random() });
    }, 1000);
    return () => window.clearInterval(id);
  }, [player.playing]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        window.requestAnimationFrame(() => searchInputRef.current?.focus());
        return;
      }
      if (e.code !== 'Space') return;

      const target = e.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || target.isContentEditable) {
          return;
        }
      }
      e.preventDefault();
      dispatch({ type: 'toggle' });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const currentIndex = getTrackIndex(player.trackId);
  const orderedQueue = useMemo(
    () => [TRACKS[currentIndex], ...TRACKS.slice(currentIndex + 1), ...TRACKS.slice(0, currentIndex)],
    [currentIndex],
  );

  const filteredLibrary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return LIBRARY_ITEMS.filter((item) => {
      const matchesType = libraryFilter === null || item.type === libraryFilter;
      const matchesQuery =
        !q || item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q);
      return matchesType && matchesQuery;
    });
  }, [libraryFilter, searchQuery]);

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base =
      section === 'Curtidas'
        ? TRACKS.filter((t) => liked.has(t.id))
        : section === 'Fila'
          ? orderedQueue
          : TRACKS;

    if (!q) return base;
    return base.filter((t) =>
      [t.title, t.artist, t.album].some((v) => v.toLowerCase().includes(q)),
    );
  }, [liked, orderedQueue, searchQuery, section]);

  const play = (trackId: string) => dispatch({ type: 'play', trackId });

  const toggleLike = (trackId: string) => {
    setLiked((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return next;
    });
  };

  const handleSelectLibraryItem = (item: LibraryItem) => {
    setActiveLibraryId(item.id);
    if (!sidebarExpanded) setSidebarExpanded(true);
    play(item.trackId);
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-canvas text-white">
      <TopBar
        searchQuery={searchQuery}
        searchInputRef={searchInputRef}
        onSearchChange={setSearchQuery}
        onClearSearch={() => setSearchQuery('')}
        onHomeClick={() => {
          setSearchQuery('');
          setSection('Tudo');
        }}
      />

      <div className="flex min-h-0 flex-1 gap-2 bg-canvas px-2 pb-2">
        <LibrarySidebar
          expanded={sidebarExpanded}
          items={filteredLibrary}
          activeFilter={libraryFilter}
          activeItemId={activeLibraryId}
          playingTrackId={player.trackId}
          isPlaying={player.playing}
          onToggleExpanded={setSidebarExpanded}
          onSelectFilter={setLibraryFilter}
          onFocusSearch={() => searchInputRef.current?.focus()}
          onSelectItem={handleSelectLibraryItem}
        />

        <CatalogFeed
          section={section}
          searchQuery={searchQuery}
          tracks={filteredTracks}
          currentTrackId={player.trackId}
          isPlaying={player.playing}
          likedIds={liked}
          onSelectSection={setSection}
          onPlayTrack={play}
          onToggleLike={toggleLike}
        />

        {panel !== null && (
          <NowPlayingPanel
            panel={panel}
            track={track}
            currentTime={player.time}
            isLiked={isLiked}
            upNext={orderedQueue.slice(1)}
            onClose={() => setPanel(null)}
            onToggleLike={toggleLike}
            onSeek={(time) => dispatch({ type: 'seek', time })}
            onPlayTrack={play}
          />
        )}
      </div>

      <PlayerBar
        player={player}
        track={track}
        isLiked={isLiked}
        panel={panel}
        volume={volume}
        muted={muted}
        onToggleLike={toggleLike}
        onToggleShuffle={() => dispatch({ type: 'toggleShuffle' })}
        onPrev={() => dispatch({ type: 'prev' })}
        onTogglePlay={() => dispatch({ type: 'toggle' })}
        onNext={() => dispatch({ type: 'next', rand: Math.random() })}
        onCycleRepeat={() => dispatch({ type: 'cycleRepeat' })}
        onSeek={(time) => dispatch({ type: 'seek', time })}
        onTogglePanel={(tab) => setPanel((prev) => (prev === tab ? null : tab))}
        onToggleSidebarPanel={() => setPanel((prev) => (prev === null ? 'nowPlaying' : null))}
        onToggleMute={() => setMuted((m) => !m)}
        onChangeVolume={(value) => {
          setVolume(value);
          setMuted(false);
        }}
      />
    </div>
  );
}