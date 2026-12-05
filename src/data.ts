export type CoverKey =
  | 'infinito'
  | 'mix01'
  | 'mix02'
  | 'mix03'
  | 'mix04'
  | 'mix05'
  | 'diverDown'
  | 'rubberSoul'
  | 'agentProvocateur'
  | 'reckless'
  | 'withTheBeatles'
  | 'polyphia';

export interface LyricLine {
  /** Segundo da faixa em que a linha começa. */
  time: number;
  text: string;
}

export interface Credit {
  role: string;
  name: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  contextTitle: string;
  /** Duração em segundos. */
  duration: number;
  coverKey: CoverKey;
  credits: Credit[];
  /** Vazio quando a letra não está disponível. */
  lyrics: LyricLine[];
}

export const FEED_FILTERS = ['Tudo', 'Músicas', 'Seguindo', 'Podcasts', 'Audiolivros'] as const;
export type FeedFilter = (typeof FEED_FILTERS)[number];

export const LIBRARY_FILTERS = ['Playlists', 'Artistas', 'Álbuns', 'Podcasts'] as const;
export type LibraryType = (typeof LIBRARY_FILTERS)[number];

export interface LibraryItem {
  id: string;
  title: string;
  subtitle: string;
  type: LibraryType;
  coverKey: CoverKey;
  trackId: string;
  pinned?: boolean;
  isLikedCollection?: boolean;
  isArtist?: boolean;
}

export interface DailyMix {
  id: string;
  number: string;
  title: string;
  artists: string;
  coverKey: CoverKey;
  trackId: string;
}

export interface AlbumItem {
  id: string;
  title: string;
  artist: string;
  year: string;
  coverKey: CoverKey;
  trackId: string;
}

export interface RecentItem {
  id: string;
  title: string;
  subtitle: string;
  coverKey: CoverKey;
  trackId: string;
}

export const TRACKS: Track[] = [
  {
    id: 'tr-1',
    title: 'Infinito amor',
    artist: 'Jorge Vercillo',
    album: 'Em Tudo Que É Belo',
    contextTitle: 'Levi e Lice',
    duration: 275,
    coverKey: 'infinito',
    credits: [
      { role: 'Artista principal', name: 'Jorge Vercillo' },
      { role: 'Composição', name: 'Jorge Vercillo' },
      { role: 'Produção musical', name: 'Jorge Vercillo, André Neiva' },
    ],
    lyrics: [],
  },
  {
    id: 'tr-2',
    title: 'Paranoid',
    artist: 'Black Sabbath',
    album: 'Paranoid (Remastered)',
    contextTitle: 'Daily Mix 03',
    duration: 168,
    coverKey: 'mix03',
    credits: [
      { role: 'Artista principal', name: 'Black Sabbath' },
      { role: 'Guitarra', name: 'Tony Iommi' },
      { role: 'Produção', name: 'Rodger Bain' },
    ],
    lyrics: [],
  },
  {
    id: 'tr-3',
    title: 'Norwegian Wood (This Bird Has Flown)',
    artist: 'The Beatles',
    album: 'Rubber Soul (Remastered 2009)',
    contextTitle: 'Rubber Soul',
    duration: 125,
    coverKey: 'rubberSoul',
    credits: [
      { role: 'Artista principal', name: 'The Beatles' },
      { role: 'Composição', name: 'Lennon–McCartney' },
      { role: 'Produção', name: 'George Martin' },
    ],
    lyrics: [],
  },
  {
    id: 'tr-4',
    title: 'Pretty Woman',
    artist: 'Van Halen',
    album: 'Diver Down (Remastered)',
    contextTitle: 'Diver Down',
    duration: 173,
    coverKey: 'diverDown',
    credits: [
      { role: 'Artista principal', name: 'Van Halen' },
      { role: 'Guitarra', name: 'Eddie Van Halen' },
      { role: 'Produção', name: 'Ted Templeman' },
    ],
    lyrics: [],
  },
  {
    id: 'tr-5',
    title: 'I Want to Know What Love Is',
    artist: 'Foreigner',
    album: 'Agent Provocateur',
    contextTitle: 'Agent Provocateur',
    duration: 304,
    coverKey: 'agentProvocateur',
    credits: [
      { role: 'Artista principal', name: 'Foreigner' },
      { role: 'Composição', name: 'Mick Jones' },
      { role: 'Produção', name: 'Alex Sadkin, Mick Jones' },
    ],
    lyrics: [],
  },
  {
    id: 'tr-6',
    title: 'Summer of 69',
    artist: 'Bryan Adams',
    album: 'Reckless (30th Anniversary)',
    contextTitle: 'Reckless',
    duration: 216,
    coverKey: 'reckless',
    credits: [
      { role: 'Artista principal', name: 'Bryan Adams' },
      { role: 'Composição', name: 'Bryan Adams, Jim Vallance' },
      { role: 'Produção', name: 'Bob Clearmountain, Bryan Adams' },
    ],
    lyrics: [],
  },
  {
    id: 'tr-7',
    title: 'All My Loving',
    artist: 'The Beatles',
    album: 'With The Beatles (Remastered 2009)',
    contextTitle: 'With The Beatles',
    duration: 127,
    coverKey: 'withTheBeatles',
    credits: [
      { role: 'Artista principal', name: 'The Beatles' },
      { role: 'Composição', name: 'Lennon–McCartney' },
      { role: 'Produção', name: 'George Martin' },
    ],
    lyrics: [],
  },
  {
    id: 'tr-8',
    title: 'Playing God',
    artist: 'Polyphia',
    album: 'Remember That You Will Die',
    contextTitle: 'Polyphia',
    duration: 205,
    coverKey: 'polyphia',
    credits: [
      { role: 'Artista principal', name: 'Polyphia' },
      { role: 'Guitarras', name: 'Tim Henson, Scott LePage' },
      { role: 'Produção', name: 'Judge, Tim Henson' },
    ],
    lyrics: [
      { time: 0, text: '[Instrumental — violão de nylon e harmônicos naturais]' },
      { time: 60, text: '[Entrada de groove sincopado e contrabaixo]' },
      { time: 130, text: '[Variação técnica em andamento duplo]' },
    ],
  },
];

/** Faixas curtidas no estado inicial. */
export const INITIAL_LIKED: readonly string[] = ['tr-1', 'tr-2', 'tr-3', 'tr-6', 'tr-7', 'tr-8'];

export function getTrackIndex(id: string): number {
  return Math.max(
    0,
    TRACKS.findIndex((t) => t.id === id),
  );
}

export function getTrack(id: string): Track {
  return TRACKS[getTrackIndex(id)];
}

export const DAILY_MIXES: DailyMix[] = [
  { id: 'dm-1', number: '01', title: 'Daily Mix 01', artists: 'The Beatles, Queen, Van Halen e mais', coverKey: 'mix01', trackId: 'tr-3' },
  { id: 'dm-2', number: '02', title: 'Daily Mix 02', artists: 'Soundgarden, Nirvana, Pearl Jam e mais', coverKey: 'mix02', trackId: 'tr-6' },
  { id: 'dm-3', number: '03', title: 'Daily Mix 03', artists: 'Black Sabbath, Metallica, Pantera e mais', coverKey: 'mix03', trackId: 'tr-2' },
  { id: 'dm-4', number: '04', title: 'Daily Mix 04', artists: 'Limp Bizkit, System Of A Down, Slipknot e mais', coverKey: 'mix04', trackId: 'tr-8' },
  { id: 'dm-5', number: '05', title: 'Daily Mix 05', artists: 'Iron Maiden, Judas Priest, Dio e mais', coverKey: 'mix05', trackId: 'tr-4' },
];

export const FAVORITE_ALBUMS: AlbumItem[] = [
  { id: 'al-1', title: 'Diver Down (Remastered)', artist: 'Van Halen', year: '1982', coverKey: 'diverDown', trackId: 'tr-4' },
  { id: 'al-2', title: 'Rubber Soul (Remastered 2009)', artist: 'The Beatles', year: '1965', coverKey: 'rubberSoul', trackId: 'tr-3' },
  { id: 'al-3', title: 'Agent Provocateur', artist: 'Foreigner', year: '1984', coverKey: 'agentProvocateur', trackId: 'tr-5' },
  { id: 'al-4', title: 'Reckless (30th Anniversary)', artist: 'Bryan Adams', year: '1984', coverKey: 'reckless', trackId: 'tr-6' },
  { id: 'al-5', title: 'With The Beatles (Remastered 2009)', artist: 'The Beatles', year: '1963', coverKey: 'withTheBeatles', trackId: 'tr-7' },
];

export const RECENT_ITEMS: RecentItem[] = [
  { id: 'rec-1', title: 'Em Tudo Que É Belo', subtitle: 'Jorge Vercillo', coverKey: 'infinito', trackId: 'tr-1' },
  { id: 'rec-2', title: 'Remember That You Will Die', subtitle: 'Polyphia', coverKey: 'polyphia', trackId: 'tr-8' },
  { id: 'rec-3', title: 'Paranoid (Remastered)', subtitle: 'Black Sabbath', coverKey: 'mix03', trackId: 'tr-2' },
  { id: 'rec-4', title: 'Rubber Soul', subtitle: 'The Beatles', coverKey: 'rubberSoul', trackId: 'tr-3' },
];

export const LIBRARY_ITEMS: LibraryItem[] = [
  { id: 'lib-liked', title: 'Músicas Curtidas', subtitle: 'Playlist • 355 músicas', type: 'Playlists', pinned: true, isLikedCollection: true, coverKey: 'infinito', trackId: 'tr-1' },
  { id: 'lib-1', title: 'Levi e Lice', subtitle: 'Playlist • Paulo Levi', type: 'Playlists', coverKey: 'infinito', trackId: 'tr-1' },
  { id: 'lib-2', title: 'Sessões Instrumentais', subtitle: 'Playlist • Paulo Levi', type: 'Playlists', coverKey: 'polyphia', trackId: 'tr-8' },
  { id: 'lib-3', title: 'Minha Playlist para o Futuro', subtitle: 'Playlist • Paulo Levi', type: 'Playlists', coverKey: 'mix01', trackId: 'tr-3' },
  { id: 'lib-4', title: 'Clássicos de Estúdio 70/80', subtitle: 'Álbum • Seleção', type: 'Álbuns', coverKey: 'agentProvocateur', trackId: 'tr-5' },
  { id: 'lib-5', title: 'Polyphia', subtitle: 'Artista', type: 'Artistas', isArtist: true, coverKey: 'polyphia', trackId: 'tr-8' },
  { id: 'lib-6', title: 'Van Halen', subtitle: 'Artista', type: 'Artistas', isArtist: true, coverKey: 'diverDown', trackId: 'tr-4' },
  { id: 'lib-7', title: 'The Beatles', subtitle: 'Artista', type: 'Artistas', isArtist: true, coverKey: 'withTheBeatles', trackId: 'tr-7' },
  { id: 'lib-8', title: 'Bryan Adams', subtitle: 'Artista', type: 'Artistas', isArtist: true, coverKey: 'reckless', trackId: 'tr-6' },
];
