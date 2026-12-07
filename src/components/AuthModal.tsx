import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  loginUser,
  loginWithGoogle,
  registerUser,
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
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !GOOGLE_CLIENT_ID || !googleBtnRef.current) return;

    const mountGoogleButton = () => {
      const idApi = window.google?.accounts?.id;
      if (!idApi || !googleBtnRef.current) return;

      googleBtnRef.current.innerHTML = '';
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
            onAuthenticated(auth);
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro no login com Google');
          } finally {
            setSubmitting(false);
          }
        },
      });

      idApi.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        width: 320,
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
  }, [open, onAuthenticated, onClose]);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4">
      <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#121215] p-6 text-white">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Listen Account
            </p>
            <h2 className="mt-0.5 text-lg font-semibold text-white">
              {mode === 'login' ? 'Entrar na sua conta' : 'Criar nova conta'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 bg-[#0B0B0D] px-2.5 py-1 text-xs text-zinc-300 transition hover:border-white/25 hover:text-white"
          >
            Fechar
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 rounded-lg border border-white/10 bg-[#0B0B0D] p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-md py-1.5 transition ${
              mode === 'login'
                ? 'bg-white text-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`rounded-md py-1.5 transition ${
              mode === 'register'
                ? 'bg-white text-black'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Cadastrar
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs text-zinc-300">Nome</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Seu nome"
                className="w-full rounded-lg border border-white/15 bg-[#0B0B0D] px-3 py-2 text-sm text-white placeholder-zinc-500 outline-none focus:border-white/40"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs text-zinc-300">E-mail</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@exemplo.com"
              className="w-full rounded-lg border border-white/15 bg-[#0B0B0D] px-3 py-2 text-sm text-white placeholder-zinc-500 outline-none focus:border-white/40"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-zinc-300">Senha</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              className="w-full rounded-lg border border-white/15 bg-[#0B0B0D] px-3 py-2 text-sm text-white placeholder-zinc-500 outline-none focus:border-white/40"
            />
          </div>

          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-950/50 px-3 py-2 text-xs text-red-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-white py-2 text-sm font-semibold text-black transition hover:bg-zinc-200 disabled:opacity-50"
          >
            {submitting
              ? 'Processando...'
              : mode === 'login'
                ? 'Entrar'
                : 'Criar conta'}
          </button>
        </form>

        {GOOGLE_CLIENT_ID && (
          <div className="mt-4 border-t border-white/10 pt-4">
            <div ref={googleBtnRef} className="flex justify-center" />
          </div>
        )}
      </div>
    </div>
  );
}