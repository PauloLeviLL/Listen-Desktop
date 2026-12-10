import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
} from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ChevronLeft,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import { cn } from '../../lib/utils.ts';
import {
  API_BASE_URL,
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

interface PathDefinition {
  id: number;
  d: string;
  strokeWidth: number;
  baseOpacity: number;
  peakOpacity: number;
  duration: number;
}

const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function createPathDefinitions(position: number): PathDefinition[] {
  return Array.from({ length: 16 }, (_, i) => {
    const shift = i * 11 * position;
    const drop = i * 12;
    return {
      id: i,
      d: `M-${380 - shift} -${189 + drop}C-${380 - shift} -${189 + drop} -${
        312 - shift
      } ${216 - drop} ${152 - shift} ${343 - drop}C${616 - shift} ${
        470 - drop
      } ${684 - shift} ${875 - drop} ${684 - shift} ${875 - drop}`,
      strokeWidth: 0.7 + (i % 4) * 0.2,
      baseOpacity: 0.08 + (i % 5) * 0.025,
      peakOpacity: 0.24 + (i % 4) * 0.04,
      duration: 18 + (i % 5) * 3,
    };
  });
}

const POSITIVE_FLOATING_PATHS = createPathDefinitions(1);
const NEGATIVE_FLOATING_PATHS = createPathDefinitions(-1);

function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

function validateAuthForm(
  mode: 'login' | 'register',
  name: string,
  email: string,
  password: string,
  confirmPassword: string,
): string | null {
  const cleanName = name.trim();
  const cleanEmail = email.trim();

  if (mode === 'register') {
    if (!cleanName) return 'Informe seu nome.';
    if (cleanName.length < 2) return 'Seu nome deve ter pelo menos 2 caracteres.';
  }

  if (!cleanEmail) return 'Informe seu endereço de e-mail.';
  if (!EMAIL_PATTERN.test(cleanEmail)) return 'Informe um endereço de e-mail válido.';

  if (!password) return 'Informe sua senha.';

  if (mode === 'register') {
    if (password.length < 6) return 'A senha deve ter pelo menos 6 caracteres.';
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      return 'A senha deve conter pelo menos uma letra e um número.';
    }
    if (!confirmPassword) return 'Confirme sua senha.';
    if (password !== confirmPassword) return 'As senhas digitadas não coincidem.';
  }

  return null;
}

const FloatingPaths = memo(function FloatingPaths({ position }: { position: number }) {
  const prefersReduced = useReducedMotion();
  const paths = position >= 0 ? POSITIVE_FLOATING_PATHS : NEGATIVE_FLOATING_PATHS;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden contain-strict"
    >
      <svg
        className="h-full w-full text-white"
        viewBox="0 0 696 316"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
      >
        <title>Background Paths</title>
        {paths.map((path) => (
          <motion.path
            key={path.id}
            d={path.d}
            stroke="currentColor"
            strokeWidth={path.strokeWidth}
            initial={
              prefersReduced
                ? { pathLength: 1, strokeOpacity: path.peakOpacity }
                : { pathLength: 0.35, strokeOpacity: path.baseOpacity }
            }
            animate={
              prefersReduced
                ? { pathLength: 1, strokeOpacity: path.peakOpacity }
                : {
                    pathLength: [0.35, 1, 0.35],
                    strokeOpacity: [
                      path.baseOpacity,
                      path.peakOpacity,
                      path.baseOpacity,
                    ],
                  }
            }
            transition={{
              duration: path.duration,
              repeat: Number.POSITIVE_INFINITY,
              repeatType: 'mirror',
              ease: 'easeInOut',
            }}
          />
        ))}
      </svg>
    </div>
  );
});

const GoogleIcon = (props: ComponentProps<'svg'>) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    className="size-4 shrink-0"
    aria-hidden="true"
    {...props}
  >
    <g>
      <path d="M12.479,14.265v-3.279h11.049c0.108,0.571,0.164,1.247,0.164,1.979c0,2.46-0.672,5.502-2.84,7.669C18.744,22.829,16.051,24,12.483,24C5.869,24,0.308,18.613,0.308,12S5.869,0,12.483,0c3.659,0,6.265,1.436,8.223,3.307L18.392,5.62c-1.404-1.317-3.307-2.341-5.913-2.341C7.65,3.279,3.873,7.171,3.873,12s3.777,8.721,8.606,8.721c3.132,0,4.916-1.258,6.059-2.401c0.927-0.927,1.537-2.251,1.777-4.059L12.479,14.265z" />
    </g>
  </svg>
);

const AuthSeparator = () => (
  <div className="flex w-full items-center justify-center">
    <div className="h-px w-full bg-white/10" />
    <span className="px-2 text-xs text-zinc-400">OU</span>
    <div className="h-px w-full bg-white/10" />
  </div>
);

export function AuthPage({ open, onBack, onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const googleContainerRef = useRef<HTMLDivElement | null>(null);
  const submitLockRef = useRef(false);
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
      if (e.key === 'Escape' && !submitLockRef.current) {
        onBackRef.current();
      }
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
            if (submitLockRef.current) return;
            submitLockRef.current = true;
            setSubmitting(true);
            setError(null);
            setSuccessMessage(null);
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
              submitLockRef.current = false;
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
    if (submitLockRef.current) return;
    const targetUrl = `${API_BASE_URL}/api/auth/google/start`;
    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);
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
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }, []);

  if (!open) return null;

  const switchMode = (nextMode: 'login' | 'register') => {
    if (submitting) return;
    setMode(nextMode);
    setError(null);
    setSuccessMessage(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;

    const validationError = validateAuthForm(
      mode,
      name,
      email,
      password,
      confirmPassword,
    );
    if (validationError) {
      setError(validationError);
      setSuccessMessage(null);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const auth =
        mode === 'login'
          ? await loginUser(email, password)
          : await registerUser(name, email, password, confirmPassword);

      setStoredToken(auth.accessToken ?? null, rememberMe);
      setSuccessMessage(
        mode === 'register'
          ? 'Conta criada com sucesso! Entrando no Listen...'
          : 'Autenticação concluída!',
      );
      onAuthenticated(auth);
      setName('');
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha na autenticação');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <main className="fixed inset-0 z-50 flex min-h-screen w-full flex-col overflow-y-auto bg-black text-white lg:grid lg:grid-cols-2 lg:overflow-hidden">
      <section className="relative hidden h-full flex-col border-r border-white/10 bg-panel p-10 lg:flex">
        <div className="pointer-events-none absolute inset-0 z-10 bg-linear-to-t from-black/80 via-transparent to-transparent" />

        <div className="relative z-10 flex items-center gap-2">
          <ListenLogo className="size-8" showWordmark />
        </div>

        <FloatingPaths position={1} />
        <FloatingPaths position={-1} />

        <div className="relative z-10 mt-auto max-w-md">
          <blockquote className="space-y-2">
            <p className="text-xl leading-snug text-white">
              &ldquo;Sua biblioteca, recomendações e fila sincronizadas em um player direto ao ponto.&rdquo;
            </p>
            <footer className="font-mono text-sm font-semibold text-zinc-400">
              ~ Listen
            </footer>
          </blockquote>
        </div>
      </section>

      <section className="relative flex min-h-screen w-full flex-1 flex-col justify-center bg-black px-5 py-6 sm:px-8 lg:min-h-0 lg:px-12">
        <header className="mb-6 flex items-center justify-between gap-4 lg:absolute lg:top-7 lg:left-5 lg:mb-0">
          <div className="flex items-center gap-2">
            <IconButton
              label="Voltar ao catálogo"
              variant="ghost"
              size="md"
              disabled={submitting}
              onClick={onBack}
              className="w-auto gap-1.5 px-3 text-zinc-300 hover:text-white"
            >
              <ChevronLeft className="size-4" />
              <span className="text-xs font-medium">Voltar</span>
            </IconButton>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <ListenLogo className="size-7" showWordmark />
          </div>
        </header>

        <div className="mx-auto w-full max-w-sm space-y-4">
          <div className="flex flex-col space-y-1">
            <h1 className="text-2xl font-bold tracking-wide text-white">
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
                  withArrow={false}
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

              <AuthSeparator />
            </div>
          )}

          <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-2.5">
            {mode === 'register' && (
              <div className="relative flex items-center">
                <User
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 size-4 text-zinc-400"
                />
                <input
                  type="text"
                  autoComplete="name"
                  disabled={submitting}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Seu nome"
                  aria-label="Seu nome"
                  className="h-10 w-full rounded-md border border-white/15 bg-surface pr-3.5 pl-10 text-sm text-white placeholder-zinc-500 outline-none transition-colors focus:border-white/40 disabled:opacity-50"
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
                autoComplete="email"
                disabled={submitting}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="seu@email.com"
                aria-label="E-mail"
                className="h-10 w-full rounded-md border border-white/15 bg-surface pr-3.5 pl-10 text-sm text-white placeholder-zinc-500 outline-none transition-colors focus:border-white/40 disabled:opacity-50"
              />
            </div>

            <div className="relative flex items-center">
              <Lock
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 size-4 text-zinc-400"
              />
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                disabled={submitting}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={mode === 'register' ? 'Senha (mín. 6 caracteres, letras e números)' : 'Senha'}
                aria-label="Senha"
                className="h-10 w-full rounded-md border border-white/15 bg-surface pr-10 pl-10 text-sm text-white placeholder-zinc-500 outline-none transition-colors focus:border-white/40 disabled:opacity-50"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute right-2.5 flex size-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>

            {mode === 'register' && (
              <div className="relative flex items-center">
                <Lock
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 size-4 text-zinc-400"
                />
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  disabled={submitting}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Confirmar senha"
                  aria-label="Confirmar senha"
                  className="h-10 w-full rounded-md border border-white/15 bg-surface pr-10 pl-10 text-sm text-white placeholder-zinc-500 outline-none transition-colors focus:border-white/40 disabled:opacity-50"
                />
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'}
                  className="absolute right-2.5 flex size-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
                >
                  {showConfirmPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-zinc-300">Lembrar de mim</span>
              <button
                type="button"
                role="switch"
                aria-checked={rememberMe}
                disabled={submitting}
                onClick={() => setRememberMe((prev) => !prev)}
                className={cn(
                  'relative h-5 w-9 rounded-full transition-colors disabled:opacity-50',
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
                className="rounded-md border border-red-500/35 bg-red-950/35 px-3 py-2 text-xs text-red-200"
              >
                {error}
              </p>
            )}

            {successMessage && !error && (
              <p
                role="status"
                className="rounded-md border border-emerald-500/35 bg-emerald-950/35 px-3 py-2 text-xs text-emerald-200"
              >
                {successMessage}
              </p>
            )}

            <div className="pt-1">
              <FlowButton
                type="submit"
                variant="primary"
                size="lg"
                withArrow
                loading={submitting}
                disabled={submitting}
                className="w-full"
              >
                {submitting
                  ? mode === 'login'
                    ? 'Entrando...'
                    : 'Criando conta...'
                  : mode === 'login'
                    ? 'Entrar'
                    : 'Criar conta'}
              </FlowButton>
            </div>
          </form>

          <p className="pt-2 text-center text-xs text-zinc-400">
            {mode === 'login' ? (
              <>
                Ainda não tem conta?{' '}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => switchMode('register')}
                  className="font-semibold text-white underline underline-offset-4 hover:text-zinc-200 disabled:opacity-50"
                >
                  Cadastre-se
                </button>
              </>
            ) : (
              <>
                Já possui uma conta?{' '}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => switchMode('login')}
                  className="font-semibold text-white underline underline-offset-4 hover:text-zinc-200 disabled:opacity-50"
                >
                  Entrar
                </button>
              </>
            )}
          </p>

          <div className="flex items-center justify-center gap-2 pt-1 lg:hidden">
            <IconButton
              label="Voltar ao catálogo"
              variant="ghost"
              size="sm"
              disabled={submitting}
              onClick={onBack}
              className="w-auto gap-1 px-2 text-zinc-400 hover:text-white"
            >
              <ArrowLeft className="size-3.5" />
              <span className="text-xs">Voltar ao catálogo</span>
            </IconButton>
          </div>
        </div>
      </section>
    </main>
  );
}