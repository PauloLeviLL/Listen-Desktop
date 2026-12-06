import { Heart, X } from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import type { Track } from '../data.ts';
import { formatTime } from '../player.ts';
import { IconButton } from './IconButton.tsx';

export type PanelTab = 'nowPlaying' | 'queue';

interface NowPlayingPanelProps {
  panel: PanelTab;
  track: Track;
  currentTime: number;
  isLiked: boolean;
  upNext: readonly Track[];
  onClose: () => void;
  onToggleLike: (trackId: string) => void;
  onSeek: (time: number) => void;
  onPlayTrack: (trackId: string) => void;
}

export function NowPlayingPanel({
  panel,
  track,
  currentTime,
  isLiked,
  upNext,
  onClose,
  onToggleLike,
  onSeek,
  onPlayTrack,
}: NowPlayingPanelProps) {
  const activeLine = track.lyrics.findLastIndex((line) => currentTime >= line.time);

  return (
    <aside className="hidden w-80 shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-panel lg:flex xl:w-85">
      <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-4">
        <span className="truncate text-sm font-semibold">
          {panel === 'queue' ? 'Fila de reprodução' : track.contextTitle}
        </span>
        <IconButton label="Fechar painel" size="xs" onClick={onClose} className="hover:bg-surface">
          <X className="size-4" />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-5">
        {panel === 'queue' ? (
          <>
            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-pale-slate">
                Tocando agora
              </h3>
              <div className="flex items-center gap-3 rounded-lg border border-line bg-surface p-2.5">
                <AlbumArt coverKey={track.coverKey} className="size-11 rounded-md" />
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold">{track.title}</div>
                  <div className="truncate text-xs text-pale-slate">{track.artist}</div>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-pale-slate">
                Próximas na fila
              </h3>
              {upNext.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onPlayTrack(t.id)}
                  className="flex w-full items-center justify-between gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-surface"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <AlbumArt coverKey={t.coverKey} className="size-10 rounded" />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-white/90">
                        {t.title}
                      </span>
                      <span className="block truncate text-xs text-pale-slate">{t.artist}</span>
                    </span>
                  </span>
                  <span className="text-[11px] tabular-nums text-pale-slate">
                    {formatTime(t.duration)}
                  </span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <AlbumArt coverKey={track.coverKey} className="aspect-square w-full rounded-lg" />

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-xl font-semibold tracking-tight">{track.title}</h2>
                <p className="truncate text-sm text-pale-slate">{track.artist}</p>
              </div>
              <IconButton
                label={isLiked ? 'Remover das curtidas' : 'Curtir faixa'}
                active={isLiked}
                size="md"
                onClick={() => onToggleLike(track.id)}
                className="hover:bg-surface"
              >
                <Heart className={`size-5 ${isLiked ? 'fill-white' : ''}`} />
              </IconButton>
            </div>

            <section className="space-y-2.5 rounded-lg border border-line bg-surface/60 p-3.5">
              <h3 className="text-[12px] font-semibold text-white/85">Letra</h3>
              {track.lyrics.length === 0 ? (
                <p className="text-[12.5px] text-pale-slate">Letra indisponível para esta faixa.</p>
              ) : (
                <div className="space-y-2">
                  {track.lyrics.map((line, index) => (
                    <button
                      key={line.time}
                      type="button"
                      onClick={() => onSeek(line.time)}
                      className={`block w-full text-left text-[14px] font-medium leading-snug transition-colors ${
                        index === activeLine ? 'text-white' : 'text-white/35 hover:text-white/70'
                      }`}
                    >
                      {line.text}
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-2.5 rounded-lg border border-line bg-surface/60 p-3.5">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-[12px] font-semibold text-white/85">Créditos</h3>
                <span className="truncate text-[11px] text-pale-slate">{track.album}</span>
              </div>
              <div className="space-y-2">
                {track.credits.map((credit) => (
                  <div key={`${credit.role}-${credit.name}`}>
                    <div className="text-[12.5px] font-medium text-white/90">{credit.name}</div>
                    <div className="text-xs text-pale-slate">{credit.role}</div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}