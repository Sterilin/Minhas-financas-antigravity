import { useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Database,
  Eye,
  EyeOff,
  FileUp,
  History,
  Layers,
  LayoutGrid,
  LogOut,
  Moon,
  MoreHorizontal,
  Settings,
  Sun,
  Target,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/state/AuthContext';
import { useSettings } from '@/state/SettingsContext';
import type { ModuleId } from '@/types/schemas';
import './FloatingDock.css';

interface NavItem {
  id: ModuleId;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}

const DESKTOP_PRIMARY_ITEMS: NavItem[] = [
  { id: 'summary', label: 'Resumo', shortLabel: 'Resumo', icon: LayoutGrid },
  { id: 'reports', label: 'Relatórios', shortLabel: 'Relat.', icon: BarChart3 },
  { id: 'compare', label: 'Comparativo', shortLabel: 'Comp.', icon: ArrowLeftRight },
  { id: 'installments', label: 'Parcelas', shortLabel: 'Parc.', icon: Layers },
  { id: 'goals', label: 'Metas', shortLabel: 'Metas', icon: Target },
  { id: 'data', label: 'Dados', shortLabel: 'Dados', icon: Database },
  { id: 'upload', label: 'Extratos', shortLabel: 'Extratos', icon: FileUp },
];

const MOBILE_PRIMARY_ITEMS: NavItem[] = [
  { id: 'summary', label: 'Resumo', shortLabel: 'Resumo', icon: LayoutGrid },
  { id: 'reports', label: 'Relatórios', shortLabel: 'Relat.', icon: BarChart3 },
  { id: 'upload', label: 'Extratos', shortLabel: 'Extratos', icon: FileUp },
  { id: 'goals', label: 'Metas', shortLabel: 'Metas', icon: Target },
];

const MOBILE_MORE_ITEMS: NavItem[] = [
  { id: 'compare', label: 'Comparativo', shortLabel: 'Comp.', icon: ArrowLeftRight },
  { id: 'installments', label: 'Parcelas', shortLabel: 'Parc.', icon: Layers },
  { id: 'data', label: 'Dados & Auditoria', shortLabel: 'Dados', icon: Database },
];

interface FloatingDockProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onOpenVersionHistory?: () => void;
}

export function FloatingDock({
  activeModule,
  onSelectModule,
  onOpenVersionHistory,
}: FloatingDockProps) {
  const { settings, resolvedTheme, togglePrivacyMode, toggleQuickTheme } = useSettings();
  const { isDevPreview, signOut } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);

  const handleSelect = (id: ModuleId) => {
    onSelectModule(id);
    setMoreOpen(false);
  };

  const isMoreActive = MOBILE_MORE_ITEMS.some((item) => item.id === activeModule);

  return (
    <>
      {/* Desktop: Barra flutuante Liquid Glass no topo */}
      <div className="desktop-dock-wrapper">
        <header className="desktop-dock glass-dock">
          <button
            id="brand-home-btn"
            type="button"
            className="dock-brand"
            onClick={() => handleSelect('summary')}
            aria-label="Ir para Resumo"
          >
            <span className="dock-brand-mark" aria-hidden="true">
              <Wallet size={16} strokeWidth={2.2} />
            </span>
            <span className="dock-brand-text">Minhas Finanças</span>
          </button>

          <nav className="dock-nav" aria-label="Navegação principal">
            {DESKTOP_PRIMARY_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                id={`nav-desktop-${id}`}
                type="button"
                className="dock-nav-btn"
                aria-current={activeModule === id ? 'page' : undefined}
                onClick={() => handleSelect(id)}
              >
                <Icon size={15} strokeWidth={1.9} />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div className="dock-utilities">
            {isDevPreview && <span className="dock-dev-badge">DEV</span>}
            {onOpenVersionHistory && (
              <button
                id="btn-version-history"
                type="button"
                className="glass-icon-btn"
                aria-label="Histórico de versões"
                title="Histórico de versões"
                onClick={onOpenVersionHistory}
              >
                <History size={16} />
              </button>
            )}
            <button
              id="btn-toggle-privacy"
              type="button"
              className="glass-icon-btn"
              aria-pressed={settings.privacyMode}
              aria-label={settings.privacyMode ? 'Mostrar valores' : 'Ocultar valores'}
              title={settings.privacyMode ? 'Mostrar valores' : 'Modo privacidade'}
              onClick={togglePrivacyMode}
            >
              {settings.privacyMode ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            <button
              id="btn-toggle-theme"
              type="button"
              className="glass-icon-btn"
              aria-label={resolvedTheme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
              title={resolvedTheme === 'dark' ? 'Modo claro' : 'Modo escuro'}
              onClick={toggleQuickTheme}
            >
              {resolvedTheme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button
              id="nav-desktop-settings"
              type="button"
              className="glass-icon-btn"
              aria-pressed={activeModule === 'settings'}
              aria-current={activeModule === 'settings' ? 'page' : undefined}
              aria-label="Configurações"
              title="Configurações"
              onClick={() => handleSelect('settings')}
            >
              <Settings size={16} />
            </button>
            <button
              id="btn-sign-out"
              type="button"
              className="glass-icon-btn"
              aria-label="Sair"
              title="Sair"
              onClick={signOut}
            >
              <LogOut size={16} />
            </button>
          </div>
        </header>
      </div>

      {/* Mobile: Cabeçalho compacto no topo */}
      <header className="mobile-header">
        <button
          id="mobile-brand-home-btn"
          type="button"
          className="dock-brand"
          onClick={() => handleSelect('summary')}
          aria-label="Ir para Resumo"
        >
          <span className="dock-brand-mark" aria-hidden="true">
            <Wallet size={15} strokeWidth={2.2} />
          </span>
          <span className="dock-brand-text">Minhas Finanças</span>
        </button>

        <div className="mobile-header-actions glass-dock">
          {isDevPreview && <span className="dock-dev-badge">DEV</span>}
          {onOpenVersionHistory && (
            <button
              id="mobile-btn-version-history"
              type="button"
              className="glass-icon-btn"
              aria-label="Histórico de versões"
              title="Histórico de versões"
              onClick={onOpenVersionHistory}
            >
              <History size={15} />
            </button>
          )}
          <button
            id="mobile-btn-privacy"
            type="button"
            className="glass-icon-btn"
            aria-pressed={settings.privacyMode}
            aria-label={settings.privacyMode ? 'Mostrar valores' : 'Ocultar valores'}
            onClick={togglePrivacyMode}
          >
            {settings.privacyMode ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
          <button
            id="mobile-btn-theme"
            type="button"
            className="glass-icon-btn"
            aria-label={resolvedTheme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
            onClick={toggleQuickTheme}
          >
            {resolvedTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button
            id="mobile-nav-settings"
            type="button"
            className="glass-icon-btn"
            aria-pressed={activeModule === 'settings'}
            aria-label="Configurações"
            onClick={() => handleSelect('settings')}
          >
            <Settings size={15} />
          </button>
          <button
            id="mobile-btn-sign-out"
            type="button"
            className="glass-icon-btn"
            aria-label="Sair"
            onClick={signOut}
          >
            <LogOut size={15} />
          </button>
        </div>
      </header>

      {/* Mobile: Dock flutuante Liquid Glass na base */}
      <div className="mobile-dock-container">
        {moreOpen && (
          <nav
            id="mobile-more-popover"
            className="mobile-more-menu glass-surface"
            aria-label="Mais páginas"
          >
            {MOBILE_MORE_ITEMS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                id={`mobile-nav-${id}`}
                type="button"
                className="mobile-more-item"
                aria-current={activeModule === id ? 'page' : undefined}
                onClick={() => handleSelect(id)}
              >
                <Icon size={16} />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        )}

        <nav className="mobile-dock glass-dock" aria-label="Navegação inferior">
          {MOBILE_PRIMARY_ITEMS.map(({ id, shortLabel, icon: Icon }) => (
            <button
              key={id}
              id={`mobile-dock-${id}`}
              type="button"
              className="mobile-dock-btn"
              aria-current={activeModule === id ? 'page' : undefined}
              onClick={() => handleSelect(id)}
            >
              <Icon size={18} strokeWidth={1.9} />
              <span>{shortLabel}</span>
            </button>
          ))}
          <button
            id="mobile-dock-more"
            type="button"
            className="mobile-dock-btn"
            aria-expanded={moreOpen}
            aria-controls="mobile-more-popover"
            aria-current={!moreOpen && isMoreActive ? 'page' : undefined}
            onClick={() => setMoreOpen((prev) => !prev)}
          >
            <MoreHorizontal size={18} strokeWidth={1.9} />
            <span>Mais</span>
          </button>
        </nav>
      </div>
    </>
  );
}
