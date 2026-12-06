import { Heart, X } from 'lucide-react';
import { AlbumArt } from '../covers.tsx';
import {
  formatTime,
  getTrackKey,
  type CatalogTrack,
} from '../services/listenApi.ts';
import { IconButton } from './IconButton.tsx';

export type PanelTab = 'nowPlaying' | 'queue';

interface NowPlayingPanelProps {
  panel: PanelTab;
  track: CatalogTrack | null;
  isLiked: boolean;
  upNext: readonly CatalogTrack[];
  onClose: () => void;
  onToggleLike: (track: CatalogTrack) => void;
  onPlayTrack: (track: CatalogTrack, list: readonly CatalogTrack[]) => void;
}

export function NowPlayingPanel({
  panel,
  track,
  isLiked,
  upNext,
  onClose,
  onToggleLike,
  onPlayTrack,
}: NowPlayingPanelProps) {
  return (
    <aside className="hidden w-80 shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-panel lg:flex xl:w-85">
      <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-4">
        <span className="truncate text-sm font-semibold">
          {panel === 'queue' ? 'Fila de reprodução' : track?.album ?? 'Tocando agora'}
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
              {track ? (
                <div className="flex items-center gap-3 rounded-lg border border-line bg-surface p-2.5">
                  <AlbumArt
                    artworkUrl={track.artworkUrl}
                    alt={track.title}
                    className="size-11 rounded-md"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold">{track.title}</div>
                    <div className="truncate text-xs text-pale-slate">{track.artist}</div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-pale-slate">Nenhuma faixa selecionada.</p>
              )}
            </div>

            <div className="space-y-1.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-pale-slate">
                Próximas na fila
              </h3>
              {upNext.length === 0 ? (
                <p className="text-xs text-pale-slate">Sem próximas faixas na fila.</p>
              ) : (
                upNext.map((t) => (
                  <button
                    key={getTrackKey(t)}
                    type="button"
                    onClick={() => onPlayTrack(t, upNext)}
                    className="flex w-full items-center justify-between gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-surface"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <AlbumArt
                        artworkUrl={t.artworkUrl}
                        alt={t.title}
                        className="size-10 rounded"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-medium text-white/90">
                          {t.title}
                        </span>
                        <span className="block truncate text-xs text-pale-slate">
                          {t.artist}
                        </span>
                      </span>
                    </span>
                    <span className="text-[11px] tabular-nums text-pale-slate">
                      {formatTime(t.durationSeconds)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </>
        ) : track ? (
          <>
            <AlbumArt
              artworkUrl={track.artworkUrl}
              alt={track.title}
              className="aspect-square w-full rounded-lg"
            />

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-xl font-semibold tracking-tight">{track.title}</h2>
                <p className="truncate text-sm text-pale-slate">{track.artist}</p>
              </div>
              {!track.isLocal && (
                <IconButton
                  label={isLiked ? 'Remover das curtidas' : 'Curtir faixa'}
                  active={isLiked}
                  size="md"
                  onClick={() => onToggleLike(track)}
                  className="hover:bg-surface"
                >
                  <Heart className={`size-5 ${isLiked ? 'fill-white' : ''}`} />
                </IconButton>
              )}
            </div>

            <section className="space-y-2 rounded-lg border border-line bg-surface/60 p-3.5">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-[12px] font-semibold text-white/85">Detalhes da faixa</h3>
                <span className="truncate text-[11px] text-pale-slate">{track.provider}</span>
              </div>
              <div className="space-y-1.5 text-xs">
                <div>
                  <span className="text-pale-slate">Álbum: </span>
                  <span className="text-white/90">{track.album}</span>
                </div>
                <div>
                  <span className="text-pale-slate">Duração: </span>
                  <span className="tabular-nums text-white/90">
                    {formatTime(track.durationSeconds)}
                  </span>
                </div>
              </div>
            </section>
          </>
        ) : (
          <p className="text-xs text-pale-slate">Clique em uma faixa para ver os detalhes.</p>
        )}
      </div>
    </aside>
  );
}