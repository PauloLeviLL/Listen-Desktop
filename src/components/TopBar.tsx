import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Heart,
  History,
  Home,
  Library,
  LogOut,
  Search,
  Settings,
  X,
} from 'lucide-react';
import type { AuthUser } from '../services/listenApi.ts';
import { ListenLogo } from './ListenLogo.tsx';
import { FlowButton } from './ui/flow-button.tsx';
import { IconButton } from './ui/icon-button.tsx';
import { UserProfileSidebar, type NavItem } from './ui/menu.tsx';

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
  onOpenAccount: () => void;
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
  onOpenAccount,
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
      label: 'Conta e configurações',
      icon: <Settings className="size-4" />,
      isSeparator: true,
      onClick: () => {
        setAccountMenuOpen(false);
        onOpenAccount();
      },
    },
    {
      label: 'Buscar músicas',
      icon: <Search className="size-4" />,
      onClick: () => {
        setAccountMenuOpen(false);
        searchInputRef.current?.focus();
      },
    },
  ];

  return (
    <header className="flex h-15.5 shrink-0 items-center justify-between gap-3.5 bg-transparent px-3.5 sm:px-5 select-none">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onHomeClick}
          className="flex items-center gap-2 rounded-xl px-1.5 py-1 transition-all hover:opacity-95 focus-visible:outline-2 focus-visible:outline-white/40"
        >
          <ListenLogo className="h-10.5 w-auto" showWordmark />
        </button>

        <div className="hidden items-center gap-1 sm:flex ml-1">
          <IconButton
            label="Voltar no histórico do navegador"
            size="md"
            onClick={() => window.history.back()}
          >
            <ChevronLeft className="size-4.5" />
          </IconButton>
          <IconButton
            label="Avançar no histórico do navegador"
            size="md"
            onClick={() => window.history.forward()}
          >
            <ChevronRight className="size-4.5" />
          </IconButton>
        </div>
      </div>

      <div className="flex max-w-2xl min-w-0 flex-1 items-center justify-center gap-2.5">
        <IconButton
          label="Início"
          variant="surface"
          size="lg"
          onClick={onHomeClick}
        >
          <Home className="size-4.5" />
        </IconButton>

        <div className="flex h-11 min-w-0 flex-1 items-center gap-3 rounded-full border border-white/10 bg-surface px-4 transition-colors focus-within:border-white/30">
          <Search className="size-4.5 shrink-0 text-zinc-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="O que você quer ouvir?"
            className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder-zinc-500 outline-none"
          />
          {searchQuery ? (
            <IconButton
              label="Limpar busca"
              size="sm"
              onClick={onClearSearch}
              className="size-7"
            >
              <X className="size-4" />
            </IconButton>
          ) : (
            <kbd className="hidden rounded border border-white/10 bg-black/40 px-2 py-0.5 text-2xs font-medium text-zinc-400 md:inline">
              Ctrl K
            </kbd>
          )}
          <IconButton
            label="Explorar"
            size="sm"
            onClick={() => searchInputRef.current?.focus()}
            className="size-7"
          >
            <Compass className="size-4" />
          </IconButton>
        </div>
      </div>

      <div ref={menuRef} className="relative flex shrink-0 items-center gap-2">
        {currentUser ? (
          <>
            <button
              type="button"
              onClick={() => setAccountMenuOpen((prev) => !prev)}
              className="flex h-10 items-center gap-2.5 rounded-full border border-white/10 bg-surface pr-3.5 pl-1.5 text-xs font-medium text-white transition-colors hover:border-white/20 hover:bg-[#1e1e24]"
            >
              <span className="flex size-7 items-center justify-center rounded-full bg-white text-2xs font-bold text-black">
                {initials}
              </span>
              <span className="hidden max-w-32 truncate md:inline">
                {displayName}
              </span>
            </button>

            {accountMenuOpen && (
              <div className="absolute top-12 right-0 z-50">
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
          <FlowButton
            type="button"
            variant="primary"
            size="md"
            onClick={onOpenAuth}
          >
            Entrar
          </FlowButton>
        )}
      </div>
    </header>
  );
}