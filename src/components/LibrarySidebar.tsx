import { Heart, Library, ListFilter, Maximize2, Minimize2, Pin, Plus, Search } from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import { LIBRARY_FILTERS } from '../data.ts';
import type { LibraryItem, LibraryType } from '../data.ts';
import { IconButton } from './IconButton.tsx';

interface LibrarySidebarProps {
  expanded: boolean;
  items: readonly LibraryItem[];
  activeFilter: LibraryType | null;
  activeItemId: string;
  playingTrackId: string;
  isPlaying: boolean;
  onCreateClick?: () => void;
  onToggleExpanded: (next: boolean) => void;
  onSelectFilter: (filter: LibraryType | null) => void;
  onFocusSearch: () => void;
  onSelectItem: (item: LibraryItem) => void;
}

export function LibrarySidebar({
  expanded,
  items,
  activeFilter,
  activeItemId,
  playingTrackId,
  isPlaying,
  onCreateClick,
  onToggleExpanded,
  onSelectFilter,
  onFocusSearch,
  onSelectItem,
}: LibrarySidebarProps) {
  return (
    <aside
      className={`flex shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-panel transition-all duration-200 ${
        expanded ? 'w-72 xl:w-80' : 'w-18'
      }`}
    >
      {expanded ? (
        <>
          <div className="flex items-center justify-between px-4 pb-3 pt-4">
            <button
              type="button"
              onClick={() => onSelectFilter(null)}
              className="flex items-center gap-2.5 text-white/85 transition-colors hover:text-white"
            >
              <Library className="size-5" />
              <span className="text-sm font-semibold tracking-tight">Sua Biblioteca</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onCreateClick}
                className="flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[12.5px] font-medium text-white transition-colors hover:bg-gunmetal"
              >
                <Plus className="size-3.5" />
                Criar
              </button>

              <IconButton
                label="Recolher biblioteca"
                onClick={() => onToggleExpanded(false)}
                className="hover:bg-surface"
              >
                <Minimize2 className="size-3.5" />
              </IconButton>
            </div>
          </div>

          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-4 pb-3">
            {LIBRARY_FILTERS.map((filter) => {
              const active = activeFilter === filter;
              return (
                <button
                  key={filter}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectFilter(active ? null : filter)}
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-black'
                      : 'bg-surface text-pale-slate hover:bg-gunmetal hover:text-white'
                  }`}
                >
                  {filter}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 px-4 pb-2">
            <IconButton
              label="Focar busca"
              size="xs"
              onClick={onFocusSearch}
              className="hover:bg-surface"
            >
              <Search className="size-3.5" />
            </IconButton>
            <button
              type="button"
              className="flex shrink-0 items-center gap-1.5 text-xs text-pale-slate transition-colors hover:text-white"
            >
              Recentes
              <ListFilter className="size-3.5" />
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2 pb-2 pt-3">
          <IconButton
            label="Expandir biblioteca"
            onClick={() => onToggleExpanded(true)}
            className="hover:bg-surface"
          >
            <Library className="size-5" />
          </IconButton>
          <IconButton
            label="Expandir para mostrar nomes"
            size="xs"
            onClick={() => onToggleExpanded(true)}
            className="hover:bg-surface"
          >
            <Maximize2 className="size-3.5" />
          </IconButton>
        </div>
      )}

      <div
        className={`min-h-0 flex-1 overflow-y-auto pb-3 ${
          expanded ? 'space-y-0.5 px-2' : 'flex flex-col items-center space-y-1.5 px-2'
        }`}
      >
        {items.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-pale-slate">Nada encontrado.</p>
        )}

        {items.map((item) => {
          const selected = activeItemId === item.id;
          const playingNow = playingTrackId === item.trackId && isPlaying;

          if (!expanded) {
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.title}
                title={item.title}
                onClick={() => onSelectItem(item)}
                className={`grid size-12 shrink-0 place-items-center rounded-lg transition-colors ${
                  selected ? 'ring-1 ring-white/35' : 'hover:bg-surface'
                }`}
              >
                {item.isLikedCollection ? (
                  <span className="grid size-12 place-items-center rounded-md border border-line bg-surface">
                    <Heart className="size-5 fill-white text-white" />
                  </span>
                ) : (
                  <AlbumArt
                    coverKey={item.coverKey}
                    className={`size-12 ${item.isArtist ? 'rounded-full' : 'rounded-md'}`}
                  />
                )}
              </button>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectItem(item)}
              className={`flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors ${
                selected ? 'bg-surface' : 'hover:bg-surface/60'
              }`}
            >
              {item.isLikedCollection ? (
                <span className="grid size-12 shrink-0 place-items-center rounded-md border border-line bg-surface">
                  <Heart className="size-5 fill-white text-white" />
                </span>
              ) : (
                <AlbumArt
                  coverKey={item.coverKey}
                  className={`size-12 ${item.isArtist ? 'rounded-full' : 'rounded-md'}`}
                />
              )}
              <span className="min-w-0 flex-1">
                <span
                  className={`block truncate text-[13px] ${
                    playingNow ? 'font-semibold text-white' : 'font-medium text-white/90'
                  }`}
                >
                  {item.title}
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-pale-slate">
                  {item.pinned && <Pin className="size-3 shrink-0 rotate-45 text-white/80" />}
                  <span className="truncate">{item.subtitle}</span>
                </span>
              </span>
              {playingNow && (
                <span className="flex h-3 shrink-0 items-end gap-0.5 pr-1" aria-label="Tocando">
                  <span className="eq-bar-live h-2.5 w-0.5 bg-white" />
                  <span
                    className="eq-bar-live h-3 w-0.5 bg-white"
                    style={{ animationDelay: '0.2s' }}
                  />
                  <span
                    className="eq-bar-live h-2 w-0.5 bg-white"
                    style={{ animationDelay: '0.4s' }}
                  />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
}