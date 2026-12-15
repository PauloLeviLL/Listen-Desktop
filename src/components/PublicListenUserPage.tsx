import { ArrowLeft, Users } from 'lucide-react';
import type { PublicListenUser } from '../services/listenApi.ts';

interface PublicListenUserPageProps {
  username: string;
  profile: PublicListenUser | null;
  isLoading: boolean;
  error: string | null;
  onBack: () => void;
  onRetry: () => void;
}

export function PublicListenUserPage({
  username,
  profile,
  isLoading,
  error,
  onBack,
  onRetry,
}: PublicListenUserPageProps) {
  const displayName = profile?.displayName || username;

  return (
    <main className="relative z-10 min-w-0 flex-1 overflow-y-auto p-6 sm:p-8">
      <button
        type="button"
        onClick={onBack}
        className="mb-8 inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-zinc-300 transition-colors hover:bg-surface hover:text-white"
      >
        <ArrowLeft className="size-4" />
        Voltar à busca
      </button>

      {isLoading ? (
        <section className="flex items-center gap-4 rounded-2xl border border-white/10 bg-panel/80 p-6">
          <div className="size-16 animate-pulse rounded-full bg-surface" />
          <div className="space-y-2">
            <div className="h-4 w-40 animate-pulse rounded bg-surface" />
            <div className="h-3 w-28 animate-pulse rounded bg-surface" />
          </div>
        </section>
      ) : error || !profile ? (
        <section className="rounded-2xl border border-white/10 bg-panel/80 p-6">
          <h1 className="text-lg font-semibold text-white">Perfil indisponível</h1>
          <p className="mt-2 text-sm text-zinc-400">{error || 'Não foi possível carregar este perfil.'}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-200 transition-colors hover:bg-surface"
          >
            Tentar novamente
          </button>
        </section>
      ) : (
        <section className="max-w-2xl rounded-2xl border border-white/10 bg-panel/80 p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-5">
            <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-full border border-white/10 bg-surface text-xl font-semibold text-zinc-300">
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt="" className="size-full object-cover" />
              ) : (
                displayName.trim().slice(0, 2).toUpperCase()
              )}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wider text-pale-slate">Usuário da Listen</p>
              <h1 className="mt-1 truncate text-2xl font-bold text-white">{displayName}</h1>
              <p className="mt-1 truncate text-sm text-zinc-400">@{profile.username}</p>
            </div>
          </div>
          <div className="mt-7 flex flex-wrap gap-5 border-t border-white/10 pt-5 text-sm text-zinc-300">
            <span className="inline-flex items-center gap-2">
              <Users className="size-4 text-zinc-500" />
              {profile.followersCount} seguidores
            </span>
            <span>{profile.followingCount} seguindo</span>
          </div>
        </section>
      )}
    </main>
  );
}
