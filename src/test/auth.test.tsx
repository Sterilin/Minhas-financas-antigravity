import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoginGate } from '@/components/auth/LoginGate';
import { APP_VERSION } from '@/config/appConfig';
import { isEmailAllowed } from '@/services/auth/googleAuth';
import { AuthProvider } from '@/state/AuthContext';
import { SettingsProvider } from '@/state/SettingsContext';

describe('Autenticação Google & Allowlist', () => {
  it('valida e-mail autorizado sem diferenciar maiúsculas ou espaços', () => {
    expect(isEmailAllowed('Pedro.Gioia01@Gmail.com ', 'pedro.gioia01@gmail.com')).toBe(true);
    expect(isEmailAllowed('invasor@gmail.com', 'pedro.gioia01@gmail.com')).toBe(false);
    expect(isEmailAllowed(undefined, 'pedro.gioia01@gmail.com')).toBe(false);
  });

  it('exibe tela de login Google com a versão no rodapé e sem expor o e-mail autorizado', () => {
    render(
      <SettingsProvider>
        <AuthProvider>
          <LoginGate />
        </AuthProvider>
      </SettingsProvider>,
    );

    expect(screen.getByRole('heading', { name: 'Minhas Finanças Pro' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entrar com Google' })).toBeDisabled();
    expect(screen.getByText('Versão')).toBeInTheDocument();
    expect(screen.getByText(`v${APP_VERSION}`)).toBeInTheDocument();
    expect(screen.queryByText('pedro.gioia01@gmail.com')).not.toBeInTheDocument();
    expect(screen.queryByText(/Conta autorizada/i)).not.toBeInTheDocument();
  });
});
