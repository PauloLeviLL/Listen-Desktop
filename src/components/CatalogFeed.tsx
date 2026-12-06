import type { ReactNode } from 'react';
import { Heart, Pause, Play } from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import { DAILY_MIXES, FAVORITE_ALBUMS, LIBRARY_ITEMS } from '../data.ts';
import type { CoverKey, Track } from '../data.ts';
import { formatTime } from '../player.ts';

export type SectionTab = 'Tudo' | 'Músicas' | 'Fila' | 'Álbuns' | 'Artistas' | 'Curtidas';

const SECTION_TABS: SectionTab[] = ['Tudo', 'Músicas', 'Fila', 'Álbuns', 'Artistas', 'Curtidas'];
const CARD_GRID = 'mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

interface MediaCardProps {
  coverKey: CoverKey;
  title: string;
  subtitle: string;
  badge?: string;
  active: boolean;
  onPlay: () => void;
}

function MediaCard({ coverKey, title, subtitle, badge, active, onPlay }: MediaCardProps) {
  return (
    <button
      type="button"
      onClick={onPlay}
      className={`group flex flex-col gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
        active
          ? 'border-white/20 bg-surface'
          : 'border-transparent bg-surface/60 hover:border-line hover:bg-surface'
      }`}
    >
      <span className="relative block aspect-square w-full overflow-hidden rounded-md">
        <AlbumArt coverKey={coverKey} className="size-full rounded-md" />
        {badge && (
          <span className="absolute left-2 top-2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
            {badge}
          </span>
        )}
        <span
          className={`absolute bottom-2 right-2 grid size-9 place-items-center rounded-full bg-white text-black shadow-md transition-opacity ${
            active
              ? 'opacity-100'
              : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'
          }`}
        >
          {active ? (
            <Pause className="size-3.5 fill-current" />
          ) : (
            <Play className="ml-0.5 size-3.5 fill-current" />
          )}
        </span>
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-medium text-white">{title}</span>
        <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-pale-slate">
          {subtitle}
        </span>
      </span>
    </button>
  );
}

interface TrackRowProps {
  track: Track;
  index: number;
  current: boolean;
  playing: boolean;
  liked: boolean;
  onPlay: () => void;
  onToggleLike: () => void;
}

function TrackRow({ track, index, current, playing, liked, onPlay, onToggleLike }: TrackRowProps) {
  return (
    <div
      className={`group flex items-center gap-3.5 px-4 py-2.5 transition-colors ${
        current ? 'bg-surface' : 'hover:bg-surface/70'
      }`}
    >
      <button
        type="button"
        onClick={onPlay}
        className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
      >
        <span className="grid w-5 shrink-0 place-items-center text-xs tabular-nums text-pale-slate">
          {current && playing ? (
            <span className="flex h-3 items-end gap-0.5" aria-label="Tocando">
              <span className="eq-bar-live h-3 w-0.5 bg-white" />
              <span
                className="eq-bar-live h-3 w-0.5 bg-white"
                style={{ animationDelay: '0.22s' }}
              />
              <span
                className="eq-bar-live h-3 w-0.5 bg-white"
                style={{ animationDelay: '0.44s' }}
              />
            </span>
          ) : (
            index + 1
          )}
        </span>
        <AlbumArt coverKey={track.coverKey} className="size-10 shrink-0 rounded" />
        <span className="min-w-0 flex-1">
          <span
            className={`block truncate text-[13px] ${
              current ? 'font-semibold text-white' : 'font-medium text-white/90'
            }`}
          >
            {track.title}
          </span>
          <span className="block truncate text-xs text-pale-slate">{track.artist}</span>
        </span>
        <span className="hidden min-w-0 flex-1 truncate text-xs text-pale-slate/80 xl:block">
          {track.album}
        </span>
      </button>

      <button
        type="button"
        aria-label={liked ? 'Remover das curtidas' : 'Curtir faixa'}
        onClick={onToggleLike}
        className={`grid size-7 shrink-0 place-items-center rounded-full transition-opacity ${
          liked
            ? 'text-white opacity-100'
            : 'text-white/55 opacity-0 hover:text-white group-hover:opacity-100'
        }`}
      >
        <Heart className={`size-3.5 ${liked ? 'fill-white' : ''}`} />
      </button>

      <span className="w-10 shrink-0 text-right text-xs tabular-nums text-pale-slate">
        {formatTime(track.duration)}
      </span>
    </div>
  );
}

interface CatalogFeedProps {
  section: SectionTab;
  searchQuery: string;
  tracks: readonly Track[];
  currentTrackId: string;
  isPlaying: boolean;
  likedIds: ReadonlySet<string>;
  onSelectSection: (tab: SectionTab) => void;
  onPlayTrack: (trackId: string) => void;
  onToggleLike: (trackId: string) => void;
}

export function CatalogFeed({
  section,
  searchQuery,
  tracks,
  currentTrackId,
  isPlaying,
  likedIds,
  onSelectSection,
  onPlayTrack,
  onToggleLike,
}: CatalogFeedProps) {
  const greeting = getGreeting();
  const trimmedQuery = searchQuery.trim();
  const isActive = (trackId: string) => currentTrackId === trackId && isPlaying;
  const artistItems = LIBRARY_ITEMS.filter((item) => item.isArtist);

  let content: ReactNode;

  if (trimmedQuery && section === 'Tudo') {
    content = (
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-semibold text-white">Resultados para “{trimmedQuery}”</h2>
          <span className="text-xs tabular-nums text-pale-slate">
            {tracks.length} {tracks.length === 1 ? 'faixa' : 'faixas'}
          </span>
        </div>
        {tracks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line py-14 text-center text-sm text-pale-slate">
            Nenhuma faixa encontrada.
          </div>
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
            {tracks.map((t, i) => (
              <TrackRow
                key={t.id}
                track={t}
                index={i}
                current={currentTrackId === t.id}
                playing={isPlaying}
                liked={likedIds.has(t.id)}
                onPlay={() => onPlayTrack(t.id)}
                onToggleLike={() => onToggleLike(t.id)}
              />
            ))}
          </div>
        )}
      </section>
    );
  } else if (section === 'Tudo') {
    content = (
      <div className="space-y-7">
        <section className="space-y-2">
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-pale-slate">
            {greeting}
          </span>
          <h1 className="text-xl font-semibold tracking-tight text-white">Feito para você</h1>
          <div className={CARD_GRID}>
            {DAILY_MIXES.map((mix) => (
              <MediaCard
                key={mix.id}
                coverKey={mix.coverKey}
                title={mix.title}
                subtitle={mix.artists}
                badge={mix.number}
                active={isActive(mix.trackId)}
                onPlay={() => onPlayTrack(mix.trackId)}
              />
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold tracking-tight text-white">Álbuns e destaques</h2>
          <div className={CARD_GRID}>
            {FAVORITE_ALBUMS.map((album) => (
              <MediaCard
                key={album.id}
                coverKey={album.coverKey}
                title={album.title}
                subtitle={`${album.year} • ${album.artist}`}
                active={isActive(album.trackId)}
                onPlay={() => onPlayTrack(album.trackId)}
              />
            ))}
          </div>
        </section>
      </div>
    );
  } else if (section === 'Álbuns') {
    content = (
      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight text-white">Álbuns</h2>
        <div className={CARD_GRID}>
          {FAVORITE_ALBUMS.map((album) => (
            <MediaCard
              key={album.id}
              coverKey={album.coverKey}
              title={album.title}
              subtitle={`${album.year} • ${album.artist}`}
              active={isActive(album.trackId)}
              onPlay={() => onPlayTrack(album.trackId)}
            />
          ))}
        </div>
      </section>
    );
  } else if (section === 'Artistas') {
    content = (
      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight text-white">Artistas</h2>
        <div className={CARD_GRID}>
          {artistItems.map((artist) => (
            <button
              key={artist.id}
              type="button"
              onClick={() => onPlayTrack(artist.trackId)}
              className="flex flex-col items-center gap-2.5 rounded-lg border border-transparent bg-surface/60 p-4 text-center transition-colors hover:border-line hover:bg-surface"
            >
              <AlbumArt coverKey={artist.coverKey} className="size-24 rounded-full" />
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium text-white">{artist.title}</div>
                <div className="truncate text-xs text-pale-slate">{artist.subtitle}</div>
              </div>
            </button>
          ))}
        </div>
      </section>
    );
  } else {
    const heading =
      section === 'Fila'
        ? `Fila (${tracks.length})`
        : section === 'Curtidas'
          ? `Curtidas (${tracks.length})`
          : 'Todas as músicas';

    content = (
      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight text-white">{heading}</h2>
        {tracks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line py-14 text-center text-sm text-pale-slate">
            Nenhuma faixa por aqui ainda.
          </div>
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
            {tracks.map((t, i) => (
              <TrackRow
                key={t.id}
                track={t}
                index={i}
                current={currentTrackId === t.id}
                playing={isPlaying}
                liked={likedIds.has(t.id)}
                onPlay={() => onPlayTrack(t.id)}
                onToggleLike={() => onToggleLike(t.id)}
              />
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <main className="catalog-panel-gradient flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {SECTION_TABS.map((tab) => {
            const active = section === tab;
            return (
              <button
                key={tab}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectSection(tab)}
                className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                  active
                    ? 'bg-white text-black'
                    : 'bg-surface text-pale-slate hover:bg-gunmetal hover:text-white'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{content}</div>
    </main>
  );
}