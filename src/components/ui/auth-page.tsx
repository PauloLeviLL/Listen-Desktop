import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { cn } from '../../lib/utils.ts';
import {
  loginUser,
  loginWithGoogle,
  registerUser,
  setStoredToken,
  type AuthResponse,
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

function FloatingPaths({ position }: { position: number }) {
  const prefersReduced = useReducedMotion();

  const paths = useMemo(
    () =>
      Array.from({ length: 10 }, (_, i) => ({
        id: i,
        d: `M-${320 - i * 14 * position} -${150 + i * 16}C-${
          320 - i * 14 * position
        } -${150 + i * 16} -${240 - i * 14 * position} ${200 - i * 14} ${
          160 - i * 14 * position
        } ${320 - i * 14}C${560 - i * 14 * position} ${440 - i * 14} ${
          640 - i * 14 * position
        } ${800 - i * 14} ${640 - i * 14 * position} ${800 - i * 14}`,
        width: 0.7 + (i % 4) * 0.15,
        opacity: 0.05 + (i % 5) * 0.015,
      })),
    [position],
  );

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
            initial={
              prefersReduced
                ? { pathLength: 1, opacity: path.opacity }
                : { pathLength: 0.45, opacity: path.opacity * 0.7 }
            }
            animate={
              prefersReduced
                ? { pathLength: 1, opacity: path.opacity }
                : {
                    pathLength: [0.45, 1, 0.45],
                    opacity: [path.opacity * 0.7, path.opacity * 1.4, path.opacity * 0.7],
                  }
            }
            transition={{
              duration: 24 + (path.id % 4) * 4,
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
  const onAuthenticatedRef = useRef(onAuthenticated);
  const onBackRef = useRef(onBack);
  const rememberMeRef = useRef(rememberMe);

  useEffect(() => {
    onAuthenticatedRef.current = onAuthenticated;
    onBackRef.current = onBack;
    rememberMeRef.current = rememberMe;
  }, [onAuthenticated, onBack, rememberMe]);

  const isDesktopApp = useMemo(() => isTauriRuntime(), []);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBackRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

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
              setStoredToken(auth.accessToken ?? null, rememberMeRef.current);
              onAuthenticatedRef.current(auth);
              onBackRef.current();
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
  }, [open, isDesktopApp]);

  const handleExternalGoogleLogin = useCallback(async () => {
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
  }, []);

  if (!open) return null;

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

      <section className="flex min-h-screen w-full flex-1 flex-col bg-black px-5 py-5 sm:px-8 sm:py-6 lg:min-h-0 lg:justify-between lg:px-12 lg:py-8">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <IconButton
              label="Voltar ao catálogo"
              variant="surface"
              size="md"
              onClick={onBack}
            >
              <ArrowLeft className="size-4" />
            </IconButton>
            <span className="text-xs font-medium text-zinc-400">Voltar ao catálogo</span>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <ListenLogo className="size-7" showWordmark />
          </div>
        </header>

        <div className="my-auto mx-auto w-full max-w-sm space-y-6 py-8 lg:py-0">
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

        <div className="hidden h-4 lg:block" aria-hidden="true" />
      </section>
    </main>
  );
}