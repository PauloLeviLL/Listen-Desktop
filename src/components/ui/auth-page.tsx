import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { getCurrent, onOpenUrl } from '@tauri-apps/plugin-deep-link';
import { openUrl } from '@tauri-apps/plugin-opener';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { cn } from '../../lib/utils.ts';
import {
  getCurrentUser,
  loginUser,
  loginWithGoogle,
  registerUser,
  setStoredToken,
  type AuthResponse,
  type AuthUser,
} from '../../services/listenApi.ts';
import { ListenLogo } from '../ListenLogo.tsx';
import { FlowButton } from './flow-button.tsx';
import { IconButton } from './icon-button.tsx';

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

export interface AuthPageProps {
  open: boolean;
  onBack: () => void;
  onAuthenticated: (auth: AuthResponse) => void;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000').replace(
  /\/+$/,
  '',
);
const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

function decodeJwtPayload(
  token: string,
): (Partial<AuthUser> & { sub?: string; name?: string }) | null {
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

function extractAuthCallbackParams(
  rawUrl: string,
): { token: string | null; error: string | null } | null {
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

function FloatingPaths({ position }: { position: number }) {
  const prefersReduced = useReducedMotion();

  const paths = Array.from({ length: 24 }, (_, i) => ({
    id: i,
    d: `M-${340 - i * 6 * position} -${160 + i * 7}C-${
      340 - i * 6 * position
    } -${160 + i * 7} -${270 - i * 6 * position} ${210 - i * 6} ${
      150 - i * 6 * position
    } ${330 - i * 6}C${590 - i * 6 * position} ${450 - i * 6} ${
      660 - i * 6 * position
    } ${820 - i * 6} ${660 - i * 6 * position} ${820 - i * 6}`,
    width: 0.6 + (i % 6) * 0.14,
    opacity: 0.04 + (i % 8) * 0.015,
  }));

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg className="h-full w-full text-white" viewBox="0 0 696 316" fill="none">
        {paths.map((path) => (
          <motion.path
            key={path.id}
            d={path.d}
            stroke="currentColor"
            strokeWidth={path.width}
            strokeOpacity={path.opacity}
            initial={prefersReduced ? { pathLength: 1, opacity: path.opacity } : { pathLength: 0.35, opacity: 0.25 }}
            animate={
              prefersReduced
                ? { pathLength: 1, opacity: path.opacity }
                : {
                    pathLength: [0.35, 1, 0.35],
                    opacity: [0.2, 0.55, 0.2],
                  }
            }
            transition={{
              duration: 22 + (path.id % 5) * 3,
              repeat: Number.POSITIVE_INFINITY,
              ease: 'linear',
            }}
          />
        ))}
      </svg>
    </div>
  );
}

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden="true">
    <path
      fill="currentColor"
      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
    />
  </svg>
);

export function AuthPage({ open, onBack, onAuthenticated }: AuthPageProps) {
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
  const onBackRef = useRef(onBack);

  useEffect(() => {
    rememberMeRef.current = rememberMe;
    onAuthenticatedRef.current = onAuthenticated;
    onBackRef.current = onBack;
  }, [rememberMe, onAuthenticated, onBack]);

  const isDesktopApp = isTauriRuntime();

  const bringWindowToFront = useCallback(async () => {
    try {
      const appWindow = getCurrentWindow();
      await appWindow.unminimize();
      await appWindow.show();
      await appWindow.setFocus();
    } catch {
      // Ignora caso foco de janela não esteja disponível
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
        onBackRef.current();
      } catch {
        const claims = decodeJwtPayload(token);
        if (claims?.sub || claims?.email) {
          const fallbackUser: AuthUser = {
            id: claims.id || claims.sub || '',
            email: claims.email || '',
            displayName: claims.displayName || claims.name || claims.email || 'Usuário',
          };
          onAuthenticatedRef.current({ accessToken: token, user: fallbackUser });
          onBackRef.current();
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
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onBack]);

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
              onBack();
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
          width: 340,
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
  }, [open, isDesktopApp, rememberMe, onAuthenticated, onBack]);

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
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha na autenticação');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="fixed inset-0 z-50 flex min-h-screen w-full flex-col overflow-y-auto bg-black text-white lg:grid lg:grid-cols-2 lg:overflow-hidden">
      <section className="relative hidden h-full flex-col justify-between border-r border-white/10 bg-panel p-10 lg:flex">
        <div className="relative z-10 flex items-center gap-3">
          <ListenLogo className="size-8" showWordmark />
        </div>

        <FloatingPaths position={1} />
        <FloatingPaths position={-1} />

        <div className="relative z-10 max-w-md space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-400">
            Experiência sonora sem ruído
          </p>
          <blockquote className="space-y-2">
            <p className="text-2xl font-semibold leading-snug tracking-tight text-white">
              Sua biblioteca, recomendações e fila sincronizadas em um player direto ao ponto.
            </p>
            <footer className="text-xs font-medium text-zinc-400">
              Listen · Catálogo, playlists e reprodução contínua
            </footer>
          </blockquote>
        </div>
      </section>

      <section className="relative flex min-h-screen w-full flex-1 flex-col justify-center bg-black px-5 py-16 sm:px-8 lg:min-h-0 lg:px-12">
        <div className="fixed top-4 left-4 z-20 sm:top-6 sm:left-6">
          <IconButton
            label="Voltar ao catálogo"
            variant="surface"
            size="md"
            onClick={onBack}
          >
            <ArrowLeft className="size-4" />
          </IconButton>
        </div>

        <div className="mx-auto w-full max-w-sm space-y-6">
          <div className="flex items-center gap-2.5 lg:hidden">
            <ListenLogo className="size-7" showWordmark />
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {mode === 'login' ? 'Entrar no Listen' : 'Criar conta no Listen'}
            </h1>
            <p className="text-sm text-zinc-400">
              {mode === 'login'
                ? 'Acesse suas playlists, curtidas e histórico.'
                : 'Cadastre-se para salvar sua biblioteca e preferências.'}
            </p>
          </div>

          {(isDesktopApp || GOOGLE_CLIENT_ID) && (
            <div className="space-y-3">
              {isDesktopApp ? (
                <FlowButton
                  type="button"
                  variant="secondary"
                  size="lg"
                  disabled={submitting}
                  onClick={() => void handleExternalGoogleLogin()}
                  className="w-full"
                >
                  <GoogleIcon />
                  <span>Continuar com Google</span>
                </FlowButton>
              ) : (
                <div className="flex justify-center">
                  <div ref={googleContainerRef} className="overflow-hidden rounded-full" />
                </div>
              )}

              <div className="flex items-center gap-3">
                <span className="h-px flex-1 bg-white/10" />
                <span className="text-[11px] font-semibold tracking-widest text-zinc-500">
                  OU
                </span>
                <span className="h-px flex-1 bg-white/10" />
              </div>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {mode === 'register' && (
              <div className="relative flex items-center">
                <User
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 size-4 text-zinc-400"
                />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Seu nome"
                  aria-label="Seu nome"
                  className="h-11 w-full rounded-lg border border-white/10 bg-surface pr-3.5 pl-10 text-sm text-white placeholder-zinc-500 outline-none transition-colors focus:border-white/35"
                />
              </div>
            )}

            <div className="relative flex items-center">
              <Mail
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 size-4 text-zinc-400"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com"
                aria-label="E-mail"
                className="h-11 w-full rounded-lg border border-white/10 bg-surface pr-3.5 pl-10 text-sm text-white placeholder-zinc-500 outline-none transition-colors focus:border-white/35"
              />
            </div>

            <div className="relative flex items-center">
              <Lock
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 size-4 text-zinc-400"
              />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Senha"
                aria-label="Senha"
                className="h-11 w-full rounded-lg border border-white/10 bg-surface pr-10 pl-10 text-sm text-white placeholder-zinc-500 outline-none transition-colors focus:border-white/35"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute right-2.5 flex size-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/6 hover:text-white"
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
                className={cn(
                  'relative h-5 w-9 rounded-full transition-colors',
                  rememberMe ? 'bg-white' : 'bg-[#26262c]',
                )}
              >
                <span
                  className={cn(
                    'block size-3.5 rounded-full transition-transform',
                    rememberMe
                      ? 'translate-x-4.5 bg-black'
                      : 'translate-x-1 bg-zinc-400',
                  )}
                />
              </button>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-red-500/35 bg-red-950/35 px-3 py-2 text-xs text-red-200"
              >
                {error}
              </p>
            )}

            <div className="pt-2">
              <FlowButton
                type="submit"
                variant="primary"
                size="lg"
                loading={submitting}
                className="w-full"
              >
                {mode === 'login' ? 'Entrar' : 'Criar conta'}
              </FlowButton>
            </div>
          </form>

          <div className="pt-1 text-center text-xs text-zinc-400">
            {mode === 'login' ? (
              <>
                Ainda não tem conta?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className="font-semibold text-white underline underline-offset-4 hover:text-zinc-200"
                >
                  Cadastre-se
                </button>
              </>
            ) : (
              <>
                Já possui uma conta?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className="font-semibold text-white underline underline-offset-4 hover:text-zinc-200"
                >
                  Entrar
                </button>
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}