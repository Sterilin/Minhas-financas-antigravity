import { useState } from 'react';
import {
  Check,
  Landmark,
  Monitor,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sun,
  Tags,
} from 'lucide-react';
import { APP_VERSION, SCHEMA_COUNT } from '@/config/appConfig';
import { AccountsManager } from '@/features/settings/AccountsManager';
import { CategoriesManager } from '@/features/settings/CategoriesManager';
import {
  GLASS_PRESET_LABELS,
  formatFiscalPeriodLabel,
} from '@/services/theme/glassTokens';
import { useAuth } from '@/state/AuthContext';
import { useSettings } from '@/state/SettingsContext';
import type { GlassPreset, ThemeMode } from '@/types/schemas';
import './SettingsPage.css';

type SettingsTab = 'general' | 'categories' | 'accounts' | 'drive';

const GLASS_PRESETS: GlassPreset[] = ['frosted', 'subtle', 'balanced', 'liquid'];

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
];

export function SettingsPage() {
  const {
    settings,
    setTheme,
    setGlassPreset,
    setGlassIntensity,
    togglePrivacyMode,
    setFiscalStartDay,
    setCardFiscalBasis,
    setParetoScope,
    setSyncFolderName,
    setLegacySheetName,
    resetSettings,
  } = useSettings();
  const { user, isDevPreview } = useAuth();

  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    try {
      const preset = window.sessionStorage.getItem('mf_settings_tab');
      if (
        preset === 'general' ||
        preset === 'categories' ||
        preset === 'accounts' ||
        preset === 'drive'
      ) {
        window.sessionStorage.removeItem('mf_settings_tab');
        return preset;
      }
    } catch {
      // ignora erro de sessionStorage
    }
    return 'general';
  });
  const [savedNotice, setSavedNotice] = useState(false);

  const handleReset = () => {
    resetSettings();
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  const fiscalExample = formatFiscalPeriodLabel(new Date(), settings.fiscalStartDay);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="glass-pill glass-pill-income" style={{ marginBottom: 12 }}>
            Ativo na v{APP_VERSION}
          </span>
          <h1 className="page-title">Configurações</h1>
          <p className="page-subtitle">
            Personalize o tema <strong>Apple Liquid Glass</strong>, organize grupos e cores únicas
            das suas categorias, gerencie contas/cartões e ajuste o Google Drive.
          </p>
        </div>

        <button
          id="btn-reset-settings"
          type="button"
          className="glass-button"
          onClick={handleReset}
        >
          {savedNotice ? <Check size={15} /> : <RotateCcw size={15} />}
          <span>{savedNotice ? 'Padrões restaurados' : 'Restaurar Padrões'}</span>
        </button>
      </header>

      {/* Navegação em 4 abas */}
      <div className="settings-tabs-bar">
        <div
          className="settings-tabs-segmented"
          role="tablist"
          aria-label="Seções de Configurações"
        >
          <button
            id="settings-tab-general"
            type="button"
            role="tab"
            aria-selected={activeTab === 'general'}
            className="settings-tab-btn"
            onClick={() => setActiveTab('general')}
          >
            <Sliders size={14} />
            <span>Geral &amp; Aparência</span>
          </button>
          <button
            id="settings-tab-categories"
            type="button"
            role="tab"
            aria-selected={activeTab === 'categories'}
            className="settings-tab-btn"
            onClick={() => setActiveTab('categories')}
          >
            <Tags size={14} />
            <span>Categorias &amp; Regras</span>
          </button>
          <button
            id="settings-tab-accounts"
            type="button"
            role="tab"
            aria-selected={activeTab === 'accounts'}
            className="settings-tab-btn"
            onClick={() => setActiveTab('accounts')}
          >
            <Landmark size={14} />
            <span>Contas &amp; Cartões</span>
          </button>
          <button
            id="settings-tab-drive"
            type="button"
            role="tab"
            aria-selected={activeTab === 'drive'}
            className="settings-tab-btn"
            onClick={() => setActiveTab('drive')}
          >
            <ShieldCheck size={14} />
            <span>Drive &amp; Segurança</span>
          </button>
        </div>
      </div>

      {/* Aba 1: Geral & Aparência */}
      {activeTab === 'general' && (
        <div className="settings-grid">
          <section
            className="glass-card settings-card settings-card-full"
            aria-labelledby="settings-appearance-title"
          >
            <div className="settings-card-head">
              <div>
                <h2 id="settings-appearance-title" className="section-heading">
                  Aparência &amp; Liquid Glass
                </h2>
                <p className="section-caption">
                  Modo claro branco/gelo, modo escuro preto profundo (estilo Antigravity) e controle
                  de opacidade do vidro.
                </p>
              </div>
              <span className="glass-pill tabular-nums" id="glass-intensity-badge">
                {settings.glassIntensity}% · {GLASS_PRESET_LABELS[settings.glassPreset].label}
              </span>
            </div>

            <div className="settings-field">
              <span className="settings-label">Tema</span>
              <div className="segmented-control" role="group" aria-label="Escolha o tema">
                {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    id={`theme-opt-${value}`}
                    type="button"
                    className="segmented-btn"
                    aria-pressed={settings.theme === value}
                    onClick={() => setTheme(value)}
                  >
                    <Icon size={14} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-field">
              <span className="settings-label">Estilo do vidro (estilo iPhone)</span>
              <div className="glass-preset-grid" role="group" aria-label="Presets de vidro">
                {GLASS_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    id={`glass-preset-${preset}`}
                    type="button"
                    className="preset-btn"
                    aria-pressed={settings.glassPreset === preset}
                    onClick={() => setGlassPreset(preset)}
                  >
                    <span className="preset-btn-title">{GLASS_PRESET_LABELS[preset].label}</span>
                    <span className="preset-btn-hint">{GLASS_PRESET_LABELS[preset].hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-field">
              <div className="settings-label-row">
                <label htmlFor="glass-intensity-slider" className="settings-label">
                  Intensidade do Liquid Glass
                </label>
                <span className="settings-help tabular-nums">{settings.glassIntensity}%</span>
              </div>
              <input
                id="glass-intensity-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={settings.glassIntensity}
                onChange={(event) => setGlassIntensity(Number(event.target.value))}
                className="glass-slider"
              />
              <div className="slider-scale">
                <span>Fosco (0%)</span>
                <span>Equilibrado (68%)</span>
                <span>Vidro Intenso (100%)</span>
              </div>
            </div>

            <div className="glass-preview-stage" aria-label="Prévia ao vivo do efeito de vidro">
              <div className="glass-preview-pill glass-surface">
                <div>
                  <div className="glass-preview-label">Prévia ao vivo · Saldo exemplo</div>
                  <div className="glass-preview-value tabular-nums privacy-value">R$ 12.450,00</div>
                </div>
                <span className="glass-pill glass-pill-income">+14,2%</span>
              </div>
            </div>

            <div className="toggle-row">
              <div>
                <div className="settings-label">Modo Privacidade</div>
                <div className="settings-help">
                  Borra todos os valores monetários da tela quando você estiver em público.
                </div>
              </div>
              <button
                id="settings-privacy-switch"
                type="button"
                role="switch"
                aria-checked={settings.privacyMode}
                aria-label="Alternar modo privacidade"
                className="switch-btn"
                onClick={togglePrivacyMode}
              >
                <span className="switch-thumb" />
              </button>
            </div>
          </section>

          <section
            className="glass-card settings-card settings-card-full"
            aria-labelledby="settings-rules-title"
          >
            <div>
              <h2 id="settings-rules-title" className="section-heading">
                Mês Fiscal &amp; Escopo Padrão
              </h2>
              <p className="section-caption">
                Define o fechamento do seu ciclo mensal e qual escopo abre por padrão no Resumo.
              </p>
            </div>

            <div className="settings-field">
              <label htmlFor="fiscal-start-day" className="settings-label">
                Dia de início do mês fiscal
              </label>
              <div className="fiscal-stepper">
                <input
                  id="fiscal-start-day"
                  type="number"
                  min={1}
                  max={28}
                  value={settings.fiscalStartDay}
                  onChange={(event) => setFiscalStartDay(Number(event.target.value))}
                  className="glass-input fiscal-input tabular-nums"
                />
                <span className="settings-help">
                  Período vigente: <strong>{fiscalExample}</strong>
                </span>
              </div>
            </div>

            <div className="settings-field">
              <span className="settings-label">Contabilização do Cartão no Mês Fiscal</span>
              <div
                className="segmented-control segmented-control-2"
                role="group"
                aria-label="Contabilização do cartão"
              >
                <button
                  id="card-basis-invoice"
                  type="button"
                  className="segmented-btn"
                  aria-pressed={settings.cardFiscalBasis === 'invoice_month'}
                  onClick={() => setCardFiscalBasis('invoice_month')}
                >
                  Mês da Fatura
                </button>
                <button
                  id="card-basis-purchase"
                  type="button"
                  className="segmented-btn"
                  aria-pressed={settings.cardFiscalBasis === 'purchase_date'}
                  onClick={() => setCardFiscalBasis('purchase_date')}
                >
                  Data da Compra
                </button>
              </div>
              <span className="settings-help">
                Em <strong>Mês da Fatura</strong>, o total do site bate centavo por centavo com o PDF
                da fatura do cartão.
              </span>
            </div>

            <div className="settings-field">
              <span className="settings-label">Escopo padrão de Raízes, Pareto &amp; Clima Diário</span>
              <div
                className="segmented-control segmented-control-2"
                role="group"
                aria-label="Escopo do Pareto"
              >
                <button
                  id="pareto-scope-card"
                  type="button"
                  className="segmented-btn"
                  aria-pressed={settings.paretoScope === 'card'}
                  onClick={() => setParetoScope('card')}
                >
                  Somente Cartão
                </button>
                <button
                  id="pareto-scope-all"
                  type="button"
                  className="segmented-btn"
                  aria-pressed={settings.paretoScope === 'all'}
                  onClick={() => setParetoScope('all')}
                >
                  Cartão + Conta
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Aba 2: Categorias & Regras (useFinanceData vive exclusivamente dentro de CategoriesManager) */}
      {activeTab === 'categories' && <CategoriesManager />}

      {/* Aba 3: Contas & Cartões */}
      {activeTab === 'accounts' && (
        <div className="settings-grid">
          <AccountsManager />
        </div>
      )}

      {/* Aba 4: Drive & Segurança */}
      {activeTab === 'drive' && (
        <div className="settings-grid">
          <section
            className="glass-card settings-card settings-card-full"
            aria-labelledby="settings-drive-title"
          >
            <div>
              <h2 id="settings-drive-title" className="section-heading">
                Segurança &amp; Google Drive
              </h2>
              <p className="section-caption">
                Controle da conta autorizada e nomes das pastas privadas onde o app sincroniza
                seus dados.
              </p>
            </div>

            <div className="toggle-row">
              <div>
                <div className="settings-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ShieldCheck size={15} />
                  <span>{user?.email ?? settings.allowedEmail}</span>
                </div>
                <div className="settings-help">
                  {import.meta.env.DEV && isDevPreview
                    ? 'Sessão em Pré-visualização Local (bloqueada em produção).'
                    : 'Autenticado via Google OAuth 2.0 (token somente em memória).'}
                </div>
              </div>
              <span
                className={`glass-pill ${
                  import.meta.env.DEV && isDevPreview ? 'glass-pill-warning' : 'glass-pill-income'
                }`}
              >
                {import.meta.env.DEV && isDevPreview ? 'Modo DEV' : 'Protegido'}
              </span>
            </div>

            <div className="settings-field">
              <label htmlFor="drive-sync-folder-name" className="settings-label">
                Pasta de Backup no Drive (sincronização PC ↔ celular)
              </label>
              <input
                id="drive-sync-folder-name"
                type="text"
                value={settings.syncFolderName}
                onChange={(event) => setSyncFolderName(event.target.value)}
                className="glass-input"
              />
              <span className="settings-help">
                Guarda o arquivo <code>minhas-financas-sync.json</code> com suas contas,
                preferências, grupos/cores de categorias, regras, metas e ajustes manuais.
              </span>
            </div>

            <div className="settings-field">
              <label htmlFor="drive-legacy-sheet-name" className="settings-label">
                Planilha Histórico Legado (Drive)
              </label>
              <input
                id="drive-legacy-sheet-name"
                type="text"
                value={settings.legacySheetName}
                onChange={(event) => setLegacySheetName(event.target.value)}
                className="glass-input"
              />
              <span className="settings-help">
                Nome exato da planilha privada dentro da pasta de backup usada para trazer o
                histórico de 2019–2025 sem sobrepor os extratos de 2026.
              </span>
            </div>

            <div>
              <div className="meta-row">
                <span className="section-caption">Versão atual</span>
                <span className="meta-mono">v{APP_VERSION}</span>
              </div>
              <div className="meta-row">
                <span className="section-caption">Schemas ativos</span>
                <span className="meta-mono">{SCHEMA_COUNT} contratos JSON</span>
              </div>
              <div className="meta-row">
                <span className="section-caption">Próximo marco</span>
                <span className="meta-mono">v1.0.0 (Lançamento Oficial)</span>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
