import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  ALLOWED_EMAIL,
  GOOGLE_CLIENT_ID,
  IS_DEV_PREVIEW_ALLOWED,
} from '@/config/appConfig';
import {
  UnauthorizedEmailError,
  requestGoogleAuth,
  revokeGoogleToken,
} from '@/services/auth/googleAuth';
import type { AuthStatus, AuthUser } from '@/types/schemas';

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  accessToken: string | null;
  isDevPreview: boolean;
  isConfigured: boolean;
  allowedEmail: string;
  errorMessage: string | null;
  signInWithGoogle: () => Promise<void>;
  enterDevPreview: () => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('idle');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isDevPreview, setIsDevPreview] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isConfigured = GOOGLE_CLIENT_ID.length > 0;

  const signInWithGoogle = useCallback(async () => {
    setStatus('authenticating');
    setErrorMessage(null);
    try {
      const result = await requestGoogleAuth(GOOGLE_CLIENT_ID, ALLOWED_EMAIL);
      setUser(result.user);
      setAccessToken(result.accessToken);
      setIsDevPreview(false);
      setStatus('authenticated');
    } catch (error) {
      setUser(null);
      setAccessToken(null);
      setIsDevPreview(false);
      if (error instanceof UnauthorizedEmailError) {
        setErrorMessage(error.message);
        setStatus('unauthorized');
      } else {
        setErrorMessage(
          error instanceof Error ? error.message : 'Falha inesperada ao entrar com Google.',
        );
        setStatus('error');
      }
    }
  }, []);

  const enterDevPreview = useCallback(() => {
    // Dupla garantia: nunca permite bypass fora de `vite dev`.
    if (!IS_DEV_PREVIEW_ALLOWED) return;
    setUser({
      email: ALLOWED_EMAIL,
      name: 'Pré-visualização Local',
    });
    setAccessToken(null);
    setIsDevPreview(true);
    setErrorMessage(null);
    setStatus('authenticated');
  }, []);

  const signOut = useCallback(() => {
    revokeGoogleToken(accessToken);
    setAccessToken(null);
    setUser(null);
    setIsDevPreview(false);
    setErrorMessage(null);
    setStatus('idle');
  }, [accessToken]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      accessToken,
      isDevPreview,
      isConfigured,
      allowedEmail: ALLOWED_EMAIL,
      errorMessage,
      signInWithGoogle,
      enterDevPreview,
      signOut,
    }),
    [
      status,
      user,
      accessToken,
      isDevPreview,
      isConfigured,
      errorMessage,
      signInWithGoogle,
      enterDevPreview,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de <AuthProvider>.');
  }
  return ctx;
}
