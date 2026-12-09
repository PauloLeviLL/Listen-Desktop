import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  Bell,
  Compass,
  Home,
  LogIn,
  LogOut,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser } from '../services/listenApi.ts';

export interface TopBarProps {
  searchQuery: string;
  searchInputRef: RefObject<HTMLInputElement | null>;
  currentUser: AuthUser | null;
  onSearchChange: (value: string) => void;
  onClearSearch: () => void;
  onHomeClick: () => void;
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
  onOpenAuth,
  onLogout,
}: TopBarProps) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [infoPopover, setInfoPopover] = useState<'notifications' | 'friends' | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
        setInfoPopover(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const initials = currentUser
    ? (currentUser.displayName || currentUser.email || 'U')
        .trim()
        .slice(0, 2)
        .toUpperCase()
    : null;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 bg-transparent px-4">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onHomeClick}
          className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-opacity hover:opacity-90"
        >
          <span className="flex size-7 items-center justify-center rounded-md bg-white text-xs font-black text-black">
            L
          </span>
          <span className="hidden text-sm font-bold tracking-tight text-white sm:inline">
            Listen
          </span>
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

      <div className="flex min-w-0 flex-1 items-center justify-center gap-2.5 max-w-xl">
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
        <button
          type="button"
          title="Notificações"
          onClick={() =>
            setInfoPopover((prev) => (prev === 'notifications' ? null : 'notifications'))
          }
          className="flex size-9 items-center justify-center rounded-full text-pale-slate transition-colors hover:bg-surface hover:text-white"
        >
          <Bell className="size-4" />
        </button>

        <button
          type="button"
          title="Atividade de amigos"
          onClick={() => setInfoPopover((prev) => (prev === 'friends' ? null : 'friends'))}
          className="flex size-9 items-center justify-center rounded-full text-pale-slate transition-colors hover:bg-surface hover:text-white"
        >
          <Users className="size-4" />
        </button>

        {infoPopover && (
          <div className="absolute right-0 top-11 z-40 w-64 rounded-xl border border-line bg-surface p-3 text-xs shadow-xl">
            <p className="font-semibold text-white">
              {infoPopover === 'notifications' ? 'Notificações' : 'Atividade de amigos'}
            </p>
            <p className="mt-1 text-pale-slate">
              {infoPopover === 'notifications'
                ? 'Nenhuma novidade nova no momento.'
                : 'Nenhuma atividade recente dos seus amigos.'}
            </p>
          </div>
        )}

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
                {currentUser.displayName || currentUser.email}
              </span>
            </button>

            {accountMenuOpen && (
              <div className="absolute right-0 top-11 z-40 w-56 rounded-xl border border-line bg-surface p-2 shadow-xl">
                <div className="border-b border-line px-2.5 py-2">
                  <p className="truncate text-xs font-semibold text-white">
                    {currentUser.displayName || 'Conta Listen'}
                  </p>
                  <p className="truncate text-[11px] text-pale-slate">{currentUser.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    onLogout();
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-pale-slate transition-colors hover:bg-gunmetal hover:text-white"
                >
                  <LogOut className="size-3.5" />
                  Sair da conta
                </button>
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