import type { RefObject } from 'react';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Compass,
  Home,
  LogOut,
  Search,
  Users,
  X,
} from 'lucide-react';
import { IconButton } from './IconButton.tsx';
import type { AuthUser } from '../services/listenApi.ts';

interface TopBarProps {
  searchQuery: string;
  searchInputRef: RefObject<HTMLInputElement | null>;
  currentUser: AuthUser | null;
  onSearchChange: (value: string) => void;
  onClearSearch: () => void;
  onHomeClick: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 bg-canvas px-4">
      <div className="flex min-w-44 items-center gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-full border border-line bg-surface">
            <span className="size-2 rounded-full bg-white" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight">Listen</span>
        </div>
        <div className="ml-2 flex items-center gap-1">
          <IconButton label="Voltar" className="bg-surface hover:bg-gunmetal">
            <ChevronLeft className="size-4" />
          </IconButton>
          <IconButton label="Avançar" disabled className="bg-surface">
            <ChevronRight className="size-4" />
          </IconButton>
        </div>
      </div>

      <div className="flex max-w-xl flex-1 items-center gap-2">
        <IconButton
          label="Início"
          size="md"
          className="border border-line bg-surface text-white hover:bg-gunmetal"
          onClick={onHomeClick}
        >
          <Home className="size-5" />
        </IconButton>

        <label className="flex h-10 flex-1 items-center gap-2.5 rounded-full border border-line bg-surface px-3.5 text-[13px] transition-colors focus-within:border-white/25">
          <Search className="size-4 shrink-0 text-pale-slate" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClearSearch();
                e.currentTarget.blur();
              }
            }}
            placeholder="O que você quer ouvir?"
            aria-label="O que você quer ouvir?"
            className="min-w-0 flex-1 bg-transparent text-white outline-none placeholder:text-pale-slate/75"
          />
          {searchQuery ? (
            <button
              type="button"
              aria-label="Limpar busca"
              onClick={onClearSearch}
              className="text-pale-slate hover:text-white"
            >
              <X className="size-4" />
            </button>
          ) : (
            <span className="hidden items-center gap-2 sm:flex">
              <kbd className="rounded border border-line bg-panel px-1.5 py-0.5 text-[10px] text-pale-slate">
                Ctrl K
              </kbd>
              <Compass className="size-4 text-pale-slate" />
            </span>
          )}
        </label>
      </div>

      <div className="flex min-w-44 items-center justify-end gap-1.5">
        <IconButton label="Notificações" className="hover:bg-surface">
          <Bell className="size-4" />
        </IconButton>
        <IconButton label="Atividade de amigos" className="hover:bg-surface">
          <Users className="size-4" />
        </IconButton>

        {currentUser ? (
          <div className="ml-1 flex items-center gap-1.5">
            <div
              title={`${currentUser.name} (${currentUser.email})`}
              className="flex h-8 items-center gap-2 rounded-full border border-line bg-surface pl-1 pr-2.5 text-xs text-white"
            >
              {currentUser.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.name}
                  referrerPolicy="no-referrer"
                  className="size-6 rounded-full object-cover"
                />
              ) : (
                <span className="grid size-6 place-items-center rounded-full bg-gunmetal text-[10px] font-semibold tracking-wider text-white">
                  {getInitials(currentUser.name)}
                </span>
              )}
              <span className="hidden max-w-28 truncate font-medium md:inline">
                {currentUser.name}
              </span>
            </div>

            <IconButton
              label="Sair da conta"
              onClick={onLogout}
              className="border border-line bg-surface text-pale-slate hover:bg-gunmetal hover:text-white"
            >
              <LogOut className="size-3.5" />
            </IconButton>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="ml-1 h-8 rounded-full bg-white px-3.5 text-xs font-semibold text-black transition-colors hover:bg-zinc-200"
          >
            Entrar
          </button>
        )}
      </div>
    </header>
  );
}