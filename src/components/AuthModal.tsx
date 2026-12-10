import type { AuthResponse } from '../services/listenApi.ts';
import { AuthPage } from './ui/auth-page.tsx';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (auth: AuthResponse) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  return <AuthPage open={open} onBack={onClose} onAuthenticated={onAuthenticated} />;
}