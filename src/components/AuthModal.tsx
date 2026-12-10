import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { getCurrent, onOpenUrl } from '@tauri-apps/plugin-deep-link';
import { openUrl } from '@tauri-apps/plugin-opener';
import { Eye, EyeOff, Mail, User, X } from 'lucide-react';
import {
  getCurrentUser,
  loginUser,
  loginWithGoogle,
  registerUser,
  setStoredToken,
  type AuthResponse,
  type AuthUser,
} from '../services/listenApi.ts';
import { ListenLogo } from './ListenLogo.tsx';

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    ux_mode?: 'popup' | 'redirect';
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      width?: number;
      shape?: 'rectangular' | 'pill';
      text?: 'signin_with' | 'signup_with' | 'continue_with';
    },
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
    __TAURI_INTERNALS__?: unknown;
    __TAURI__?: unknown;
  }
}

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (auth: AuthResponse) => void;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000').replace(/\/+$/, '');
const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

function decodeJwtPayload(token: string): Partial<AuthUser> & { sub?: string; name?: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = atob(padded);
    return JSON.parse(json) as Partial<AuthUser> & { sub?: string; name?: string };
  } catch {
    return null;
  }
}

function extractAuthCallbackParams(rawUrl: string): { token: string | null; error: string | null } | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'listen:') return null;

    const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
    const rawToken =
      parsed.searchParams.get('token') ||
      parsed.searchParams.get('accessToken') ||
      hashParams.get('token') ||
      hashParams.get('accessToken') ||
      null;

    const error =
      parsed.searchParams.get('error')?.trim() ||
      parsed.searchParams.get('error_description')?.trim() ||
      hashParams.get('error')?.trim() ||
      null;

    return {
      token: rawToken ? decodeURIComponent(rawToken).trim() : null,
      error,
    };
  } catch {
    return null;
  }
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const googleContainerRef = useRef<HTMLDivElement | null>(null);
  const processedTokensRef = useRef<Set<string>>(new Set());
  const rememberMeRef = useRef(rememberMe);
  const onAuthenticatedRef = useRef(onAuthenticated);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    rememberMeRef.current = rememberMe;
    onAuthenticatedRef.current = onAuthenticated;
    onCloseRef.current = onClose;
  }, [rememberMe, onAuthenticated, onClose]);

  const isDesktopApp = isTauriRuntime();

  const bringWindowToFront = useCallback(async () => {
    try {
      const appWindow = getCurrentWindow();
      await appWindow.unminimize();
      await appWindow.show();
      await appWindow.setFocus();
    } catch {
      // Ignora se foco de janela não estiver disponível
    }
  }, []);

  const handleDeepLinkUrl = useCallback(
    async (rawUrl: string) => {
      const params = extractAuthCallbackParams(rawUrl);
      if (!params) return;

      void bringWindowToFront();

      if (params.error) {
        setError(params.error);
        setSubmitting(false);
        return;
      }

      const token = params.token;
      if (!token) {
        setError('Retorno do Google sem token na URL.');
        setSubmitting(false);
        return;
      }

      if (processedTokensRef.current.has(token)) return;
      processedTokensRef.current.add(token);

      setSubmitting(true);
      setError(null);
      setStoredToken(token, rememberMeRef.current);

      try {
        const me = await getCurrentUser(token);
        onAuthenticatedRef.current({ accessToken: token, user: me });
        onCloseRef.current();
      } catch {
        const claims = decodeJwtPayload(token);
        if (claims?.sub || claims?.email) {
          const fallbackUser: AuthUser = {
            id: claims.id || claims.sub || '',
            email: claims.email || '',
            displayName: claims.displayName || claims.name || claims.email || 'Usuário',
          };
          onAuthenticatedRef.current({ accessToken: token, user: fallbackUser });
          onCloseRef.current();
        } else {
          processedTokensRef.current.delete(token);
          setStoredToken(null, rememberMeRef.current);
          setError('Token recebido, mas não foi possível validar a sessão na API.');
        }
      } finally {
        setSubmitting(false);
      }
    },
    [bringWindowToFront],
  );

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!isDesktopApp) return;

    let cancelled = false;
    let unlistenFn: (() => void) | undefined;

    void getCurrent()
      .then((urls) => {
        if (cancelled || !urls?.length) return;
        for (const url of urls) {
          void handleDeepLinkUrl(url);
        }
      })
      .catch(() => {});

    void onOpenUrl((urls: string[]) => {
      if (cancelled) return;
      for (const url of urls) {
        void handleDeepLinkUrl(url);
      }
    })
      .then((unlisten: () => void) => {
        if (cancelled) {
          unlisten();
        } else {
          unlistenFn = unlisten;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (unlistenFn) unlistenFn();
    };
  }, [isDesktopApp, handleDeepLinkUrl]);

  useEffect(() => {
    if (!open || isDesktopApp || !GOOGLE_CLIENT_ID || !googleContainerRef.current) return;

    let cancelled = false;

    const mountGoogleButton = () => {
      if (cancelled) return;
      const idApi = window.google?.accounts?.id;
      const container = googleContainerRef.current;
      if (!idApi || !container) return;

      container.innerHTML = '';

      try {
        idApi.initialize({
          client_id: GOOGLE_CLIENT_ID,
          ux_mode: 'popup',
          callback: async (response) => {
            if (!response.credential) {
              setError('O Google não retornou uma credencial válida.');
              return;
            }
            setSubmitting(true);
            setError(null);
            try {
              const auth = await loginWithGoogle(response.credential);
              setStoredToken(auth.accessToken ?? null, rememberMe);
              onAuthenticated(auth);
              onClose();
            } catch (err) {
              setError(
                err instanceof Error ? err.message : 'Erro no login com Google.',
              );
            } finally {
              setSubmitting(false);
            }
          },
        });

        idApi.renderButton(container, {
          theme: 'filled_black',
          size: 'large',
          shape: 'pill',
          width: 336,
          text: 'continue_with',
        });
      } catch {
        setError('Não foi possível iniciar o botão do Google.');
      }
    };

    if (window.google?.accounts?.id) {
      mountGoogleButton();
      return () => {
        cancelled = true;
      };
    }

    const scriptId = 'google-gsi-script';
    const existing = document.getElementById(scriptId) as HTMLScriptElement | null;

    const handleScriptError = () => {
      if (!cancelled) {
        setError('Falha ao carregar o serviço de login do Google.');
      }
    };

    if (existing) {
      existing.addEventListener('load', mountGoogleButton);
      existing.addEventListener('error', handleScriptError);
      return () => {
        cancelled = true;
        existing.removeEventListener('load', mountGoogleButton);
        existing.removeEventListener('error', handleScriptError);
      };
    }

    const script = document.createElement('script');
    script.id = scriptId;
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = mountGoogleButton;
    script.onerror = handleScriptError;
    document.body.appendChild(script);

    return () => {
      cancelled = true;
      script.onload = null;
      script.onerror = null;
    };
  }, [open, isDesktopApp, rememberMe, onAuthenticated, onClose]);

  if (!open) return null;

  const handleExternalGoogleLogin = async () => {
    const targetUrl = `${API_BASE_URL}/api/auth/google/start`;
    setSubmitting(true);
    setError(null);
    try {
      await openUrl(targetUrl);
    } catch (err) {
      const opened = window.open(targetUrl, '_blank', 'noopener,noreferrer');
      if (!opened) {
        setError(
          err instanceof Error
            ? `Falha ao abrir navegador: ${err.message}`
            : `Falha ao abrir navegador: ${String(err)}`,
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const auth =
        mode === 'login'
          ? await loginUser(email, password)
          : await registerUser(name, email, password);

      setStoredToken(auth.accessToken ?? null, rememberMe);
      onAuthenticated(auth);
      setName('');
      setEmail('');
      setPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha na autenticação');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex w-full max-w-110 flex-col items-center rounded-2xl border border-white/10 bg-[#0B0B0D] px-10 py-10 text-white shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar janela de login"
          className="absolute right-4 top-4 grid size-8 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="size-4" />
        </button>

        <div className="flex items-center gap-2.5">
          <ListenLogo className="size-8" />
          <span className="text-xl font-bold tracking-tight">Listen</span>
        </div>

        <h2 className="mt-4 text-center text-2xl font-bold tracking-tight text-white">
          {mode === 'login' ? 'Música para todos.' : 'Crie sua conta grátis.'}
        </h2>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-7 w-full space-y-3">
          {mode === 'register' && (
            <div className="relative flex items-center">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Seu nome"
                aria-label="Seu nome"
                className="h-11 w-full rounded-md border border-white/10 bg-[#1A1A1E] pl-3.5 pr-10 text-sm text-white placeholder-zinc-400 outline-none transition-colors focus:border-white/35"
              />
              <User className="pointer-events-none absolute right-3.5 size-4 text-zinc-400" />
            </div>
          )}

          <div className="relative flex items-center">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="E-mail"
              aria-label="E-mail"
              className="h-11 w-full rounded-md border border-white/10 bg-[#1A1A1E] pl-3.5 pr-10 text-sm text-white placeholder-zinc-400 outline-none transition-colors focus:border-white/35"
            />
            <Mail className="pointer-events-none absolute right-3.5 size-4 text-zinc-400" />
          </div>

          <div className="relative flex items-center">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Senha"
              aria-label="Senha"
              className="h-11 w-full rounded-md border border-white/10 bg-[#1A1A1E] pl-3.5 pr-10 text-sm text-white placeholder-zinc-400 outline-none transition-colors focus:border-white/35"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
              className="absolute right-3 text-zinc-400 transition-colors hover:text-white"
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-zinc-300">Lembrar de mim</span>
            <button
              type="button"
              role="switch"
              aria-checked={rememberMe}
              onClick={() => setRememberMe((prev) => !prev)}
              className={`relative h-5 w-9 rounded-full transition-colors ${
                rememberMe ? 'bg-white' : 'bg-[#2A2A30]'
              }`}
            >
              <span
                className={`block size-3.5 rounded-full transition-transform ${
                  rememberMe
                    ? 'translate-x-4.5 bg-black'
                    : 'translate-x-0.75 bg-zinc-400'
                }`}
              />
            </button>
          </div>

          {error && (
            <p className="rounded-md border border-red-500/30 bg-red-950/40 px-3 py-2 text-center text-xs text-red-200">
              {error}
            </p>
          )}

          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="h-11 w-full rounded-full bg-white text-xs font-bold uppercase tracking-[0.14em] text-black transition-transform hover:scale-[1.01] hover:bg-zinc-200 active:scale-[0.99] disabled:opacity-50"
            >
              {submitting
                ? 'Processando...'
                : mode === 'login'
                  ? 'Entrar'
                  : 'Cadastrar'}
            </button>
          </div>
        </form>

        {(isDesktopApp || GOOGLE_CLIENT_ID) && (
          <>
            <div className="my-5 flex w-full items-center gap-3">
              <span className="h-px flex-1 bg-white/10" />
              <span className="text-[11px] font-semibold tracking-widest text-zinc-500">
                OU
              </span>
              <span className="h-px flex-1 bg-white/10" />
            </div>

            <div className="flex w-full flex-col items-center gap-2">
              {isDesktopApp ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleExternalGoogleLogin()}
                  className="h-11 w-full max-w-84 rounded-full border border-white/15 bg-[#141418] text-xs font-semibold text-white transition-colors hover:bg-[#1E1E24] disabled:opacity-50"
                >
                  Continuar com Google no navegador
                </button>
              ) : (
                <div ref={googleContainerRef} className="overflow-hidden rounded-full" />
              )}
            </div>
          </>
        )}

        <div className="mt-7 text-center text-[11px] font-semibold tracking-[0.08em] text-zinc-400">
          {mode === 'login' ? (
            <>
              NÃO TEM UMA CONTA?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className="text-white underline underline-offset-4 hover:text-zinc-200"
              >
                CADASTRE-SE
              </button>
            </>
          ) : (
            <>
              JÁ TEM UMA CONTA?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className="text-white underline underline-offset-4 hover:text-zinc-200"
              >
                ENTRAR
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}