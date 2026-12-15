import React, { useState, useEffect, useRef } from 'react';
import {
  Settings,
  MoreHorizontal,
  Play,
  Pause,
  Music,
  Camera,
  Check,
  X,
  Pencil,
  Copy,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Volume2,
  VolumeX,
  Home,
  Search,
  Library,
  Plus,
  Bell,
  Users,
  ChevronLeft,
  ChevronRight,
  Heart,
} from 'lucide-react';

// Mock realista baseado nas referências enviadas para o Listen
const INITIAL_PROFILE = {
  id: '31whwgdsmfiv3vny66oorc3sf3mq',
  name: 'Paulo levi',
  avatarUrl:
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
  publicPlaylistsCount: 5,
  followersCount: 2,
  followingCount: 8,
  topTracks: [
    {
      id: 't1',
      title: 'Best Part (feat. H.E.R.)',
      artist: 'Daniel Caesar, H.E.R.',
      album: 'Freudian',
      duration: '3:29',
      durationSec: 209,
      coverGradient: 'from-zinc-700 via-slate-800 to-zinc-900',
      accentText: 'FREUDIAN',
    },
    {
      id: 't2',
      title: 'Totalmente Seu',
      artist: 'Marisa Monte',
      album: 'Portas',
      duration: '2:12',
      durationSec: 132,
      coverGradient: 'from-amber-700/70 via-emerald-900/70 to-zinc-900',
      accentText: 'PORTAS',
    },
    {
      id: 't3',
      title: 'Infinito amor',
      artist: 'Jorge Vercillo',
      album: 'Em Tudo Que é Belo',
      duration: '4:35',
      durationSec: 275,
      coverGradient: 'from-rose-800/70 via-indigo-900/70 to-zinc-900',
      accentText: 'BELO',
    },
    {
      id: 't4',
      title: "Can't Take My Eyes off You",
      artist: 'Frankie Valli',
      album: 'Solo',
      duration: '3:23',
      durationSec: 203,
      coverGradient: 'from-stone-600 via-neutral-800 to-zinc-950',
      accentText: 'SOLO',
    },
    {
      id: 't5',
      title: 'Creep',
      artist: 'Radiohead',
      album: 'Pablo Honey',
      duration: '3:58',
      durationSec: 238,
      coverGradient: 'from-orange-700/60 via-zinc-800 to-black',
      accentText: 'HONEY',
    },
    {
      id: 't6',
      title: 'Ainda Bem',
      artist: 'Marisa Monte',
      album: 'O Que Você Quer Saber de Verdade',
      duration: '3:34',
      durationSec: 214,
      coverGradient: 'from-sky-800/60 via-zinc-800 to-black',
      accentText: 'MM',
    },
  ],
  publicPlaylists: [
    {
      id: 'p1',
      title: 'Minha playlist nº 7',
      subtitle: 'De Paulo levi',
      type: 'empty',
    },
    {
      id: 'p2',
      title: 'Levi e Lice 🤍',
      subtitle: '1 seguidor',
      type: 'collage-soft',
    },
    {
      id: 'p3',
      title: '💉',
      subtitle: '1 seguidor',
      type: 'collage-rock',
    },
    {
      id: 'p4',
      title: 'Minha Playlist para o Futuro de 2024',
      subtitle: 'De Paulo levi',
      type: 'future',
    },
    {
      id: 'p5',
      title: 'Rosque',
      subtitle: '4 seguidores',
      type: 'rosque',
    },
  ],
  followers: [
    {
      id: 'u1',
      name: 'Liliceeee',
      avatarUrl:
        'https://images.unsplash.com/photo-1519501025264-65ba15a82390?auto=format&fit=crop&w=400&q=80',
    },
    {
      id: 'u2',
      name: 'Samuca',
      avatarUrl:
        'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80',
    },
  ],
};

// Componente visual de capa para reproduzir fielmente os cards da referência
const PlaylistArtwork = ({ type, title }) => {
  if (type === 'empty') {
    return (
      <div className="w-full h-full bg-[#1C1C21] flex items-center justify-center">
        <Music className="w-12 h-12 text-zinc-500 stroke-[1.5]" />
      </div>
    );
  }

  if (type === 'collage-soft') {
    return (
      <div className="w-full h-full grid grid-cols-2 grid-rows-2 gap-0.5 bg-black">
        <div className="bg-gradient-to-br from-blue-600 to-indigo-950 flex items-end p-1.5">
          <span className="text-[8px] font-bold tracking-tighter text-blue-200/80 uppercase">
            AO VIVO
          </span>
        </div>
        <div className="bg-gradient-to-br from-zinc-200 to-zinc-400 flex items-center justify-center p-1.5">
          <span className="text-[9px] font-black tracking-widest text-zinc-900">
            REVOLVER
          </span>
        </div>
        <div className="bg-gradient-to-tr from-emerald-800 via-amber-700 to-rose-700 flex items-end p-1.5">
          <span className="text-[8px] font-semibold text-white/80">MPB</span>
        </div>
        <div className="bg-gradient-to-tl from-slate-700 to-zinc-300 flex items-center justify-center p-1.5">
          <span className="text-[8px] font-bold text-zinc-800">ABBEY</span>
        </div>
      </div>
    );
  }

  if (type === 'collage-rock') {
    return (
      <div className="w-full h-full grid grid-cols-2 grid-rows-2 gap-0.5 bg-black">
        <div className="bg-gradient-to-br from-red-900 to-zinc-950 flex items-center justify-center p-1">
          <span className="text-[8px] font-black text-red-400 tracking-wider">
            SLIPKNOT
          </span>
        </div>
        <div className="bg-gradient-to-bl from-amber-300 to-orange-600 flex items-center justify-center p-1">
          <span className="text-[8px] font-black text-zinc-950">
            RADIOHEAD
          </span>
        </div>
        <div className="bg-gradient-to-tr from-red-700 to-amber-900 flex items-center justify-center p-1">
          <span className="text-[8px] font-black text-amber-200">PANTERA</span>
        </div>
        <div className="bg-gradient-to-tl from-amber-800 to-stone-900 flex items-center justify-center p-1">
          <span className="text-[8px] font-bold text-stone-300">ALT</span>
        </div>
      </div>
    );
  }

  if (type === 'future') {
    return (
      <div className="w-full h-full bg-gradient-to-b from-amber-100 via-rose-100 to-sky-200 flex flex-col items-center justify-between p-2.5 text-zinc-900">
        <span className="text-[8px] font-black tracking-wider text-indigo-900 text-center leading-tight">
          PLAYLIST PARA O FUTURO
        </span>
        <div className="w-9 h-12 rounded-md border-2 border-zinc-700 bg-zinc-300 shadow-inner flex flex-col justify-between p-1">
          <div className="w-full h-4 bg-sky-900 rounded-xs" />
          <div className="grid grid-cols-3 gap-0.5">
            <span className="h-1 bg-zinc-600 rounded-full" />
            <span className="h-1 bg-zinc-600 rounded-full" />
            <span className="h-1 bg-zinc-600 rounded-full" />
          </div>
        </div>
        <span className="text-[9px] font-black text-indigo-950">2024</span>
      </div>
    );
  }

  return (
    <div className="w-full h-full bg-gradient-to-b from-red-950 via-zinc-900 to-black flex flex-col items-center justify-center p-3 text-center border border-red-900/30">
      <span className="text-xs font-extrabold text-zinc-100 drop-shadow leading-snug">
        quem aí é do rock?!
      </span>
    </div>
  );
};

export default function App() {
  const [profile, setProfile] = useState(INITIAL_PROFILE);
  const [showAllTracks, setShowAllTracks] = useState(false);
  const [isStickyHeaderVisible, setIsStickyHeaderVisible] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  // Estados do player inferior (Liquid Glass)
  const [currentTrack, setCurrentTrack] = useState(INITIAL_PROFILE.topTracks[0]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progressSec, setProgressSec] = useState(74);
  const [volume, setVolume] = useState(80);
  const [isMuted, setIsMuted] = useState(false);
  const [isLiked, setIsLiked] = useState(true);

  // Estados do modal de edição
  const [editName, setEditName] = useState(profile.name);
  const [editAvatarUrl, setEditAvatarUrl] = useState(profile.avatarUrl);

  const scrollContainerRef = useRef(null);
  const headerRef = useRef(null);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2400);
  };

  // Detecta rolagem para exibir o header sticky com nome do usuário (como no print 2)
  const handleScroll = () => {
    if (!scrollContainerRef.current) return;
    const scrollTop = scrollContainerRef.current.scrollTop;
    setIsStickyHeaderVisible(scrollTop > 190);
  };

  // Simula avanço do tempo quando estiver tocando
  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      setProgressSec((prev) =>
        prev + 1 >= currentTrack.durationSec ? 0 : prev + 1
      );
    }, 1000);
    return () => clearInterval(interval);
  }, [isPlaying, currentTrack]);

  const formatTime = (sec) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
  };

  const handlePlayTrack = (track) => {
    if (currentTrack.id === track.id) {
      setIsPlaying((prev) => !prev);
    } else {
      setCurrentTrack(track);
      setProgressSec(0);
      setIsPlaying(true);
    }
  };

  const handleSaveProfile = (e) => {
    e.preventDefault();
    if (!editName.trim()) return;
    setProfile((prev) => ({
      ...prev,
      name: editName.trim(),
      avatarUrl: editAvatarUrl.trim(),
    }));
    setIsEditModalOpen(false);
    showToast('Perfil atualizado no Listen');
  };

  const handleCopyProfileLink = () => {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = `https://listen.app/user/${profile.id}`;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    } catch (_) {
      // Fallback silencioso
    }
    setCopiedLink(true);
    showToast('Link do perfil copiado');
    setTimeout(() => {
      setCopiedLink(false);
      setIsMenuOpen(false);
    }, 1200);
  };

  const visibleTracks = showAllTracks
    ? profile.topTracks
    : profile.topTracks.slice(0, 4);

  const getInitials = (name) =>
    name
      .split(' ')
      .map((p) => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();

  return (
    <div className="h-screen w-full bg-[#000000] text-white flex flex-col overflow-hidden font-sans select-none">
      {/* Top Bar do Listen Desktop */}
      <header className="h-14 px-4 flex items-center justify-between bg-[#000000] border-b border-[#18181C] shrink-0">
        <div className="flex items-center gap-2">
          {/* Logo Minimalista Listen */}
          <div className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center font-black text-sm tracking-tighter mr-2">
            L
          </div>
          <button
            onClick={() => {
              if (scrollContainerRef.current)
                scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="p-2 rounded-full bg-[#121215] border border-[#222226] text-zinc-400 hover:text-white transition-colors"
            title="Voltar ao topo"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            className="p-2 rounded-full bg-[#121215] border border-[#222226] text-zinc-600 cursor-not-allowed"
            disabled
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Barra de Pesquisa Central */}
        <div className="flex items-center gap-2 w-full max-w-md mx-4">
          <button
            onClick={() => showToast('Início')}
            className="p-2.5 rounded-full bg-[#121215] border border-[#222226] text-zinc-300 hover:text-white hover:bg-[#18181D] transition-colors"
            title="Início"
          >
            <Home className="w-4 h-4" />
          </button>
          <div className="flex-1 flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-[#121215] border border-[#222226] focus-within:border-zinc-500 transition-colors">
            <Search className="w-4 h-4 text-zinc-400 shrink-0" />
            <input
              type="text"
              placeholder="O que você quer ouvir?"
              className="bg-transparent text-xs text-white placeholder-zinc-500 w-full focus:outline-none"
            />
          </div>
        </div>

        {/* Controles do Usuário no Topo */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => showToast('Nenhuma nova notificação')}
            className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-[#121215] transition-colors hidden sm:flex"
            title="Novidades"
          >
            <Bell className="w-4 h-4" />
          </button>
          <button
            onClick={() => showToast('Atividade dos amigos')}
            className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-[#121215] transition-colors hidden sm:flex"
            title="Atividade de amigos"
          >
            <Users className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              setEditName(profile.name);
              setEditAvatarUrl(profile.avatarUrl);
              setIsEditModalOpen(true);
            }}
            className="w-8 h-8 rounded-full overflow-hidden border border-[#2A2A32] hover:border-white transition-colors"
            title={profile.name}
          >
            {profile.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={profile.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="w-full h-full bg-[#18181D] flex items-center justify-center text-xs font-bold">
                {getInitials(profile.name)}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Workspace Principal: Sidebar + View Central */}
      <div className="flex-1 flex gap-2 p-2 min-h-0 overflow-hidden">
        {/* Sidebar Esquerda (Sua Biblioteca) */}
        <aside className="hidden lg:flex w-72 flex-col rounded-xl bg-[#0B0B0D] border border-[#222226] overflow-hidden shrink-0">
          <div className="p-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-zinc-300 font-semibold text-sm">
              <Library className="w-5 h-5 text-zinc-400" />
              <span>Sua Biblioteca</span>
            </div>
            <button
              onClick={() => showToast('Nova playlist criada')}
              className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#141418] hover:bg-[#1D1D23] border border-[#24242A] text-xs font-medium text-zinc-200 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Criar</span>
            </button>
          </div>

          <div className="px-4 pb-3 flex gap-1.5">
            <span className="px-2.5 py-1 rounded-full bg-white text-black text-xs font-semibold">
              Playlists
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#141418] border border-[#222226] text-zinc-300 text-xs">
              Artistas
            </span>
          </div>

          <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-1">
            {/* Músicas Curtidas */}
            <div
              onClick={() => showToast('Abrindo Músicas Curtidas')}
              className="flex items-center gap-3 p-2 rounded-lg hover:bg-[#141418] cursor-pointer transition-colors"
            >
              <div className="w-11 h-11 rounded-md bg-gradient-to-br from-indigo-600 to-zinc-900 flex items-center justify-center shrink-0">
                <Heart className="w-5 h-5 text-white fill-white" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-white truncate">
                  Músicas Curtidas
                </p>
                <p className="text-xs text-zinc-400 truncate">
                  Playlist • 355 músicas
                </p>
              </div>
            </div>

            {/* Playlists do Usuário na Sidebar */}
            {profile.publicPlaylists.map((pl) => (
              <div
                key={pl.id}
                onClick={() => showToast(`Abrindo "${pl.title}"`)}
                className="flex items-center gap-3 p-2 rounded-lg hover:bg-[#141418] cursor-pointer transition-colors"
              >
                <div className="w-11 h-11 rounded-md overflow-hidden border border-[#222226] shrink-0">
                  <PlaylistArtwork type={pl.type} title={pl.title} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">
                    {pl.title}
                  </p>
                  <p className="text-xs text-zinc-400 truncate">
                    Playlist • {profile.name}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Área Principal da Tela de Perfil */}
        <main
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="relative flex-1 rounded-xl bg-[#0B0B0D] border border-[#222226] overflow-y-auto scroll-smooth"
        >
          {/* Barra Sticky ao Rolar (Restrained Liquid Glass) */}
          <div
            className={`sticky top-0 z-30 flex items-center justify-between px-6 py-3.5 border-b border-[#222226] bg-[#0B0B0D]/80 backdrop-blur-xl transition-all duration-200 ${
              isStickyHeaderVisible
                ? 'opacity-100 translate-y-0'
                : 'opacity-0 -translate-y-2 pointer-events-none h-0 py-0 overflow-hidden border-none'
            }`}
          >
            <h2 className="text-lg font-bold tracking-tight text-white truncate">
              {profile.name}
            </h2>
            <span className="text-xs text-zinc-400">
              {profile.publicPlaylistsCount} playlists públicas
            </span>
          </div>

          {/* Header do Perfil */}
          <div
            ref={headerRef}
            className="px-6 pt-8 pb-6 bg-[#121215] border-b border-[#222226]"
          >
            <div className="flex flex-col sm:flex-row items-center sm:items-end gap-6">
              {/* Avatar Circular */}
              <div
                onClick={() => {
                  setEditName(profile.name);
                  setEditAvatarUrl(profile.avatarUrl);
                  setIsEditModalOpen(true);
                }}
                className="relative group w-40 h-40 md:w-48 md:h-48 rounded-full overflow-hidden bg-[#18181D] border border-[#2A2A32] shadow-2xl shrink-0 flex items-center justify-center cursor-pointer"
              >
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-4xl font-bold text-zinc-400">
                    {getInitials(profile.name)}
                  </span>
                )}

                <div className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1.5 text-xs font-medium text-white">
                  <Camera className="w-6 h-6 text-zinc-200" />
                  <span>Escolher foto</span>
                </div>
              </div>

              {/* Dados do Usuário */}
              <div className="flex flex-col items-center sm:items-start text-center sm:text-left min-w-0 flex-1">
                <span className="text-xs font-medium uppercase tracking-wider text-zinc-400 mb-1.5">
                  Perfil
                </span>

                <h1
                  onClick={() => {
                    setEditName(profile.name);
                    setEditAvatarUrl(profile.avatarUrl);
                    setIsEditModalOpen(true);
                  }}
                  className="text-4xl sm:text-6xl lg:text-7xl font-black tracking-tight text-white leading-none mb-4 truncate max-w-full cursor-pointer hover:text-zinc-200 transition-colors"
                >
                  {profile.name}
                </h1>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 text-sm text-zinc-300 font-medium">
                  <span>{profile.publicPlaylistsCount} playlists públicas</span>
                  <span className="text-zinc-500">•</span>
                  <span className="hover:underline cursor-pointer">
                    {profile.followersCount} seguidores
                  </span>
                  <span className="text-zinc-500">•</span>
                  <span className="hover:underline cursor-pointer">
                    {profile.followingCount} seguindo
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Conteúdo Inferior */}
          <div className="px-6 py-6 space-y-10 pb-28">
            {/* Barra de Ações */}
            <div className="relative flex items-center gap-3">
              <button
                onClick={() => {
                  setEditName(profile.name);
                  setEditAvatarUrl(profile.avatarUrl);
                  setIsEditModalOpen(true);
                }}
                title="Editar perfil"
                className="p-2.5 rounded-full text-zinc-400 hover:text-white hover:bg-[#16161B] border border-transparent hover:border-[#222226] transition-colors"
              >
                <Settings className="w-5 h-5" />
              </button>

              <div className="relative">
                <button
                  onClick={() => setIsMenuOpen((prev) => !prev)}
                  title="Mais opções"
                  className="p-2.5 rounded-full text-zinc-400 hover:text-white hover:bg-[#16161B] border border-transparent hover:border-[#222226] transition-colors"
                >
                  <MoreHorizontal className="w-5 h-5" />
                </button>

                {isMenuOpen && (
                  <div className="absolute left-0 mt-2 w-52 rounded-xl bg-[#141418] border border-[#26262E] shadow-2xl py-1.5 z-20">
                    <button
                      onClick={() => {
                        setIsMenuOpen(false);
                        setEditName(profile.name);
                        setEditAvatarUrl(profile.avatarUrl);
                        setIsEditModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-200 hover:bg-[#222228] transition-colors"
                    >
                      <Pencil className="w-4 h-4 text-zinc-400" />
                      Editar perfil
                    </button>
                    <button
                      onClick={handleCopyProfileLink}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-200 hover:bg-[#222228] transition-colors"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-400" />
                          <span className="text-emerald-400">Link copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4 text-zinc-400" />
                          Copiar link do perfil
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Músicas mais tocadas este mês */}
            <section>
              <div className="flex items-end justify-between mb-4">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-white">
                    Músicas mais tocadas este mês
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Visíveis apenas para você
                  </p>
                </div>

                <button
                  onClick={() => setShowAllTracks((prev) => !prev)}
                  className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors"
                >
                  {showAllTracks ? 'Mostrar menos' : 'Mostrar tudo'}
                </button>
              </div>

              <div className="flex flex-col">
                {visibleTracks.map((track, idx) => {
                  const isActive = currentTrack.id === track.id;

                  return (
                    <div
                      key={track.id}
                      onClick={() => handlePlayTrack(track)}
                      className={`group grid grid-cols-[28px_1fr_auto] md:grid-cols-[28px_minmax(220px,1.4fr)_minmax(160px,1fr)_64px] items-center gap-4 px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                        isActive ? 'bg-[#16161B]' : 'hover:bg-[#141418]'
                      }`}
                    >
                      <div className="flex items-center justify-center text-sm font-mono">
                        <span
                          className={`group-hover:hidden ${
                            isActive
                              ? 'text-white font-bold'
                              : 'text-zinc-400'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        {isActive && isPlaying ? (
                          <Pause className="w-3.5 h-3.5 text-white fill-white hidden group-hover:block" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-white fill-white hidden group-hover:block" />
                        )}
                      </div>

                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded bg-gradient-to-br ${track.coverGradient} border border-[#2A2A32] shrink-0 flex items-center justify-center`}
                        >
                          <span className="text-[7px] font-black tracking-tighter text-white/80">
                            {track.accentText}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium truncate ${
                              isActive ? 'text-white underline decoration-zinc-500 underline-offset-4' : 'text-white'
                            }`}
                          >
                            {track.title}
                          </p>
                          <p className="text-xs text-zinc-400 truncate group-hover:text-zinc-300">
                            {track.artist}
                          </p>
                        </div>
                      </div>

                      <span className="hidden md:block text-xs text-zinc-400 truncate group-hover:text-zinc-300">
                        {track.album}
                      </span>

                      <span className="text-xs text-zinc-400 font-mono text-right">
                        {track.duration}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Playlists públicas */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold tracking-tight text-white">
                  Playlists públicas
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                {profile.publicPlaylists.map((playlist) => (
                  <div
                    key={playlist.id}
                    onClick={() => showToast(`Abrindo "${playlist.title}"`)}
                    className="group p-3.5 rounded-xl bg-[#121215] hover:bg-[#17171C] border border-[#1E1E24] transition-all cursor-pointer"
                  >
                    <div className="relative aspect-square w-full rounded-lg overflow-hidden border border-[#26262E] mb-3 shadow-md">
                      <PlaylistArtwork
                        type={playlist.type}
                        title={playlist.title}
                      />

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsPlaying(true);
                          showToast(`Tocando playlist "${playlist.title}"`);
                        }}
                        aria-label={`Tocar ${playlist.title}`}
                        className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-white text-black flex items-center justify-center shadow-lg opacity-0 translate-y-1.5 group-hover:opacity-100 group-hover:translate-y-0 transition-all hover:scale-105"
                      >
                        <Play className="w-4 h-4 fill-black ml-0.5" />
                      </button>
                    </div>

                    <h3 className="text-sm font-semibold text-white truncate">
                      {playlist.title}
                    </h3>
                    <p className="text-xs text-zinc-400 truncate mt-1">
                      {playlist.subtitle}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Seguidores */}
            <section>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold tracking-tight text-white">
                  Seguidores
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                {profile.followers.map((follower) => (
                  <div
                    key={follower.id}
                    onClick={() => showToast(`Visualizando perfil de ${follower.name}`)}
                    className="group p-4 rounded-xl bg-[#121215] hover:bg-[#17171C] border border-[#1E1E24] transition-all cursor-pointer flex flex-col items-start"
                  >
                    <div className="aspect-square w-full rounded-full overflow-hidden bg-[#1C1C21] border border-[#282830] mb-3.5 shadow-md">
                      <img
                        src={follower.avatarUrl}
                        alt={follower.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>

                    <h3 className="text-sm font-semibold text-white truncate w-full">
                      {follower.name}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1">Perfil</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </main>
      </div>

      {/* Barra de Reprodução Inferior (Liquid Glass Flutuante Minimalista) */}
      <footer className="h-20 px-4 bg-[#0B0B0D]/85 backdrop-blur-xl border-t border-[#222226] flex items-center justify-between gap-4 shrink-0">
        {/* Faixa Atual */}
        <div className="flex items-center gap-3 w-1/3 min-w-0">
          <div
            className={`w-12 h-12 rounded-lg bg-gradient-to-br ${currentTrack.coverGradient} border border-[#2A2A32] shrink-0 flex items-center justify-center`}
          >
            <span className="text-[8px] font-black text-white/80">
              {currentTrack.accentText}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">
              {currentTrack.title}
            </p>
            <p className="text-xs text-zinc-400 truncate">
              {currentTrack.artist}
            </p>
          </div>
          <button
            onClick={() => setIsLiked((prev) => !prev)}
            className="p-1.5 text-zinc-400 hover:text-white transition-colors hidden sm:block"
          >
            <Heart
              className={`w-4 h-4 ${
                isLiked ? 'fill-white text-white' : ''
              }`}
            />
          </button>
        </div>

        {/* Controles Centrais */}
        <div className="flex flex-col items-center gap-1.5 w-1/3 max-w-md">
          <div className="flex items-center gap-4">
            <button
              onClick={() => showToast('Ordem aleatória')}
              className="text-zinc-500 hover:text-white transition-colors"
            >
              <Shuffle className="w-4 h-4" />
            </button>
            <button
              onClick={() => setProgressSec(0)}
              className="text-zinc-300 hover:text-white transition-colors"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>
            <button
              onClick={() => setIsPlaying((prev) => !prev)}
              className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition-transform"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-black" />
              ) : (
                <Play className="w-4 h-4 fill-black ml-0.5" />
              )}
            </button>
            <button
              onClick={() => {
                const currentIdx = profile.topTracks.findIndex(
                  (t) => t.id === currentTrack.id
                );
                const nextTrack =
                  profile.topTracks[(currentIdx + 1) % profile.topTracks.length];
                setCurrentTrack(nextTrack);
                setProgressSec(0);
              }}
              className="text-zinc-300 hover:text-white transition-colors"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>
            <button
              onClick={() => showToast('Repetir faixa')}
              className="text-zinc-500 hover:text-white transition-colors"
            >
              <Repeat className="w-4 h-4" />
            </button>
          </div>

          {/* Barra de Progresso */}
          <div className="w-full flex items-center gap-2 text-[11px] font-mono text-zinc-400">
            <span>{formatTime(progressSec)}</span>
            <div
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(
                  0,
                  Math.min(1, (e.clientX - rect.left) / rect.width)
                );
                setProgressSec(Math.floor(ratio * currentTrack.durationSec));
              }}
              className="flex-1 h-1 rounded-full bg-[#26262E] cursor-pointer overflow-hidden group"
            >
              <div
                style={{
                  width: `${(progressSec / currentTrack.durationSec) * 100}%`,
                }}
                className="h-full bg-white rounded-full"
              />
            </div>
            <span>{currentTrack.duration}</span>
          </div>
        </div>

        {/* Volume */}
        <div className="hidden sm:flex items-center justify-end gap-2 w-1/3">
          <button
            onClick={() => setIsMuted((prev) => !prev)}
            className="text-zinc-400 hover:text-white transition-colors"
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          <input
            type="range"
            min="0"
            max="100"
            value={isMuted ? 0 : volume}
            onChange={(e) => {
              setIsMuted(false);
              setVolume(Number(e.target.value));
            }}
            className="w-24 accent-white h-1 bg-[#26262E] rounded-lg cursor-pointer"
          />
        </div>
      </footer>

      {/* Modal: Editar Perfil */}
      {isEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#141418] border border-[#26262E] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-white">
                Detalhes do perfil
              </h3>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#222228]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-full overflow-hidden bg-[#1C1C22] border border-[#2A2A32] shrink-0 flex items-center justify-center">
                  {editAvatarUrl ? (
                    <img
                      src={editAvatarUrl}
                      alt="Prévia"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-lg font-bold text-zinc-400">
                      {getInitials(editName || profile.name)}
                    </span>
                  )}
                </div>

                <div className="flex-1 space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">
                      Nome de exibição
                    </label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0B0D] border border-[#26262E] text-sm text-white focus:outline-none focus:border-zinc-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">
                      URL da foto de perfil
                    </label>
                    <input
                      type="url"
                      value={editAvatarUrl}
                      onChange={(e) => setEditAvatarUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-2 rounded-lg bg-[#0B0B0D] border border-[#26262E] text-sm text-white focus:outline-none focus:border-zinc-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-zinc-300 hover:bg-[#222228] transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full text-xs font-bold bg-white text-black hover:bg-zinc-200 transition-colors"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toast Discreto */}
      {toastMessage && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-white text-black text-xs font-semibold shadow-xl">
          {toastMessage}
        </div>
      )}
    </div>
  );
}