import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { LogOut, MonitorDown, Settings2, UserRound, Volume2 } from 'lucide-react';
import {
  DEFAULT_ACCOUNT_PREFERENCES,
  readAccountPreferences,
  saveAccountPreferences,
  type AccountPreferences,
} from '../services/accountPreferences';
import type { AuthUser } from '../services/listenApi';

interface AccountSettingsPageProps {
  user: AuthUser;
  onLogout: () => void;
  onPreferencesChange: (preferences: AccountPreferences) => void;
}

export function AccountSettingsPage({
  user,
  onLogout,
  onPreferencesChange,
}: AccountSettingsPageProps) {
  const [initialPreferences] = useState(() => {
    try {
      return { value: readAccountPreferences(), error: null };
    } catch {
      return {
        value: DEFAULT_ACCOUNT_PREFERENCES,
        error: 'Não foi possível carregar as preferências salvas.',
      };
    }
  });
  const [preferences, setPreferences] = useState(initialPreferences.value);
  const [preferencesError, setPreferencesError] = useState<string | null>(initialPreferences.error);
  const [version, setVersion] = useState<string | null>(null);
  const [versionError, setVersionError] = useState<string | null>(null);
  const [versionLoading, setVersionLoading] = useState(true);

  const loadVersion = useCallback(async () => {
    try {
      const installedVersion = await getVersion();
      setVersion(installedVersion);
      setVersionError(null);
    } catch {
      setVersionError('Não foi possível carregar a versão instalada.');
    } finally {
      setVersionLoading(false);
    }
  }, []);

  useEffect(() => {
    const request = window.setTimeout(() => void loadVersion(), 0);
    return () => window.clearTimeout(request);
  }, [loadVersion]);

  const updatePreferences = (next: AccountPreferences) => {
    try {
      saveAccountPreferences(next);
      setPreferences(next);
      onPreferencesChange(next);
      setPreferencesError(null);
    } catch {
      setPreferencesError('Não foi possível salvar as preferências.');
    }
  };

  return (
    <main className="relative z-10 min-w-0 flex-1 overflow-y-auto bg-canvas p-6 sm:p-8">
      <div className="mx-auto max-w-3xl">
        <header className="mb-7">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-pale-slate">
            Conta
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">Perfil e configurações</h1>
          <p className="mt-2 text-sm text-pale-slate">
            Gerencie seus dados e preferências do Listen.
          </p>
        </header>

        <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6" aria-labelledby="account-heading">
          <div className="mb-5 flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-full bg-gunmetal">
              <UserRound className="size-5" />
            </span>
            <div>
              <h2 id="account-heading" className="font-semibold">Informações da conta</h2>
              <p className="text-xs text-pale-slate">Dados associados à sua sessão</p>
            </div>
          </div>

          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-pale-slate">Nome</dt>
              <dd className="mt-1 break-words text-sm font-medium">{user.displayName || user.name || 'Não informado'}</dd>
            </div>
            <div>
              <dt className="text-xs text-pale-slate">E-mail</dt>
              <dd className="mt-1 break-all text-sm font-medium">{user.email || 'Não informado'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-pale-slate">Métodos de acesso</dt>
              <dd className="mt-1 text-sm font-medium">
                {[
                  user.hasGoogleLinked ? 'Google' : null,
                  user.hasPassword ? 'E-mail e senha' : null,
                ].filter(Boolean).join(' · ') || 'Não informado'}
              </dd>
            </div>
          </dl>
        </section>

        <section className="mt-4 rounded-2xl border border-line bg-surface p-5 sm:p-6" aria-labelledby="preferences-heading">
          <div className="mb-5 flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-full bg-gunmetal">
              <Settings2 className="size-5" />
            </span>
            <div>
              <h2 id="preferences-heading" className="font-semibold">Preferências</h2>
              <p className="text-xs text-pale-slate">Salvas neste dispositivo</p>
            </div>
          </div>

          <div className="space-y-5">
            <label className="block">
              <span className="flex items-center justify-between gap-4 text-sm">
                <span className="flex items-center gap-2"><Volume2 className="size-4 text-pale-slate" />Volume padrão</span>
                <span className="tabular-nums text-pale-slate">{preferences.defaultVolume}%</span>
              </span>
              <input
                type="range"
                min="0"
                max="100"
                value={preferences.defaultVolume}
                aria-label="Volume padrão"
                className="range mt-3"
                style={{ '--fill': `${preferences.defaultVolume}%` } as CSSProperties}
                onChange={(event) => updatePreferences({
                  ...preferences,
                  defaultVolume: Number(event.target.value),
                })}
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4 border-t border-line pt-4">
              <span className="flex items-center gap-2 text-sm">
                <MonitorDown className="size-4 text-pale-slate" />
                Reduzir animações
              </span>
              <input
                type="checkbox"
                checked={preferences.reduceMotion}
                className="size-4 accent-white"
                onChange={(event) => updatePreferences({
                  ...preferences,
                  reduceMotion: event.target.checked,
                })}
              />
            </label>
          </div>
          {preferencesError && (
            <p role="alert" className="mt-4 text-sm text-red-300">{preferencesError}</p>
          )}
        </section>

        <section className="mt-4 rounded-2xl border border-line bg-surface p-5 sm:p-6" aria-labelledby="app-heading">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-full bg-gunmetal">
              <Settings2 className="size-5" />
            </span>
            <div>
              <h2 id="app-heading" className="font-semibold">Aplicativo</h2>
              <p className="text-xs text-pale-slate">Informações da instalação</p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 text-sm">
            <span className="text-pale-slate">Versão instalada</span>
            {versionLoading ? (
              <span role="status" className="text-pale-slate">Carregando…</span>
            ) : versionError ? (
              <span className="flex items-center gap-3">
                <span role="alert" className="text-red-300">{versionError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setVersionLoading(true);
                    void loadVersion();
                  }}
                  className="font-medium underline underline-offset-4 hover:text-pale-slate"
                >
                  Tentar novamente
                </button>
              </span>
            ) : (
              <span className="font-medium">v{version}</span>
            )}
          </div>
        </section>

        <button
          type="button"
          onClick={onLogout}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-red-400/25 bg-red-400/5 px-4 py-3 text-sm font-semibold text-red-200 transition-colors hover:bg-red-400/10"
        >
          <LogOut className="size-4" />
          Sair da conta
        </button>
      </div>
    </main>
  );
}
