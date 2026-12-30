import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LoginGate } from '@/components/auth/LoginGate';
import { HelpTip } from '@/components/ui/HelpTip';
import { VersionHistoryModal } from '@/components/ui/VersionHistoryModal';
import { APP_VERSION } from '@/config/appConfig';
import { RELEASE_NOTES } from '@/config/releaseNotes';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { AuthProvider } from '@/state/AuthContext';
import { FinanceDataProvider } from '@/state/FinanceDataContext';
import { SettingsProvider } from '@/state/SettingsContext';

describe('VersionHistoryModal', () => {
  it('abre com a versão atual expandida, permite expandir anteriores e fecha com Escape', () => {
    const onClose = vi.fn();
    render(<VersionHistoryModal open onClose={onClose} />);

    expect(screen.getByRole('dialog', { name: /Histórico de Versões/i })).toBeInTheDocument();
    expect(screen.getByText('Atual')).toBeInTheDocument();

    const currentEntry = RELEASE_NOTES[0];
    const previousEntry = RELEASE_NOTES[1];
    expect(screen.getByText(currentEntry.summary)).toBeInTheDocument();
    expect(screen.queryByText(previousEntry.summary)).not.toBeInTheDocument();

    // Expande uma versão anterior
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`v${previousEntry.version}`) }));
    expect(screen.getByText(previousEntry.summary)).toBeInTheDocument();

    // Alterna expandir todas / recolher anteriores
    fireEvent.click(screen.getByRole('button', { name: 'Expandir todas' }));
    expect(screen.getByText(RELEASE_NOTES[RELEASE_NOTES.length - 1].summary)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Recolher anteriores' }));
    expect(screen.queryByText(previousEntry.summary)).not.toBeInTheDocument();

    // Fecha com Escape
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    // Fecha pelo botão fechar
    fireEvent.click(screen.getByRole('button', { name: 'Fechar histórico de versões' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('HelpTip', () => {
  it('abre popover via Portal ao clicar, não propaga clique ao pai e fecha com Escape ou clique fora', () => {
    const onParentClick = vi.fn();

    render(
      <div onClick={onParentClick}>
        <HelpTip label="Runway">Explicação simples do Runway.</HelpTip>
      </div>,
    );

    const trigger = screen.getByRole('button', { name: 'Ajuda sobre Runway' });
    fireEvent.click(trigger);

    expect(onParentClick).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Explicação simples do Runway.')).toBeInTheDocument();

    // Fecha com Escape
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Reabre e fecha ao clicar fora
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('SettingsPage — Bloco Sobre', () => {
  it('exibe versão atual, botão Ver histórico de versões e remove metadados técnicos', () => {
    render(
      <SettingsProvider>
        <AuthProvider>
          <FinanceDataProvider>
            <SettingsPage />
          </FinanceDataProvider>
        </AuthProvider>
      </SettingsProvider>,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Drive & Segurança/i }));

    expect(screen.getByText(`v${APP_VERSION}`)).toBeInTheDocument();
    expect(screen.queryByText(/Schemas ativos/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Próximo marco/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Ver histórico de versões/i }));
    expect(screen.getByRole('dialog', { name: /Histórico de Versões/i })).toBeInTheDocument();
  });
});

describe('LoginGate — Copy limpa e privacidade', () => {
  it('exibe a versão no rodapé sem expor e-mail autorizado, repositório ou variável de ambiente', () => {
    const { container } = render(
      <SettingsProvider>
        <AuthProvider>
          <LoginGate />
        </AuthProvider>
      </SettingsProvider>,
    );

    const text = container.textContent ?? '';
    expect(text).toContain('Versão');
    expect(text).toContain(`v${APP_VERSION}`);
    expect(text).not.toMatch(/Conta autorizada/i);
    expect(text).not.toContain('@');
    expect(text).not.toMatch(/repositório/i);
    expect(text).not.toContain('VITE_GOOGLE_CLIENT_ID');
    expect(text).not.toContain('docs/GOOGLE_OAUTH_SETUP.md');
  });
});
