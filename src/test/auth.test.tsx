import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoginGate } from '@/components/auth/LoginGate';
import { isEmailAllowed } from '@/services/auth/googleAuth';
import { AuthProvider } from '@/state/AuthContext';
import { SettingsProvider } from '@/state/SettingsContext';

describe('Autenticação Google & Allowlist', () => {
  it('valida e-mail autorizado sem diferenciar maiúsculas ou espaços', () => {
    expect(isEmailAllowed('Pedro.Gioia01@Gmail.com ', 'pedro.gioia01@gmail.com')).toBe(true);
    expect(isEmailAllowed('invasor@gmail.com', 'pedro.gioia01@gmail.com')).toBe(false);
    expect(isEmailAllowed(undefined, 'pedro.gioia01@gmail.com')).toBe(false);
  });

  it('exibe tela de login Google com e-mail autorizado e aviso de configuração quando sem Client ID', () => {
    render(
      <SettingsProvider>
        <AuthProvider>
          <LoginGate />
        </AuthProvider>
      </SettingsProvider>,
    );

    expect(screen.getByRole('heading', { name: 'Minhas Finanças Pro' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entrar com Google' })).toBeDisabled();
    expect(screen.getByText('pedro.gioia01@gmail.com')).toBeInTheDocument();
  });
});
