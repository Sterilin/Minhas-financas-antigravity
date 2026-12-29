import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Droplets,
  FileUp,
  Home,
  PiggyBank,
  Sparkles,
  X,
} from 'lucide-react';
import { HelpTip } from '@/components/ui/HelpTip';
import { MONTHS_FULL_PT, MONTHS_SHORT_PT } from '@/config/appConfig';
import { ConsumptionRootsChart, type RootsViewMode } from '@/features/summary/ConsumptionRootsChart';
import {
  ensureAccountsFromSettings,
  getAccountDotCssVar,
  getAccountLabel,
  isCreditCardTx,
  resolveTransactionAccountId,
} from '@/services/accounts/accountRegistry';
import {
  computePeriodAllocation,
  getEffectiveAllocationConfig,
} from '@/services/analytics/allocationStats';
import {
  ensureCategoryDefinitions,
  ensureCategoryGroups,
  getCategoryColor,
  getGroupColor,
} from '@/services/analytics/categoryColors';
import {
  computeDashboardStats,
  getAvailablePeriods,
  getLatestPeriod,
} from '@/services/analytics/dashboardStats';
import { computeRunwayStats } from '@/services/analytics/goalStats';
import { computeHomePhasesProgress } from '@/services/analytics/homePlanStats';
import { computePortfolioSummary } from '@/services/analytics/portfolioStats';
import {
  PAYMENT_METHOD_LABELS,
  detectPaymentMethod,
} from '@/services/categorizer/categorizer';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type { ModuleId, ParetoScope, PaymentMethod } from '@/types/schemas';
import '@/features/reports/AllocationAndBudgetTab.css';
import './SummaryPage.css';

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

function formatDatePt(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

interface SummaryPageProps {
  onNavigate: (id: ModuleId) => void;
}

export function SummaryPage({ onNavigate }: SummaryPageProps) {
  const { settings, resolvedTheme } = useSettings();
  const {
    transactions,
    portfolio,
    homePlan,
    pdfFileCount,
    legacyFileCount,
    loadDevSampleData,
  } = useFinanceData();

  const portfolioSummary = useMemo(
    () => computePortfolioSummary(portfolio),
    [portfolio],
  );

  const activeHomeScenario = useMemo(() => {
    const actives = homePlan.scenarios.filter((s) => !s.deletedAt);
    return actives.find((s) => s.id === homePlan.activeScenarioId) ?? actives[0] ?? null;
  }, [homePlan]);

  const activeHomeProgress = useMemo(() => {
    if (!activeHomeScenario) return null;
    const runway = computeRunwayStats(
      transactions,
      settings,
      'lifestyle',
      portfolioSummary.liquidD0Total,
    );
    return computeHomePhasesProgress(
      activeHomeScenario,
      portfolioSummary.bucketTotals.housing ?? 0,
      runway.monthlyBurn,
    );
  }, [activeHomeScenario, transactions, settings, portfolioSummary]);

  const availablePeriods = useMemo(() => getAvailablePeriods(transactions), [transactions]);
  const latestPeriod = useMemo(() => getLatestPeriod(transactions), [transactions]);

  const categoryGroups = useMemo(() => ensureCategoryGroups(settings), [settings]);
  const categoryDefinitions = useMemo(() => ensureCategoryDefinitions(settings), [settings]);
  const accounts = useMemo(() => ensureAccountsFromSettings(settings), [settings]);

  const [selectedPeriod, setSelectedPeriod] = useState(latestPeriod);
  const [scope, setScope] = useState<ParetoScope>(settings.paretoScope);
  const [rootsViewMode, setRootsViewMode] = useState<RootsViewMode>('category');
  const [paretoViewMode, setParetoViewMode] = useState<RootsViewMode>('category');
  const [rootsMethodFilter, setRootsMethodFilter] = useState<PaymentMethod | 'all'>('all');
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [userPickedPeriod, setUserPickedPeriod] = useState(false);

  // Quando chegam os primeiros dados (ex.: após sync ou cache IndexedDB), posiciona no mês mais recente
  useEffect(() => {
    if (!userPickedPeriod && availablePeriods.length > 0) {
      setSelectedPeriod(latestPeriod);
    }
  }, [availablePeriods.length, latestPeriod, userPickedPeriod]);

  // Limpa dia selecionado ao trocar mês ou escopo
  useEffect(() => {
    setSelectedDay(null);
  }, [selectedPeriod.year, selectedPeriod.month, scope]);

  // Reseta filtro de método se trocar de escopo (ex.: para Somente Cartão)
  useEffect(() => {
    if (scope === 'card' && rootsMethodFilter !== 'all' && rootsMethodFilter !== 'card') {
      setRootsMethodFilter('all');
    }
  }, [scope, rootsMethodFilter]);

  const stats = useMemo(
    () =>
      computeDashboardStats({
        transactions,
        settings,
        year: selectedPeriod.year,
        month: selectedPeriod.month,
        scope,
        paymentMethodFilter: rootsMethodFilter,
      }),
    [transactions, settings, selectedPeriod.year, selectedPeriod.month, scope, rootsMethodFilter],
  );

  const handleOpenUncategorized = () => {
    try {
      window.sessionStorage.setItem('mf_data_tab', 'tables');
      window.sessionStorage.setItem('mf_data_category_filter', 'Sem Categoria');
    } catch {
      // ignora erro de sessionStorage
    }
    onNavigate('data');
  };

  const allocConfig = useMemo(() => getEffectiveAllocationConfig(settings), [settings]);
  const allocStats = useMemo(
    () =>
      computePeriodAllocation(
        transactions,
        settings,
        selectedPeriod.year,
        selectedPeriod.month,
      ),
    [transactions, settings, selectedPeriod.year, selectedPeriod.month],
  );

  const periodIndex = availablePeriods.findIndex(
    (p) => p.year === selectedPeriod.year && p.month === selectedPeriod.month,
  );
  const canGoPrev = periodIndex > 0;
  const canGoNext = periodIndex >= 0 && periodIndex < availablePeriods.length - 1;
  const isLatest =
    selectedPeriod.year === latestPeriod.year && selectedPeriod.month === latestPeriod.month;

  const handleStepPeriod = (delta: -1 | 1) => {
    const next = availablePeriods[periodIndex + delta];
    if (!next) return;
    setUserPickedPeriod(true);
    setSelectedPeriod(next);
  };

  const handleJumpLatest = () => {
    setUserPickedPeriod(false);
    setSelectedPeriod(latestPeriod);
  };

  const selectedDayData =
    selectedDay !== null ? stats.dailyHeatmap.find((d) => d.day === selectedDay) ?? null : null;

  const dataBadgeLabel =
    pdfFileCount > 0 && legacyFileCount > 0
      ? `${pdfFileCount} extratos + histórico`
      : pdfFileCount > 0
        ? `${pdfFileCount} extratos sincronizados`
        : legacyFileCount > 0
          ? 'Histórico sincronizado'
          : 'Aguardando dados';

  if (transactions.length === 0) {
    return (
      <div className="page-stack">
        <header className="page-header">
          <div>
            <h1 className="page-title">Resumo Financeiro</h1>
          </div>
        </header>

        <section className="glass-card summary-empty-card">
          <h2 className="section-heading">Nenhum dado sincronizado ainda</h2>
          <p className="page-subtitle" style={{ marginTop: 0 }}>
            Sincronize seus extratos no Google Drive para acompanhar saldos, gráficos e metas.
          </p>
          <div className="summary-empty-actions">
            <button
              id="summary-empty-open-upload"
              type="button"
              className="glass-button-primary"
              onClick={() => onNavigate('upload')}
            >
              <FileUp size={15} />
              <span>Abrir Importar Extratos</span>
            </button>
            {import.meta.env.DEV && (
              <button
                id="btn-load-dev-sample"
                type="button"
                className="glass-button"
                onClick={loadDevSampleData}
              >
                <Sparkles size={15} />
                <span>Carregar dados fictícios (Modo DEV)</span>
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            <span className="glass-pill glass-pill-income">{dataBadgeLabel}</span>
          </div>
          <h1 className="page-title">Resumo Financeiro</h1>
        </div>

        <div className="summary-controls">
          <div className="scope-toggle" role="group" aria-label="Escopo dos gráficos">
            <button
              id="summary-scope-card"
              type="button"
              className="scope-toggle-btn"
              aria-pressed={scope === 'card'}
              onClick={() => setScope('card')}
            >
              Somente Cartão
            </button>
            <button
              id="summary-scope-all"
              type="button"
              className="scope-toggle-btn"
              aria-pressed={scope === 'all'}
              onClick={() => setScope('all')}
            >
              Cartão + Conta
            </button>
          </div>

          <div className="month-nav glass-dock" role="group" aria-label="Navegar entre meses">
            <button
              id="summary-prev-month"
              type="button"
              className="glass-icon-btn"
              disabled={!canGoPrev}
              aria-label="Mês anterior"
              onClick={() => handleStepPeriod(-1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span className="month-nav-label" id="summary-active-period">
              {MONTHS_FULL_PT[selectedPeriod.month]} {selectedPeriod.year}
            </span>
            <button
              id="summary-next-month"
              type="button"
              className="glass-icon-btn"
              disabled={!canGoNext}
              aria-label="Próximo mês"
              onClick={() => handleStepPeriod(1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>

          {!isLatest && (
            <button
              id="summary-jump-latest"
              type="button"
              className="glass-button"
              onClick={handleJumpLatest}
            >
              Mais recente
            </button>
          )}
        </div>
      </header>

      {/* Linha 1: Hero Saldo Real + 4 KPIs */}
      <section className="bento-top-grid" aria-label="Saldos e indicadores principais">
        <article className="glass-card hero-balance-card">
          <div>
            <span className="hero-balance-label title-with-help">
              <span>
                {portfolioSummary.totalValue > 0
                  ? 'Patrimônio Total (Caixa + Carteira)'
                  : 'Saldo Real Consolidado'}
              </span>
              <HelpTip
                label={portfolioSummary.totalValue > 0 ? 'Patrimônio Total' : 'Saldo Real Consolidado'}
              >
                <p>
                  Soma o saldo das contas marcadas para entrar no Saldo Real até o mês selecionado,
                  sem duplicar transferências entre suas próprias contas.
                </p>
                {portfolioSummary.totalValue > 0 && (
                  <p>
                    Quando há posições cadastradas na Carteira, o valor investido é somado ao caixa
                    para exibir seu patrimônio consolidado.
                  </p>
                )}
              </HelpTip>
            </span>
            <div className="hero-balance-value tabular-nums privacy-value" id="dash-real-balance">
              {currencyFmt.format(stats.realBalance + portfolioSummary.totalValue)}
            </div>
            <p className="summary-kpi-note" style={{ marginTop: 6 }}>
              {portfolioSummary.totalValue > 0 ? (
                <>
                  Caixa:{' '}
                  <span className="privacy-value tabular-nums">
                    {currencyFmt.format(stats.realBalance)}
                  </span>{' '}
                  ·{' '}
                </>
              ) : null}
              {stats.balanceAsOfDate
                ? `Último saldo conhecido até ${formatDatePt(stats.balanceAsOfDate)}`
                : 'Aguardando saldo bancário'}
            </p>
          </div>

          <div className="hero-bank-grid">
            {stats.accountBalances.map((acc) => (
              <div key={acc.accountId} className="hero-bank-chip">
                <span className="hero-bank-name">
                  <span
                    className="hero-bank-dot"
                    style={{ backgroundColor: getAccountDotCssVar(acc.colorToken) }}
                  />
                  {acc.name}
                </span>
                <span className="hero-bank-val tabular-nums privacy-value">
                  {currencyFmt.format(acc.balance)}
                </span>
              </div>
            ))}
            {portfolioSummary.totalValue > 0 && (
              <button
                id="summary-portfolio-chip"
                type="button"
                className="hero-bank-chip"
                style={{
                  cursor: 'pointer',
                  textAlign: 'left',
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-subtle)',
                }}
                onClick={() => {
                  try {
                    sessionStorage.setItem('mf_goals_tab', 'portfolio');
                  } catch {
                    // ignora se sessionStorage não estiver disponível
                  }
                  onNavigate('goals');
                }}
                title="Abrir aba Carteira em Patrimônio & Metas"
              >
                <span className="hero-bank-name">
                  <span
                    className="hero-bank-dot"
                    style={{ backgroundColor: 'var(--color-balance)' }}
                  />
                  Carteira Investida →
                </span>
                <span className="hero-bank-val tabular-nums privacy-value">
                  {currencyFmt.format(portfolioSummary.totalValue)}
                </span>
              </button>
            )}
          </div>
        </article>

        <div className="kpi-quad-grid">
          <article className="glass-card glass-card-interactive summary-kpi-card">
            <div className="summary-kpi-top">
              <span className="summary-kpi-label">Fatura do Mês</span>
              <span className="summary-kpi-icon kpi-tone-expense" aria-hidden="true">
                <CreditCard size={16} />
              </span>
            </div>
            <div className="summary-kpi-value tabular-nums privacy-value" id="dash-card-invoice">
              {currencyFmt.format(stats.cardInvoiceTotal)}
            </div>
            <span className="summary-kpi-note">
              {stats.cardInvoices.length > 1
                ? stats.cardInvoices
                    .map((c) => `${c.name}: ${currencyFmt.format(c.total)}`)
                    .join(' · ')
                : `${stats.cardInvoices[0]?.name ?? 'Cartão'} · ${
                    settings.cardFiscalBasis === 'invoice_month'
                      ? 'Mês da fatura'
                      : 'Data da compra'
                  }`}
            </span>
          </article>

          <article className="glass-card glass-card-interactive summary-kpi-card">
            <div className="summary-kpi-top">
              <span className="summary-kpi-label">Receita Prevista</span>
              <span className="summary-kpi-icon kpi-tone-income" aria-hidden="true">
                <ArrowUpRight size={16} />
              </span>
            </div>
            <div className="summary-kpi-value tabular-nums privacy-value">
              {currencyFmt.format(stats.predictedIncome)}
            </div>
            <span className="summary-kpi-note">
              Média 3m · Mês atual:{' '}
              <span className="privacy-value tabular-nums">
                {currencyFmt.format(stats.currentMonthIncome)}
              </span>
            </span>
          </article>

          <article className="glass-card glass-card-interactive summary-kpi-card">
            <div className="summary-kpi-top">
              <span className="summary-kpi-label">Custo Fixo Médio</span>
              <span className="summary-kpi-icon kpi-tone-neutral" aria-hidden="true">
                <Home size={16} />
              </span>
            </div>
            <div className="summary-kpi-value tabular-nums privacy-value">
              {currencyFmt.format(stats.avgFixedCost)}
            </div>
            <span className="summary-kpi-note">
              Média últimos 3 meses ({settings.fixedCostCategories.length} categorias)
            </span>
          </article>

          <article className="glass-card glass-card-interactive summary-kpi-card">
            <div className="summary-kpi-top">
              <span className="summary-kpi-label">Renda Disponível</span>
              <span className="summary-kpi-icon kpi-tone-balance" aria-hidden="true">
                <Droplets size={16} />
              </span>
            </div>
            <div className="summary-kpi-value tabular-nums privacy-value" id="dash-disposable-rate">
              {stats.disposableRate.toFixed(1)}%
            </div>
            <span className="summary-kpi-note">
              Margem pós-fixos:{' '}
              <span className="privacy-value tabular-nums">
                {currencyFmt.format(stats.disposableAmount)}
              </span>
            </span>
          </article>
        </div>
      </section>

      {/* Linha 1.5: Alocação do Mês & Poupança Privada (v0.8.0) */}
      <section
        id="summary-allocation-card"
        className="glass-card"
        style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}
        aria-labelledby="summary-alloc-heading"
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <h2
              id="summary-alloc-heading"
              className="section-heading title-with-help"
            >
              <PiggyBank size={17} style={{ color: 'var(--color-income)', flexShrink: 0 }} />
              <span>Alocação do Mês &amp; Poupança Privada</span>
              <HelpTip label="Alocação do Mês">
                <p>
                  Compara seus gastos reais com a regra alvo ({allocConfig.rule.essentialsPct}% /{' '}
                  {allocConfig.rule.lifestylePct}% / {allocConfig.rule.savingsPct}%).
                </p>
                <p>
                  Em Aportes, o valor efetivamente investido (<strong>Aporte Real</strong>) fica
                  separado do dinheiro que apenas sobrou parado em conta.
                </p>
              </HelpTip>
            </h2>
          </div>
          <button
            id="btn-summary-open-allocation"
            type="button"
            className="glass-button"
            onClick={() => {
              try {
                window.sessionStorage.setItem('mf_reports_tab', 'allocation');
              } catch {
                // ignora erro de sessionStorage
              }
              onNavigate('reports');
            }}
          >
            <span>Orçamento &amp; Capacidade</span>
            <ArrowRight size={14} />
          </button>
        </div>

        <div className="summary-alloc-grid">
          <div className="alloc-bucket">
            <div className="alloc-bucket-head">
              <span className="alloc-bucket-title">Essenciais</span>
              <span className="tabular-nums" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                {allocStats.essentialsPct.toFixed(1)}% / {allocConfig.rule.essentialsPct}%
              </span>
            </div>
            <div className="alloc-bucket-value privacy-value">
              {currencyFmt.format(allocStats.essentialsAmount)}
            </div>
            <div className="alloc-track" aria-hidden="true">
              <div
                className="alloc-bar-seg alloc-bar-essentials"
                style={{
                  width: `${Math.min(100, allocConfig.rule.essentialsPct > 0 ? (allocStats.essentialsPct / allocConfig.rule.essentialsPct) * 100 : 0)}%`,
                }}
              />
            </div>
          </div>

          <div className="alloc-bucket">
            <div className="alloc-bucket-head">
              <span className="alloc-bucket-title">Estilo de Vida</span>
              <span className="tabular-nums" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                {allocStats.lifestylePct.toFixed(1)}% / {allocConfig.rule.lifestylePct}%
              </span>
            </div>
            <div className="alloc-bucket-value privacy-value">
              {currencyFmt.format(allocStats.lifestyleAmount)}
            </div>
            <div className="alloc-track" aria-hidden="true">
              <div
                className="alloc-bar-seg alloc-bar-lifestyle"
                style={{
                  width: `${Math.min(100, allocConfig.rule.lifestylePct > 0 ? (allocStats.lifestylePct / allocConfig.rule.lifestylePct) * 100 : 0)}%`,
                }}
              />
            </div>
          </div>

          <div className="alloc-bucket">
            <div className="alloc-bucket-head">
              <span className="alloc-bucket-title">Aportes</span>
              <span className="tabular-nums" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                {allocStats.totalSavingsPct.toFixed(1)}% / {allocConfig.rule.savingsPct}%
              </span>
            </div>
            <div className="alloc-bucket-value privacy-value">
              {currencyFmt.format(allocStats.effectiveInvested)}
              <span className="section-caption" style={{ fontWeight: 500, marginLeft: 6 }}>
                + {currencyFmt.format(allocStats.idleCashSavings)} em conta
              </span>
            </div>
            <div className="alloc-track" aria-label="Aporte real e sobra em conta">
              <div
                className="alloc-bar-seg alloc-bar-invested"
                style={{
                  width: `${Math.min(100, allocConfig.rule.savingsPct > 0 ? (allocStats.investedPct / allocConfig.rule.savingsPct) * 100 : 0)}%`,
                }}
              />
              <div
                className="alloc-bar-seg alloc-bar-idle"
                style={{
                  width: `${Math.min(
                    Math.max(0, 100 - (allocConfig.rule.savingsPct > 0 ? (allocStats.investedPct / allocConfig.rule.savingsPct) * 100 : 0)),
                    allocConfig.rule.savingsPct > 0 ? (allocStats.idleSavingsPct / allocConfig.rule.savingsPct) * 100 : 0,
                  )}%`,
                }}
              />
            </div>
            <div className="alloc-legend-row">
              <span className="alloc-legend-item">
                <span className="alloc-legend-dot" style={{ background: 'var(--color-income)' }} />
                Aporte Real ({allocStats.investedPct.toFixed(1)}%)
              </span>
              <span className="alloc-legend-item">
                <span className="alloc-legend-dot" style={{ background: 'var(--color-balance)' }} />
                Sobra em conta ({allocStats.idleSavingsPct.toFixed(1)}%)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Linha 1.6: Atalho discreto para Casa Própria (v0.10.0) */}
      {activeHomeScenario && activeHomeProgress && (
        <section
          id="summary-home-plan-card"
          className="glass-card"
          style={{
            padding: '16px 20px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
          }}
          aria-labelledby="summary-home-plan-heading"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 280px', minWidth: 0 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <Home size={16} style={{ color: 'var(--color-balance)', flexShrink: 0 }} />
              <h2 id="summary-home-plan-heading" className="section-heading" style={{ fontSize: '0.96rem' }}>
                Casa Própria · {activeHomeScenario.name}
              </h2>
              <span className="glass-pill">
                {activeHomeScenario.mode === 'off_plan' ? 'Planta (INCC)' : 'Pronto (IPCA)'}
              </span>
            </div>

            <div className="alloc-track" aria-hidden="true">
              <div
                className="alloc-bar-seg"
                style={{
                  width: `${Math.min(100, activeHomeProgress.overallProgressPct)}%`,
                  background: 'var(--color-balance)',
                }}
              />
            </div>

            <span className="section-caption tabular-nums privacy-value">
              {activeHomeProgress.overallProgressPct.toFixed(1)}% das 4 fases (
              {currencyFmt.format(activeHomeProgress.totalCoveredToday)} /{' '}
              {currencyFmt.format(activeHomeProgress.totalTargetToday)})
              {activeHomeProgress.projectedCompletionLabel
                ? ` · Previsão: ${activeHomeProgress.projectedCompletionLabel}`
                : ''}
            </span>
          </div>

          <button
            id="btn-summary-open-home"
            type="button"
            className="glass-button"
            onClick={() => {
              try {
                window.sessionStorage.setItem('mf_goals_tab', 'home');
              } catch {
                // ignora erro de sessionStorage
              }
              onNavigate('goals');
            }}
          >
            <span>Abrir Casa Própria</span>
            <ArrowRight size={14} style={{ flexShrink: 0 }} />
          </button>
        </section>
      )}

      {/* Linha 2: Raízes do Consumo (12 meses) + Poda de Despesas (Pareto 80/20) */}
      <section className="bento-mid-grid">
        <article className="glass-card panel-card" aria-labelledby="roots-heading">
          <div className="panel-head">
            <div>
              <h2 id="roots-heading" className="section-heading title-with-help">
                <span>Raízes do Consumo</span>
                <HelpTip label="Raízes do Consumo">
                  Evolução mensal dos seus gastos nos últimos 12 meses até o período selecionado,
                  separada por categoria ou grupo e filtrável por método de pagamento.
                </HelpTip>
              </h2>
              <p className="section-caption">
                12 meses até {MONTHS_SHORT_PT[selectedPeriod.month]}/{selectedPeriod.year}
              </p>
            </div>
            <div className="panel-head-actions">
              <div className="mode-toggle" role="group" aria-label="Visualização das Raízes do Consumo">
                <button
                  id="roots-mode-category"
                  type="button"
                  className="mode-toggle-btn"
                  aria-pressed={rootsViewMode === 'category'}
                  onClick={() => setRootsViewMode('category')}
                >
                  Por Categoria
                </button>
                <button
                  id="roots-mode-group"
                  type="button"
                  className="mode-toggle-btn"
                  aria-pressed={rootsViewMode === 'group'}
                  onClick={() => setRootsViewMode('group')}
                >
                  Por Grupo
                </button>
              </div>
            </div>
          </div>

          <ConsumptionRootsChart
            data={stats.consumptionRoots12m}
            theme={resolvedTheme}
            viewMode={rootsViewMode}
            categoryGroups={categoryGroups}
            categoryDefinitions={categoryDefinitions}
            paymentMethodFilter={rootsMethodFilter}
            onSelectPaymentMethod={setRootsMethodFilter}
            onOpenUncategorized={handleOpenUncategorized}
          />
        </article>

        <article className="glass-card panel-card" aria-labelledby="pareto-heading">
          <div className="panel-head" style={{ gap: 8 }}>
            <div>
              <h2 id="pareto-heading" className="section-heading title-with-help">
                <span>Poda de Despesas</span>
                <HelpTip label="Poda de Despesas (Pareto 80/20)">
                  Destaca as categorias ou grupos que concentram cerca de 80% dos seus gastos no
                  mês, comparando cada barra com o marcador da média dos 3 meses anteriores.
                </HelpTip>
              </h2>
            </div>
            <div className="mode-toggle" role="group" aria-label="Visualização do Pareto">
              <button
                id="pareto-mode-category"
                type="button"
                className="mode-toggle-btn"
                aria-pressed={paretoViewMode === 'category'}
                onClick={() => setParetoViewMode('category')}
              >
                Por Categoria
              </button>
              <button
                id="pareto-mode-group"
                type="button"
                className="mode-toggle-btn"
                aria-pressed={paretoViewMode === 'group'}
                onClick={() => setParetoViewMode('group')}
              >
                Por Grupo
              </button>
            </div>
          </div>

          {paretoViewMode === 'category' ? (
            stats.pareto.items.length === 0 ? (
              <div className="empty-state">Sem despesas neste período para o escopo selecionado.</div>
            ) : (
              <>
                <div className="pareto-summary">
                  <div>
                    <div className="pareto-big tabular-nums">{stats.pareto.items.length}</div>
                    <div className="section-caption">Focos centrais</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div
                      className="pareto-big tabular-nums"
                      style={{ color: 'var(--color-balance)' }}
                    >
                      {stats.pareto.coveragePct.toFixed(0)}%
                    </div>
                    <div className="section-caption">Do total gasto</div>
                  </div>
                </div>

                <div className="pareto-list">
                  {stats.pareto.items.map((item) => {
                    const maxRef = Math.max(item.current, item.avgLimit3m, 1);
                    const fillPct = Math.min(100, (item.current / maxRef) * 100);
                    const markerPct = Math.min(100, (item.avgLimit3m / maxRef) * 100);
                    return (
                      <div key={item.category} className="pareto-row">
                        <div className="pareto-row-top">
                          <span className="pareto-cat">
                            <span
                              className="pareto-dot"
                              style={{
                                backgroundColor: getCategoryColor(
                                  item.category,
                                  resolvedTheme,
                                  categoryDefinitions,
                                ),
                              }}
                            />
                            {item.category}
                          </span>
                          <div className="pareto-values">
                            <div className="pareto-current tabular-nums privacy-value">
                              {currencyFmt.format(item.current)}
                            </div>
                            <div
                              className="pareto-ref tabular-nums"
                              style={{
                                color: item.isOverLimit
                                  ? 'var(--color-expense)'
                                  : 'var(--color-income)',
                              }}
                            >
                              Média: {currencyFmt.format(item.avgLimit3m)}
                            </div>
                          </div>
                        </div>
                        <div className="pareto-track">
                          {item.avgLimit3m > 0 && (
                            <span
                              className="pareto-marker"
                              style={{ left: `${markerPct}%` }}
                              title={`Média 3m: ${currencyFmt.format(item.avgLimit3m)}`}
                            />
                          )}
                          <div
                            className={`pareto-fill ${
                              item.isOverLimit ? 'pareto-fill-over' : 'pareto-fill-ok'
                            }`}
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )
          ) : stats.paretoByGroup.items.length === 0 ? (
            <div className="empty-state">Sem despesas neste período para o escopo selecionado.</div>
          ) : (
            <>
              <div className="pareto-summary">
                <div>
                  <div className="pareto-big tabular-nums">{stats.paretoByGroup.items.length}</div>
                  <div className="section-caption">Blocos centrais</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div
                    className="pareto-big tabular-nums"
                    style={{ color: 'var(--color-balance)' }}
                  >
                    {stats.paretoByGroup.coveragePct.toFixed(0)}%
                  </div>
                  <div className="section-caption">Do total gasto</div>
                </div>
              </div>

              <div className="pareto-list">
                {stats.paretoByGroup.items.map((grp) => {
                  const gColor = getGroupColor(grp.groupId, categoryGroups, resolvedTheme);
                  const maxRef = Math.max(grp.current, grp.avgLimit3m, 1);
                  const fillPct = Math.min(100, (grp.current / maxRef) * 100);
                  const markerPct = Math.min(100, (grp.avgLimit3m / maxRef) * 100);
                  return (
                    <div
                      key={grp.groupId}
                      className="pareto-group-block"
                      style={{ borderLeftColor: gColor }}
                    >
                      <div className="pareto-row-top">
                        <span className="pareto-cat">
                          <span className="pareto-dot" style={{ backgroundColor: gColor }} />
                          {grp.groupName}
                        </span>
                        <div className="pareto-values">
                          <div className="pareto-current tabular-nums privacy-value">
                            {currencyFmt.format(grp.current)}
                          </div>
                          <div
                            className="pareto-ref tabular-nums"
                            style={{
                              color: grp.isOverLimit
                                ? 'var(--color-expense)'
                                : 'var(--color-income)',
                            }}
                          >
                            Média: {currencyFmt.format(grp.avgLimit3m)}
                          </div>
                        </div>
                      </div>
                      <div className="pareto-track">
                        {grp.avgLimit3m > 0 && (
                          <span
                            className="pareto-marker"
                            style={{ left: `${markerPct}%` }}
                            title={`Média 3m: ${currencyFmt.format(grp.avgLimit3m)}`}
                          />
                        )}
                        <div
                          className="pareto-fill"
                          style={{ width: `${fillPct}%`, backgroundColor: gColor }}
                        />
                      </div>
                      {grp.children.length > 0 && (
                        <div className="pareto-group-children">
                          {grp.children.map((ch) => (
                            <span key={ch.category} className="roots-group-child-chip tabular-nums">
                              <span
                                className="roots-group-child-dot"
                                style={{
                                  backgroundColor: getCategoryColor(
                                    ch.category,
                                    resolvedTheme,
                                    categoryDefinitions,
                                  ),
                                }}
                              />
                              {ch.category}{' '}
                              <span className="privacy-value" style={{ opacity: 0.78 }}>
                                {currencyFmt.format(ch.amount)}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </article>
      </section>

      {/* Linha 3: Clima Diário (Heatmap Interativo) */}
      <section className="glass-card panel-card" aria-labelledby="heatmap-heading">
        <div className="panel-head">
          <div>
            <h2 id="heatmap-heading" className="section-heading title-with-help">
              <span>Clima Diário</span>
              <HelpTip label="Clima Diário">
                Cada dia é colorido pela categoria com maior gasto e pela intensidade do valor.
                Toque ou clique em um dia para abrir a lista detalhada de compras.
              </HelpTip>
            </h2>
          </div>
          <span className="glass-pill">
            {scope === 'card' ? 'Somente Cartão' : 'Cartão + Conta'}
          </span>
        </div>

        <div className="heatmap-grid privacy-value" role="grid" aria-label="Mapa de calor diário">
          {stats.dailyHeatmap.map((day) => {
            const hasSpend = day.total > 0;
            const isSelected = selectedDay === day.day;
            const bgColor = hasSpend
              ? getCategoryColor(day.topCategory, resolvedTheme, categoryDefinitions)
              : undefined;
            return (
              <button
                key={day.day}
                id={`heatmap-day-${day.day}`}
                type="button"
                className={`heatmap-tile tabular-nums ${hasSpend ? 'heatmap-tile-active' : ''} ${
                  isSelected ? 'heatmap-tile-selected' : ''
                }`}
                style={
                  hasSpend
                    ? {
                        backgroundColor: bgColor,
                        opacity: day.intensity,
                      }
                    : undefined
                }
                aria-label={`Dia ${day.day}: ${currencyFmt.format(day.total)}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedDay(isSelected ? null : day.day)}
              >
                {day.day}
              </button>
            );
          })}
        </div>

        {selectedDayData && (
          <div className="heatmap-detail" id="heatmap-day-detail" role="region" aria-live="polite">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div>
                <strong>
                  Dia {String(selectedDayData.day).padStart(2, '0')} ·{' '}
                  <span className="privacy-value tabular-nums">
                    {currencyFmt.format(selectedDayData.total)}
                  </span>
                </strong>
                {selectedDayData.topCategory && (
                  <div className="section-caption">
                    Categoria dominante: <strong>{selectedDayData.topCategory}</strong>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="glass-icon-btn"
                aria-label="Fechar detalhes do dia"
                onClick={() => setSelectedDay(null)}
              >
                <X size={15} />
              </button>
            </div>

            {selectedDayData.transactions.length === 0 ? (
              <span className="section-caption">Nenhum gasto registrado neste dia.</span>
            ) : (
              <div className="heatmap-detail-list">
                {selectedDayData.transactions.map((tx) => {
                  const accId = resolveTransactionAccountId(tx, accounts);
                  const method =
                    tx.paymentMethod ?? detectPaymentMethod(tx, isCreditCardTx(tx, accounts));
                  return (
                    <div key={tx.id} className="recent-row" style={{ padding: '6px 0' }}>
                      <div className="recent-left">
                        <span className="recent-desc">{tx.description}</span>
                        <span className="recent-meta">
                          <span
                            className="inline-cat-dot"
                            style={{
                              backgroundColor: getCategoryColor(
                                tx.category,
                                resolvedTheme,
                                categoryDefinitions,
                              ),
                            }}
                          />
                          {tx.category} · {getAccountLabel(accId, accounts)}
                          <span className="method-micro-tag">{PAYMENT_METHOD_LABELS[method]}</span>
                        </span>
                      </div>
                      <span className="recent-amount recent-amount-expense tabular-nums privacy-value">
                        -{currencyFmt.format(tx.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Linha 4: Últimas Transações do Mês */}
      <section className="glass-card panel-card" aria-labelledby="recent-heading">
        <div className="panel-head">
          <div>
            <h2 id="recent-heading" className="section-heading">
              Últimas Transações do Mês
            </h2>
          </div>
          <button
            type="button"
            className="glass-button"
            onClick={() => onNavigate('data')}
          >
            <span>Ver todas</span>
            <ArrowRight size={14} />
          </button>
        </div>

        {stats.recentTransactions.length === 0 ? (
          <div className="empty-state">Nenhuma transação ativa neste mês.</div>
        ) : (
          <div className="recent-list">
            {stats.recentTransactions.map((tx) => {
              const accId = resolveTransactionAccountId(tx, accounts);
              const method =
                tx.paymentMethod ?? detectPaymentMethod(tx, isCreditCardTx(tx, accounts));
              return (
                <div key={tx.id} className="recent-row">
                  <div className="recent-left">
                    <span className="recent-desc">{tx.description}</span>
                    <span className="recent-meta">
                      {formatDatePt(tx.date)} ·{' '}
                      <span
                        className="inline-cat-dot"
                        style={{
                          backgroundColor: getCategoryColor(
                            tx.category,
                            resolvedTheme,
                            categoryDefinitions,
                          ),
                        }}
                      />
                      {tx.category} · {getAccountLabel(accId, accounts)}
                      <span className="method-micro-tag">{PAYMENT_METHOD_LABELS[method]}</span>
                      {tx.origin === 'legacy_sheet' ? ' · Histórico' : ''}
                    </span>
                  </div>
                  <span
                    className={`recent-amount tabular-nums privacy-value ${
                      tx.type === 'income' ? 'recent-amount-income' : 'recent-amount-expense'
                    }`}
                  >
                    {tx.type === 'income' ? '+' : '-'}
                    {currencyFmt.format(tx.amount)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
