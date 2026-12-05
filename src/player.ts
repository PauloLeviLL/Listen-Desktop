import { TRACKS, getTrack, getTrackIndex } from './data.ts';

export type RepeatMode = 'off' | 'all' | 'one';

export interface PlayerState {
  trackId: string;
  /** Posição atual em segundos. */
  time: number;
  playing: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
}

export type PlayerAction =
  | { type: 'play'; trackId: string }
  | { type: 'toggle' }
  | { type: 'seek'; time: number }
  | { type: 'next'; rand: number }
  | { type: 'prev' }
  | { type: 'tick'; rand: number }
  | { type: 'toggleShuffle' }
  | { type: 'cycleRepeat' };

export const INITIAL_PLAYER: PlayerState = {
  trackId: 'tr-1',
  time: 56,
  playing: false,
  shuffle: false,
  repeat: 'off',
};

export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Avança para a próxima faixa. `rand` (0 <= rand < 1) vem de fora para que o
 * reducer continue puro. `auto` indica fim natural da faixa (e não clique).
 */
function advance(state: PlayerState, rand: number, auto: boolean): PlayerState {
  if (auto && state.repeat === 'one') {
    return { ...state, time: 0 };
  }

  if (state.shuffle) {
    const pool = TRACKS.filter((t) => t.id !== state.trackId);
    if (pool.length > 0) {
      const index = Math.min(pool.length - 1, Math.floor(rand * pool.length));
      return { ...state, trackId: pool[index].id, time: 0, playing: true };
    }
  }

  const index = getTrackIndex(state.trackId);
  const isLast = index === TRACKS.length - 1;

  if (auto && isLast && state.repeat === 'off') {
    return { ...state, time: 0, playing: false };
  }

  return { ...state, trackId: TRACKS[(index + 1) % TRACKS.length].id, time: 0, playing: true };
}

export function playerReducer(state: PlayerState, action: PlayerAction): PlayerState {
  switch (action.type) {
    case 'play':
      if (action.trackId === state.trackId) {
        return { ...state, playing: !state.playing };
      }
      return { ...state, trackId: action.trackId, time: 0, playing: true };

    case 'toggle':
      return { ...state, playing: !state.playing };

    case 'seek': {
      const { duration } = getTrack(state.trackId);
      return { ...state, time: Math.min(duration, Math.max(0, action.time)) };
    }

    case 'next':
      return advance(state, action.rand, false);

    case 'prev': {
      if (state.time > 4) {
        return { ...state, time: 0 };
      }
      const index = getTrackIndex(state.trackId);
      const prev = TRACKS[(index - 1 + TRACKS.length) % TRACKS.length];
      return { ...state, trackId: prev.id, time: 0, playing: true };
    }

    case 'tick': {
      if (!state.playing) return state;
      const { duration } = getTrack(state.trackId);
      if (state.time + 1 >= duration) {
        return advance(state, action.rand, true);
      }
      return { ...state, time: state.time + 1 };
    }

    case 'toggleShuffle':
      return { ...state, shuffle: !state.shuffle };

    case 'cycleRepeat':
      return {
        ...state,
        repeat: state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off',
      };
  }
}
