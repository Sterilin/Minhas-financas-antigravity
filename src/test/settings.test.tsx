import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { SETTINGS_STORAGE_KEY } from '@/config/appConfig';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { AuthProvider } from '@/state/AuthContext';
import { FinanceDataProvider } from '@/state/FinanceDataContext';
import { SettingsProvider } from '@/state/SettingsContext';

function renderSettings() {
  return render(
    <SettingsProvider>
      <AuthProvider>
        <SettingsPage />
      </AuthProvider>
    </SettingsProvider>,
  );
}

describe('SettingsPage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('atualiza tema, modo Fosco, privacidade e dia fiscal com persistência local', () => {
    renderSettings();

    // Troca para modo escuro (preto Antigravity)
    fireEvent.click(screen.getByRole('button', { name: 'Escuro' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    // Troca para modo Fosco (estilo iPhone)
    fireEvent.click(screen.getByRole('button', { name: /Fosco/i }));
    expect(document.documentElement.getAttribute('data-glass-preset')).toBe('frosted');
    expect(document.documentElement.style.getPropertyValue('--glass-blur')).toBe('0px');

    // Ativa privacidade
    fireEvent.click(screen.getByRole('switch', { name: 'Alternar modo privacidade' }));
    expect(document.documentElement.getAttribute('data-privacy')).toBe('true');

    // Altera dia fiscal
    const fiscalInput = screen.getByLabelText('Dia de início do mês fiscal');
    fireEvent.change(fiscalInput, { target: { value: '20' } });

    const persisted = JSON.parse(
      window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}',
    ) as {
      theme?: string;
      glassPreset?: string;
      glassIntensity?: number;
      privacyMode?: boolean;
      fiscalStartDay?: number;
    };

    expect(persisted.theme).toBe('dark');
    expect(persisted.glassPreset).toBe('frosted');
    expect(persisted.glassIntensity).toBe(0);
    expect(persisted.privacyMode).toBe(true);
    expect(persisted.fiscalStartDay).toBe(20);
  });

  it('exibe as 4 abas e abre Categorias & Regras com grupos e botão Nova Categoria', () => {
    render(
      <SettingsProvider>
        <AuthProvider>
          <FinanceDataProvider>
            <SettingsPage />
          </FinanceDataProvider>
        </AuthProvider>
      </SettingsProvider>,
    );

    expect(screen.getByRole('tab', { name: /Geral & Aparência/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Categorias & Regras/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Contas & Cartões/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Drive & Segurança/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Categorias & Regras/i }));
    expect(screen.getByRole('button', { name: /Nova Categoria/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Novo Grupo/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Gastronomia & Lazer' })).toBeInTheDocument();
  });
});
