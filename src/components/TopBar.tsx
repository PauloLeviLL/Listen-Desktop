import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  Compass,
  Heart,
  History,
  Home,
  Library,
  LogIn,
  LogOut,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import type { AuthUser } from '../services/listenApi.ts';
import { UserProfileSidebar, type NavItem } from './ui/menu.tsx';
import { ListenLogo } from './ListenLogo.tsx';

export interface TopBarProps {
  searchQuery: string;
  searchInputRef: RefObject<HTMLInputElement | null>;
  currentUser: AuthUser | null;
  onSearchChange: (value: string) => void;
  onClearSearch: () => void;
  onHomeClick: () => void;
  onOpenLikes: () => void;
  onOpenHistory: () => void;
  onToggleLibrary: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function TopBar({
  searchQuery,
  searchInputRef,
  currentUser,
  onSearchChange,
  onClearSearch,
  onHomeClick,
  onOpenLikes,
  onOpenHistory,
  onToggleLibrary,
  onOpenAuth,
  onLogout,
}: TopBarProps) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountMenuOpen) return;

    const onDocClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [accountMenuOpen]);

  const displayName = currentUser?.displayName || currentUser?.email || 'Conta Listen';
  const initials = displayName.trim().slice(0, 2).toUpperCase();

  const navItems: NavItem[] = [
    {
      label: 'Curtidas',
      icon: <Heart className="size-4" />,
      onClick: () => {
        setAccountMenuOpen(false);
        onOpenLikes();
      },
    },
    {
      label: 'Histórico',
      icon: <History className="size-4" />,
      onClick: () => {
        setAccountMenuOpen(false);
        onOpenHistory();
      },
    },
    {
      label: 'Biblioteca',
      icon: <Library className="size-4" />,
      onClick: () => {
        setAccountMenuOpen(false);
        onToggleLibrary();
      },
    },
    {
      label: 'Buscar músicas',
      icon: <Search className="size-4" />,
      isSeparator: true,
      onClick: () => {
        setAccountMenuOpen(false);
        searchInputRef.current?.focus();
      },
    },
  ];

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 bg-transparent px-4">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onHomeClick}
          className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-opacity hover:opacity-90"
        >
          <ListenLogo className="size-7" showWordmark />
        </button>

        <div className="hidden items-center gap-1 sm:flex">
          <button
            type="button"
            title="Voltar"
            onClick={() => window.history.back()}
            className="flex size-8 items-center justify-center rounded-full text-pale-slate transition-colors hover:bg-surface hover:text-white"
          >
            ‹
          </button>
          <button
            type="button"
            title="Avançar"
            onClick={() => window.history.forward()}
            className="flex size-8 items-center justify-center rounded-full text-pale-slate transition-colors hover:bg-surface hover:text-white"
          >
            ›
          </button>
        </div>
      </div>

      <div className="flex max-w-xl min-w-0 flex-1 items-center justify-center gap-2.5">
        <button
          type="button"
          title="Início"
          onClick={onHomeClick}
          className="liquid-glass-pill flex size-10 shrink-0 items-center justify-center rounded-full text-white"
        >
          <Home className="size-4" />
        </button>

        <div className="liquid-glass-pill flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full px-3.5 focus-within:border-white/45">
          <Search className="size-4 shrink-0 text-white/85" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="O que você quer ouvir?"
            className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder-white/60 outline-none"
          />
          {searchQuery ? (
            <button
              type="button"
              title="Limpar busca"
              onClick={onClearSearch}
              className="rounded-full p-0.5 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          ) : (
            <kbd className="hidden rounded border border-white/15 bg-black/35 px-1.5 py-0.5 text-[10px] font-medium text-white/75 md:inline">
              Ctrl K
            </kbd>
          )}
          <button
            type="button"
            title="Explorar"
            onClick={() => searchInputRef.current?.focus()}
            className="flex size-6 shrink-0 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Compass className="size-3.5" />
          </button>
        </div>
      </div>

      <div ref={menuRef} className="relative flex shrink-0 items-center gap-1.5">
        {currentUser ? (
          <>
            <button
              type="button"
              onClick={() => setAccountMenuOpen((prev) => !prev)}
              className="flex h-9 items-center gap-2 rounded-full border border-line bg-surface pl-1.5 pr-3 text-xs font-medium text-white transition-colors hover:bg-gunmetal"
            >
              <span className="flex size-6 items-center justify-center rounded-full bg-white text-[10px] font-bold text-black">
                {initials}
              </span>
              <span className="hidden max-w-28 truncate md:inline">
                {displayName}
              </span>
            </button>

            {accountMenuOpen && (
              <div className="absolute right-0 top-11 z-50">
                <UserProfileSidebar
                  user={{
                    name: displayName,
                    email: currentUser.email,
                    initials,
                  }}
                  navItems={navItems}
                  logoutItem={{
                    label: 'Sair da conta',
                    icon: <LogOut className="size-4" />,
                    onClick: () => {
                      setAccountMenuOpen(false);
                      onLogout();
                    },
                  }}
                />
              </div>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-semibold text-black transition-colors hover:bg-zinc-200"
          >
            <LogIn className="size-3.5" />
            Entrar
            <UserPlus className="hidden size-3.5 sm:inline" />
          </button>
        )}
      </div>
    </header>
  );
}