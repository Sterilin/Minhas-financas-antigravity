import type { AuthUser } from '@/types/schemas';

export const GOOGLE_OAUTH_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive',
].join(' ');

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (override?: { prompt?: string }) => void;
}

interface GoogleOAuthNamespace {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: GoogleTokenResponse) => void;
    error_callback?: (error: { type?: string; message?: string }) => void;
  }) => GoogleTokenClient;
  revoke: (token: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleOAuthNamespace;
      };
    };
  }
}

export class UnauthorizedEmailError extends Error {
  readonly email: string;

  constructor(email: string) {
    super(`A conta ${email} não está autorizada a acessar este aplicativo.`);
    this.name = 'UnauthorizedEmailError';
    this.email = email;
  }
}

export function isEmailAllowed(email: string | undefined, allowedEmail: string): boolean {
  if (!email || !allowedEmail) return false;
  return email.trim().toLowerCase() === allowedEmail.trim().toLowerCase();
}

export interface GoogleAuthResult {
  user: AuthUser;
  accessToken: string;
}

function getOAuthNamespace(): GoogleOAuthNamespace | null {
  return window.google?.accounts?.oauth2 ?? null;
}

export async function waitForGoogleScript(timeoutMs = 5000): Promise<GoogleOAuthNamespace> {
  const existing = getOAuthNamespace();
  if (existing) return existing;

  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const timer = window.setInterval(() => {
      const ready = getOAuthNamespace();
      if (ready) {
        window.clearInterval(timer);
        resolve(ready);
        return;
      }
      if (Date.now() - startedAt > timeoutMs) {
        window.clearInterval(timer);
        reject(
          new Error(
            'Não foi possível carregar o serviço de Login Google. Verifique sua conexão e tente novamente.',
          ),
        );
      }
    }, 100);
  });
}

export function revokeGoogleToken(accessToken: string | null): void {
  if (!accessToken) return;
  const oauth2 = getOAuthNamespace();
  if (oauth2) {
    oauth2.revoke(accessToken);
  }
}

export async function requestGoogleAuth(
  clientId: string,
  allowedEmail: string,
): Promise<GoogleAuthResult> {
  if (!clientId.trim()) {
    throw new Error(
      'Google Client ID ainda não configurado. Siga o guia em docs/GOOGLE_OAUTH_SETUP.md.',
    );
  }

  const oauth2 = await waitForGoogleScript();

  const accessToken = await new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_OAUTH_SCOPES,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(
            new Error(
              response.error_description ||
                'O login com o Google foi cancelado ou não retornou permissão.',
            ),
          );
          return;
        }
        resolve(response.access_token);
      },
      error_callback: (err) => {
        reject(
          new Error(
            err.message || 'A janela de login do Google foi fechada antes da conclusão.',
          ),
        );
      },
    });

    client.requestAccessToken({ prompt: 'select_account' });
  });

  const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!userInfoRes.ok) {
    revokeGoogleToken(accessToken);
    throw new Error('Não foi possível confirmar sua identidade Google. Tente novamente.');
  }

  const profile = (await userInfoRes.json()) as {
    email?: string;
    name?: string;
    picture?: string;
  };

  if (!isEmailAllowed(profile.email, allowedEmail)) {
    revokeGoogleToken(accessToken);
    throw new UnauthorizedEmailError(profile.email || 'conta desconhecida');
  }

  return {
    accessToken,
    user: {
      email: profile.email ?? allowedEmail,
      name: profile.name ?? 'Usuário',
      picture: profile.picture,
    },
  };
}
