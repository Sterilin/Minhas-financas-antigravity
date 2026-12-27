import { useState, type FormEvent } from 'react';
import {
  Check,
  Monitor,
  Moon,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { APP_VERSION, SCHEMA_COUNT } from '@/config/appConfig';
import { AccountsManager } from '@/features/settings/AccountsManager';
import {
  GLASS_PRESET_LABELS,
  formatFiscalPeriodLabel,
} from '@/services/theme/glassTokens';
import { useAuth } from '@/state/AuthContext';
import { useSettings } from '@/state/SettingsContext';
import type { GlassPreset, ThemeMode } from '@/types/schemas';
import './SettingsPage.css';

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
    addFixedCostCategory,
    removeFixedCostCategory,
    addIgnorePattern,
    removeIgnorePattern,
    addEssentialCategory,
    removeEssentialCategory,
    addInvestmentContributionPattern,
    removeInvestmentContributionPattern,
    addInvestmentRedemptionPattern,
    removeInvestmentRedemptionPattern,
    resetSettings,
  } = useSettings();
  const { user, isDevPreview } = useAuth();

  const [newFixedCat, setNewFixedCat] = useState('');
  const [newEssentialCat, setNewEssentialCat] = useState('');
  const [newContribPat, setNewContribPat] = useState('');
  const [newRedempPat, setNewRedempPat] = useState('');
  const [newIgnore, setNewIgnore] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const handleAddFixedCat = (event: FormEvent) => {
    event.preventDefault();
    if (!newFixedCat.trim()) return;
    addFixedCostCategory(newFixedCat);
    setNewFixedCat('');
  };

  const handleAddEssentialCat = (event: FormEvent) => {
    event.preventDefault();
    if (!newEssentialCat.trim()) return;
    addEssentialCategory(newEssentialCat);
    setNewEssentialCat('');
  };

  const handleAddContribPat = (event: FormEvent) => {
    event.preventDefault();
    if (!newContribPat.trim()) return;
    addInvestmentContributionPattern(newContribPat);
    setNewContribPat('');
  };

  const handleAddRedempPat = (event: FormEvent) => {
    event.preventDefault();
    if (!newRedempPat.trim()) return;
    addInvestmentRedemptionPattern(newRedempPat);
    setNewRedempPat('');
  };

  const handleAddIgnore = (event: FormEvent) => {
    event.preventDefault();
    if (!newIgnore.trim()) return;
    addIgnorePattern(newIgnore);
    setNewIgnore('');
  };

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
            Personalize o tema, ajuste o efeito <strong>Apple Liquid Glass</strong> (igual ao
            controle de transparência do iPhone) e defina suas regras financeiras e pastas do Drive.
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

      <div className="settings-grid">
        {/* Card 1: Aparência & Liquid Glass */}
        <section
          className="glass-card settings-card settings-card-full"
          aria-labelledby="settings-appearance-title"
        >
          <div className="settings-card-head">
            <div>
              <h2 id="settings-appearance-title" className="section-heading">
                Aparência & Liquid Glass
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

        {/* Card 2: Regras Financeiras */}
        <section className="glass-card settings-card" aria-labelledby="settings-rules-title">
          <div>
            <h2 id="settings-rules-title" className="section-heading">
              Regras Financeiras
            </h2>
            <p className="section-caption">
              Configuração herdada do protótipo, agora editável sem mexer em código ou planilha.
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
              da fatura Santander.
            </span>
          </div>

          <div className="settings-field">
            <span className="settings-label">Escopo padrão de Pareto & Clima Diário</span>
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

          <div className="settings-field">
            <span className="settings-label">Categorias de Custo Fixo</span>
            <form className="chip-form" onSubmit={handleAddFixedCat}>
              <input
                id="input-fixed-category"
                type="text"
                value={newFixedCat}
                onChange={(event) => setNewFixedCat(event.target.value)}
                placeholder="Ex.: Academia, Seguro..."
                className="glass-input"
              />
              <button type="submit" className="glass-button" aria-label="Adicionar custo fixo">
                <Plus size={15} />
              </button>
            </form>
            <div className="chip-list">
              {settings.fixedCostCategories.map((cat) => (
                <span key={cat} className="chip-item">
                  {cat}
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`Remover ${cat}`}
                    onClick={() => removeFixedCostCategory(cat)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="settings-field">
            <span className="settings-label">Padrões Ignorados (evitam contagem dupla)</span>
            <form className="chip-form" onSubmit={handleAddIgnore}>
              <input
                id="input-ignore-pattern"
                type="text"
                value={newIgnore}
                onChange={(event) => setNewIgnore(event.target.value)}
                placeholder="Ex.: transferencia interna"
                className="glass-input"
              />
              <button type="submit" className="glass-button" aria-label="Adicionar padrão ignorado">
                <Plus size={15} />
              </button>
            </form>
            <div className="chip-list">
              {settings.ignorePatterns.map((pattern) => (
                <span key={pattern} className="chip-item">
                  {pattern}
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`Remover ${pattern}`}
                    onClick={() => removeIgnorePattern(pattern)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="settings-field">
            <span className="settings-label">Categorias Essenciais (Regra de Alocação 50/20/30)</span>
            <form className="chip-form" onSubmit={handleAddEssentialCat}>
              <input
                id="input-essential-category"
                type="text"
                value={newEssentialCat}
                onChange={(event) => setNewEssentialCat(event.target.value)}
                placeholder="Ex.: Mercado, Saúde, Educação..."
                className="glass-input"
              />
              <button type="submit" className="glass-button" aria-label="Adicionar categoria essencial">
                <Plus size={15} />
              </button>
            </form>
            <span className="settings-help">
              Separada de Custos Fixos: define o bloco <strong>Essenciais</strong> em Resumo e Relatórios.
            </span>
            <div className="chip-list">
              {(settings.essentialCategories ?? []).map((cat) => (
                <span key={cat} className="chip-item">
                  {cat}
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`Remover essencial ${cat}`}
                    onClick={() => removeEssentialCategory(cat)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="settings-field">
            <span className="settings-label">Padrões de Aporte Privado (Poupança / Corretora)</span>
            <form className="chip-form" onSubmit={handleAddContribPat}>
              <input
                id="input-contrib-pattern"
                type="text"
                value={newContribPat}
                onChange={(event) => setNewContribPat(event.target.value)}
                placeholder="Ex.: tesouro, corretora, cdb..."
                className="glass-input"
              />
              <button type="submit" className="glass-button" aria-label="Adicionar padrão de aporte">
                <Plus size={15} />
              </button>
            </form>
            <span className="settings-help">
              Aplicações automáticas da conta (<code>invest fac</code>, <code>invest.fac</code>,{' '}
              <code>resgate inv fac</code>) continuam sempre ignoradas para não gerar ruído.
            </span>
            <div className="chip-list">
              {(settings.investmentContributionPatterns ?? []).map((pat) => (
                <span key={pat} className="chip-item">
                  {pat}
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`Remover aporte ${pat}`}
                    onClick={() => removeInvestmentContributionPattern(pat)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="settings-field">
            <span className="settings-label">Padrões de Resgate (Poupança / Corretora)</span>
            <form className="chip-form" onSubmit={handleAddRedempPat}>
              <input
                id="input-redemp-pattern"
                type="text"
                value={newRedempPat}
                onChange={(event) => setNewRedempPat(event.target.value)}
                placeholder="Ex.: resgate cdb, resgate tesouro..."
                className="glass-input"
              />
              <button type="submit" className="glass-button" aria-label="Adicionar padrão de resgate">
                <Plus size={15} />
              </button>
            </form>
            <div className="chip-list">
              {(settings.investmentRedemptionPatterns ?? []).map((pat) => (
                <span key={pat} className="chip-item">
                  {pat}
                  <button
                    type="button"
                    className="chip-remove"
                    aria-label={`Remover resgate ${pat}`}
                    onClick={() => removeInvestmentRedemptionPattern(pat)}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Card 3: Segurança & Google Drive */}
        <section className="glass-card settings-card" aria-labelledby="settings-drive-title">
          <div>
            <h2 id="settings-drive-title" className="section-heading">
              Segurança & Google Drive
            </h2>
            <p className="section-caption">
              IDs das suas 3 pastas onde o app lê e salva os PDFs automaticamente.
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
              Guarda o arquivo <code>minhas-financas-sync.json</code> com suas contas, preferências,
              regras, metas e ajustes manuais.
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
              Nome exato da planilha privada dentro da pasta de backup usada para trazer o histórico
              de 2019–2025 sem sobrepor os extratos de 2026.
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
              <span className="meta-mono">v0.10.0 (Planejamento Casa Própria)</span>
            </div>
          </div>
        </section>

        <AccountsManager />
      </div>
    </div>
  );
}
