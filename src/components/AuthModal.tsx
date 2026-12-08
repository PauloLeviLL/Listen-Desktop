import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Mail, User, X } from 'lucide-react';
import {
  loginUser,
  loginWithGoogle,
  registerUser,
  setStoredToken,
  type AuthResponse,
} from '../services/listenApi.ts';

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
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
  }
}

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (auth: AuthResponse) => void;
}

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';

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

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !GOOGLE_CLIENT_ID || !googleContainerRef.current) return;

    const mountGoogleButton = () => {
      const idApi = window.google?.accounts?.id;
      if (!idApi || !googleContainerRef.current) return;

      googleContainerRef.current.innerHTML = '';
      idApi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response) => {
          if (!response.credential) {
            setError('Google não retornou credencial válida.');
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
            setError(err instanceof Error ? err.message : 'Erro no login com Google');
          } finally {
            setSubmitting(false);
          }
        },
      });

      idApi.renderButton(googleContainerRef.current, {
        theme: 'filled_black',
        size: 'large',
        shape: 'pill',
        width: 336,
        text: 'continue_with',
      });
    };

    if (window.google?.accounts?.id) {
      mountGoogleButton();
      return;
    }

    const scriptId = 'google-gsi-script';
    const existing = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', mountGoogleButton);
      return () => existing.removeEventListener('load', mountGoogleButton);
    }

    const script = document.createElement('script');
    script.id = scriptId;
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = mountGoogleButton;
    document.body.appendChild(script);
  }, [open, rememberMe, onAuthenticated, onClose]);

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
          <span className="grid size-8 place-items-center rounded-full border border-white/20 bg-[#121215]">
            <span className="size-2.5 rounded-full bg-white" />
          </span>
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

        {GOOGLE_CLIENT_ID && (
          <>
            <div className="my-5 flex w-full items-center gap-3">
              <span className="h-px flex-1 bg-white/10" />
              <span className="text-[11px] font-semibold tracking-widest text-zinc-500">
                OU
              </span>
              <span className="h-px flex-1 bg-white/10" />
            </div>

            <div className="flex w-full justify-center">
              <div ref={googleContainerRef} className="overflow-hidden rounded-full" />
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