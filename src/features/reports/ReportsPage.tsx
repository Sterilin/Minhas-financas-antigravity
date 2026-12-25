import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  FileUp,
  Landmark,
  PiggyBank,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { APP_VERSION, MONTHS_SHORT_PT } from '@/config/appConfig';
import { ensureAccountsFromSettings } from '@/services/accounts/accountRegistry';
import { AllocationAndBudgetTab } from '@/features/reports/AllocationAndBudgetTab';
import { CashFlowChart } from '@/features/reports/CashFlowChart';
import { ProjectionChart } from '@/features/reports/ProjectionChart';
import {
  QUARTERS_SHORT_PT,
  buildAllYearsFilter,
  buildLast12MonthsFilter,
  buildProjectionTimeline,
  computeReportSummary,
  getAvailableYears,
  type ReportFilterState,
  type ReportGranularity,
  type ReportSourceFilter,
} from '@/services/analytics/reportStats';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type { ModuleId } from '@/types/schemas';
import './AllocationAndBudgetTab.css';
import './ReportsPage.css';

type ReportsMainTab = 'flow' | 'allocation';

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const SOURCE_OPTIONS: Array<{ value: ReportSourceFilter; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'account', label: 'Somente Conta' },
  { value: 'card', label: 'Somente Fatura' },
];

const MODEL_MODE_LABELS = {
  additive_seasonal: 'Holt-Winters Aditivo · ETS(A,A,A)',
  linear_trend: 'Holt Linear · ETS(A,A,N)',
  flat_fallback: 'Base Constante (poucos dados)',
} as const;

interface ReportsPageProps {
  onNavigate: (id: ModuleId) => void;
}

export function ReportsPage({ onNavigate }: ReportsPageProps) {
  const { settings, resolvedTheme } = useSettings();
  const { transactions, pdfFileCount, legacyFileCount, loadDevSampleData } = useFinanceData();
  const accounts = useMemo(() => ensureAccountsFromSettings(settings), [settings]);

  const [mainTab, setMainTab] = useState<ReportsMainTab>(() => {
    try {
      const requested = window.sessionStorage.getItem('mf_reports_tab');
      if (requested === 'allocation') {
        window.sessionStorage.removeItem('mf_reports_tab');
        return 'allocation';
      }
    } catch {
      // ignora erro de sessionStorage
    }
    return 'flow';
  });

  const availableYears = useMemo(() => getAvailableYears(transactions), [transactions]);
  const dataSignature = useMemo(() => {
    if (transactions.length === 0) return 'empty';
    return `${transactions.length}:${availableYears[0] ?? ''}:${availableYears[availableYears.length - 1] ?? ''}`;
  }, [transactions.length, availableYears]);

  const [filter, setFilter] = useState<ReportFilterState>(() =>
    buildLast12MonthsFilter(transactions),
  );
  const [horizon, setHorizon] = useState<number>(6);
  const [periodsExpanded, setPeriodsExpanded] = useState<boolean>(true);
  const prevSigRef = useRef<string>(dataSignature);

  // Reinicializa filtro padrão (últimos 12 meses) quando chegam ou mudam os dados
  useEffect(() => {
    if (prevSigRef.current !== dataSignature) {
      prevSigRef.current = dataSignature;
      if (transactions.length > 0) {
        const nextFilter = buildLast12MonthsFilter(transactions);
        setFilter(nextFilter);
        setHorizon(6);
        setPeriodsExpanded(nextFilter.selectedYears.length <= 2);
      }
    }
  }, [dataSignature, transactions]);

  const summary = useMemo(
    () => computeReportSummary(transactions, filter, accounts),
    [transactions, filter, accounts],
  );

  const projection = useMemo(
    () => buildProjectionTimeline(summary, filter.granularity, horizon),
    [summary, filter.granularity, horizon],
  );

  const isMonthly = filter.granularity === 'monthly';
  const periodLabels = isMonthly ? MONTHS_SHORT_PT : QUARTERS_SHORT_PT;
  const fullIndices = useMemo(
    () => periodLabels.map((_, idx) => idx),
    [periodLabels],
  );

  const isAllYearsSelected =
    availableYears.length > 0 && filter.selectedYears.length === availableYears.length;

  const isPreset12mActive = useMemo(() => {
    if (!isMonthly || transactions.length === 0) return false;
    const preset = buildLast12MonthsFilter(transactions, filter.sourceFilter);
    if (preset.selectedYears.length !== filter.selectedYears.length) return false;
    return preset.selectedYears.every((y, i) => {
      if (filter.selectedYears[i] !== y) return false;
      const a = preset.selectionsByYear[y] ?? [];
      const b = filter.selectionsByYear[y] ?? [];
      return a.length === b.length && a.every((v, idx) => v === b[idx]);
    });
  }, [isMonthly, transactions, filter]);

  const handleSelectLast12Months = () => {
    const next = buildLast12MonthsFilter(transactions, filter.sourceFilter);
    setFilter(next);
    setHorizon(6);
    setPeriodsExpanded(next.selectedYears.length <= 2);
  };

  const handleToggleAllYears = () => {
    if (isAllYearsSelected && availableYears.length > 0) {
      const latestYear = availableYears[availableYears.length - 1];
      setFilter((prev) => ({
        ...prev,
        selectedYears: [latestYear],
        selectionsByYear: {
          ...prev.selectionsByYear,
          [latestYear]: [...fullIndices],
        },
      }));
      setPeriodsExpanded(true);
    } else {
      const next = buildAllYearsFilter(availableYears, filter.granularity, filter.sourceFilter);
      setFilter(next);
      setPeriodsExpanded(next.selectedYears.length <= 2);
    }
  };

  const handleToggleYear = (year: number) => {
    setFilter((prev) => {
      const exists = prev.selectedYears.includes(year);
      if (exists && prev.selectedYears.length === 1) {
        return prev; // Mantém ao menos um ano ativo
      }
      const selectedYears = exists
        ? prev.selectedYears.filter((y) => y !== year)
        : [...prev.selectedYears, year].sort((a, b) => a - b);

      const selectionsByYear = { ...prev.selectionsByYear };
      if (!exists && (!selectionsByYear[year] || selectionsByYear[year].length === 0)) {
        selectionsByYear[year] = [...fullIndices];
      }
      return { ...prev, selectedYears, selectionsByYear };
    });
  };

  const handleGranularityChange = (nextGranularity: ReportGranularity) => {
    if (nextGranularity === filter.granularity) return;
    const allNextIndices =
      nextGranularity === 'monthly'
        ? Array.from({ length: 12 }, (_, idx) => idx)
        : [0, 1, 2, 3];
    setFilter((prev) => {
      const selectionsByYear: Record<number, number[]> = {};
      for (const y of availableYears) {
        selectionsByYear[y] = [...allNextIndices];
      }
      return {
        ...prev,
        granularity: nextGranularity,
        selectionsByYear,
      };
    });
    setHorizon(nextGranularity === 'monthly' ? 6 : 2);
  };

  const handleSourceChange = (nextSource: ReportSourceFilter) => {
    setFilter((prev) => ({ ...prev, sourceFilter: nextSource }));
  };

  const handleToggleYearAllPeriods = (year: number) => {
    setFilter((prev) => {
      const current = prev.selectionsByYear[year] ?? [];
      const nextList = current.length === fullIndices.length ? [] : [...fullIndices];
      return {
        ...prev,
        selectionsByYear: {
          ...prev.selectionsByYear,
          [year]: nextList,
        },
      };
    });
  };

  const handleTogglePeriod = (year: number, idx: number) => {
    setFilter((prev) => {
      const current = prev.selectionsByYear[year] ?? [];
      const nextList = current.includes(idx)
        ? current.filter((v) => v !== idx)
        : [...current, idx].sort((a, b) => a - b);
      return {
        ...prev,
        selectionsByYear: {
          ...prev.selectionsByYear,
          [year]: nextList,
        },
      };
    });
  };

  const statusText = useMemo(() => {
    const unit = isMonthly
      ? summary.points.length === 1
        ? 'mês'
        : 'meses'
      : summary.points.length === 1
        ? 'trimestre'
        : 'trimestres';
    let base =
      summary.points.length === 0
        ? 'Sem lançamentos no filtro atual'
        : summary.isCustomSelection
          ? `Combinação personalizada (${summary.points.length} ${unit})`
          : `Visualizando ${summary.points.length} ${unit}`;
    if (filter.sourceFilter === 'account') base += ' · Somente Conta';
    if (filter.sourceFilter === 'card') base += ' · Somente Fatura';
    return base;
  }, [summary.points.length, summary.isCustomSelection, isMonthly, filter.sourceFilter]);

  const sliderMax = isMonthly ? 12 : 4;
  const horizonLabel = isMonthly
    ? `${horizon} ${horizon === 1 ? 'Mês' : 'Meses'}`
    : `${horizon} ${horizon === 1 ? 'Trimestre' : 'Trimestres'}`;

  const dataBadgeLabel =
    pdfFileCount > 0 && legacyFileCount > 0
      ? `${pdfFileCount} PDFs + Histórico`
      : pdfFileCount > 0
        ? `${pdfFileCount} PDFs`
        : legacyFileCount > 0
          ? 'Histórico 2019–2025'
          : 'Aguardando dados';

  if (transactions.length === 0) {
    return (
      <div className="page-stack">
        <header className="page-header">
          <div>
            <span className="glass-pill glass-pill-balance" style={{ marginBottom: 12 }}>
              <CalendarRange size={12} />
              Ativo na v{APP_VERSION}
            </span>
            <h1 className="page-title">Relatórios & Projeção</h1>
            <p className="page-subtitle">
              Analise receitas, gastos e evolução de saldo ao longo dos anos com filtros
              personalizados e projeção estatística <strong>Holt-Winters Aditivo</strong>.
            </p>
          </div>
        </header>

        <section className="glass-card reports-empty-card">
          <h2 className="section-heading">Nenhum dado sincronizado ainda</h2>
          <p className="page-subtitle" style={{ marginTop: 0 }}>
            Sincronize seus PDFs e o histórico legado em <strong>Enviar PDF & Sync</strong> para
            liberar os gráficos multi-ano e a projeção futura com intervalo de confiança de 95%.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              id="reports-empty-open-upload"
              type="button"
              className="glass-button-primary"
              onClick={() => onNavigate('upload')}
            >
              <FileUp size={15} />
              <span>Abrir Enviar PDF & Sync</span>
            </button>
            {import.meta.env.DEV && (
              <button
                id="btn-reports-load-dev-sample"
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
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            <span className="glass-pill glass-pill-income">{dataBadgeLabel}</span>
            <span className="glass-pill">v{APP_VERSION}</span>
          </div>
          <h1 className="page-title">Relatórios &amp; Alocação</h1>
          <p className="page-subtitle">
            Fluxo de caixa multi-ano com projeção <strong>Holt-Winters Aditivo</strong>, Regra
            50/20/30, tetos de orçamento e capacidade real de aporte.
          </p>
        </div>
      </header>

      <nav className="reports-main-tabs" role="tablist" aria-label="Abas de Relatórios">
        <button
          id="reports-tab-flow"
          type="button"
          role="tab"
          aria-selected={mainTab === 'flow'}
          className="reports-main-tab"
          onClick={() => setMainTab('flow')}
        >
          <TrendingUp size={15} />
          <span>Fluxo &amp; Projeção</span>
        </button>
        <button
          id="reports-tab-allocation"
          type="button"
          role="tab"
          aria-selected={mainTab === 'allocation'}
          className="reports-main-tab"
          onClick={() => setMainTab('allocation')}
        >
          <PiggyBank size={15} />
          <span>Alocação &amp; Orçamento</span>
        </button>
      </nav>

      {mainTab === 'allocation' ? (
        <AllocationAndBudgetTab />
      ) : (
        <>
      {/* Card de Filtros Avançados */}
      <section className="glass-card reports-filter-card" aria-label="Filtros do relatório">
        <div className="reports-filter-top">
          <div className="reports-filter-group">
            <span className="reports-filter-label">Anos Selecionados</span>
            <div className="reports-pill-row" role="group" aria-label="Atalhos e anos">
              <button
                id="report-preset-12m"
                type="button"
                className="report-pill-btn"
                aria-pressed={isPreset12mActive}
                onClick={handleSelectLast12Months}
              >
                12 Meses
              </button>
              <button
                id="report-preset-all"
                type="button"
                className="report-pill-btn"
                aria-pressed={isAllYearsSelected && !isPreset12mActive}
                onClick={handleToggleAllYears}
              >
                Todos
              </button>
              {availableYears.map((year) => (
                <button
                  key={year}
                  id={`report-year-${year}`}
                  type="button"
                  className="report-pill-btn tabular-nums"
                  aria-pressed={filter.selectedYears.includes(year)}
                  onClick={() => handleToggleYear(year)}
                >
                  {year}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end' }}>
            <div className="reports-filter-group">
              <span className="reports-filter-label">Agrupamento</span>
              <div className="report-segmented" role="group" aria-label="Agrupamento temporal">
                <button
                  id="report-view-monthly"
                  type="button"
                  className="report-segmented-btn"
                  aria-pressed={isMonthly}
                  onClick={() => handleGranularityChange('monthly')}
                >
                  Mensal
                </button>
                <button
                  id="report-view-quarterly"
                  type="button"
                  className="report-segmented-btn"
                  aria-pressed={!isMonthly}
                  onClick={() => handleGranularityChange('quarterly')}
                >
                  Trimestral
                </button>
              </div>
            </div>

            <div className="reports-filter-group">
              <span className="reports-filter-label">Fonte</span>
              <div className="report-segmented" role="group" aria-label="Filtro por fonte">
                {SOURCE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    id={`report-source-${opt.value}`}
                    type="button"
                    className="report-segmented-btn"
                    aria-pressed={filter.sourceFilter === opt.value}
                    onClick={() => handleSourceChange(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Seleção granular por mês/trimestre dentro de cada ano */}
        <div className="reports-periods-section">
          <div className="reports-periods-header">
            <span className="reports-filter-label">
              Filtrar Períodos ({isMonthly ? 'Meses' : 'Trimestres'})
            </span>
            {filter.selectedYears.length > 2 && (
              <button
                id="report-periods-toggle"
                type="button"
                className="glass-button"
                style={{ padding: '5px 10px', fontSize: '0.74rem' }}
                aria-expanded={periodsExpanded}
                onClick={() => setPeriodsExpanded((prev) => !prev)}
              >
                {periodsExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                <span>
                  {periodsExpanded
                    ? 'Ocultar períodos'
                    : `Exibir períodos (${filter.selectedYears.length} anos)`}
                </span>
              </button>
            )}
          </div>

          {periodsExpanded &&
            filter.selectedYears.map((year) => {
              const selected = filter.selectionsByYear[year] ?? [];
              const allYearActive = selected.length === fullIndices.length;
              return (
                <div key={year} className="reports-year-row">
                  <span className="reports-year-tag tabular-nums">{year}</span>
                  <div className="reports-pill-row" role="group" aria-label={`Períodos de ${year}`}>
                    <button
                      id={`report-year-all-${year}`}
                      type="button"
                      className="report-subpill-btn report-subpill-all"
                      aria-pressed={allYearActive}
                      onClick={() => handleToggleYearAllPeriods(year)}
                    >
                      Todos
                    </button>
                    {periodLabels.map((lbl, idx) => (
                      <button
                        key={`${year}-${idx}`}
                        id={`report-period-${year}-${idx}`}
                        type="button"
                        className="report-subpill-btn"
                        aria-pressed={selected.includes(idx)}
                        onClick={() => handleTogglePeriod(year, idx)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
        </div>
      </section>

      {/* 4 KPIs Acumulados do Período */}
      <section className="reports-kpi-grid" aria-label="Acumulados do período selecionado">
        <article className="glass-card report-kpi-card">
          <div className="report-kpi-top">
            <span className="report-kpi-label">Receita do Período</span>
            <span className="report-kpi-icon report-kpi-income" aria-hidden="true">
              <ArrowUpRight size={15} />
            </span>
          </div>
          <div
            id="report-total-income"
            className="report-kpi-value report-kpi-value-income tabular-nums privacy-value"
          >
            {currencyFmt.format(summary.totalIncome)}
          </div>
          <span className="report-kpi-note">
            {filter.sourceFilter === 'card'
              ? 'Não aplicável (Somente Fatura)'
              : 'Entradas ativas no período'}
          </span>
        </article>

        <article className="glass-card report-kpi-card">
          <div className="report-kpi-top">
            <span className="report-kpi-label">Gastos do Período</span>
            <span className="report-kpi-icon report-kpi-expense" aria-hidden="true">
              <ArrowDownRight size={15} />
            </span>
          </div>
          <div
            id="report-total-expenses"
            className="report-kpi-value report-kpi-value-expense tabular-nums privacy-value"
          >
            {currencyFmt.format(summary.totalExpenses)}
          </div>
          <span className="report-kpi-note">
            {filter.sourceFilter === 'card'
              ? 'Fatura líquida (estornos abatidos)'
              : 'Sem itens ignorados ou contagem dupla'}
          </span>
        </article>

        <article className="glass-card report-kpi-card">
          <div className="report-kpi-top">
            <span className="report-kpi-label">Poupança do Período</span>
            <span className="report-kpi-icon report-kpi-neutral" aria-hidden="true">
              <PiggyBank size={15} />
            </span>
          </div>
          <div
            id="report-savings-rate"
            className="report-kpi-value tabular-nums privacy-value"
          >
            {summary.savingsRate.toFixed(1)}%
          </div>
          <span className="report-kpi-note">
            Fluxo líquido:{' '}
            <span className="tabular-nums privacy-value">
              {summary.netFlow >= 0 ? '+' : ''}
              {currencyFmt.format(summary.netFlow)}
            </span>
          </span>
        </article>

        <article className="glass-card report-kpi-card">
          <div className="report-kpi-top">
            <span className="report-kpi-label">Saldo no Fim do Período</span>
            <span className="report-kpi-icon report-kpi-balance" aria-hidden="true">
              <Landmark size={15} />
            </span>
          </div>
          <div
            id="report-ending-balance"
            className="report-kpi-value report-kpi-value-balance tabular-nums privacy-value"
          >
            {currencyFmt.format(summary.endingBalance)}
          </div>
          <span className="report-kpi-note">
            {summary.endingBalancesByAccount.map((acc, idx) => (
              <span key={acc.accountId}>
                {idx > 0 ? ' · ' : ''}
                {acc.name.replace(/^Banco\s+/i, '').slice(0, 8)}:{' '}
                <span className="tabular-nums privacy-value">
                  {currencyFmt.format(acc.balance)}
                </span>
              </span>
            ))}
          </span>
        </article>
      </section>

      {/* Gráfico 1: Fluxo de Caixa Detalhado */}
      <section className="glass-card report-chart-card" aria-labelledby="cashflow-heading">
        <div className="report-chart-head">
          <div>
            <h2 id="cashflow-heading" className="section-heading">
              Fluxo de Caixa Detalhado
            </h2>
            <p className="section-caption">
              Receita vs gastos em barras com a linha do saldo consolidado e divisórias por ano.
            </p>
          </div>
          <span id="report-status-text" className="glass-pill">
            {statusText}
          </span>
        </div>

        {summary.points.length === 0 ? (
          <div className="empty-state">
            Nenhum dado encontrado para a combinação de filtros selecionada. Escolha pelo menos um
            período com lançamentos acima.
          </div>
        ) : (
          <CashFlowChart points={summary.points} theme={resolvedTheme} />
        )}
      </section>

      {/* Gráfico 2: Projeção Holt-Winters Real */}
      <section className="glass-card report-chart-card" aria-labelledby="projection-heading">
        <div className="report-chart-head">
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <h2 id="projection-heading" className="section-heading">
                Estimativa Futura (Projeção Holt-Winters)
              </h2>
              <span className="glass-pill glass-pill-balance">
                <TrendingUp size={12} />
                Intervalo de Confiança: 95%
              </span>
            </div>
            <p className="section-caption" style={{ marginTop: 4 }}>
              Treinada sobre toda a série contínua de saldo consolidado (
              {projection.model.observationsUsed} {isMonthly ? 'meses' : 'trimestres'}).
            </p>
          </div>

          <div className="projection-slider-box">
            <div className="projection-slider-labels">
              <span id="proj-slider-label-min">{isMonthly ? '1 Mês' : '1 Tri'}</span>
              <span id="proj-slider-label-val" className="projection-slider-active tabular-nums">
                {horizonLabel}
              </span>
              <span id="proj-slider-label-max">
                {isMonthly ? `${sliderMax} Meses` : `${sliderMax} Tri`}
              </span>
            </div>
            <input
              id="projection-slider"
              type="range"
              min={1}
              max={sliderMax}
              step={1}
              value={horizon}
              aria-label="Horizonte de projeção"
              className="projection-range"
              onChange={(event) => setHorizon(Number(event.target.value))}
            />
          </div>
        </div>

        {summary.continuousBalanceHistory.length === 0 ? (
          <div className="empty-state">
            Sem histórico contínuo suficiente para gerar a projeção estatística.
          </div>
        ) : (
          <>
            <ProjectionChart timeline={projection} theme={resolvedTheme} />

            {/* 3 Cards de Cenários */}
            <div className="projection-scenarios" aria-label="Cenários da projeção">
              {projection.scenarios.map((sc) => (
                <article
                  key={sc.id}
                  id={`proj-card-${sc.id}`}
                  className="scenario-card"
                >
                  <span className="scenario-label">{sc.label}</span>
                  <div className="scenario-value-row">
                    <span className="scenario-value tabular-nums privacy-value">
                      {currencyFmt.format(sc.finalValue)}
                    </span>
                    <span
                      className={`scenario-delta tabular-nums privacy-value ${
                        sc.deltaPct >= 0 ? 'scenario-delta-pos' : 'scenario-delta-neg'
                      }`}
                    >
                      {sc.deltaPct >= 0 ? '+' : ''}
                      {sc.deltaPct.toFixed(1)}%
                    </span>
                  </div>
                  <span className="report-kpi-note">
                    Previsão para <strong>{sc.targetLabel}</strong> vs saldo atual
                  </span>
                </article>
              ))}
            </div>

            {/* Diagnóstico & Metodologia transparente */}
            <div className="methodology-box" id="holt-winters-diagnostics">
              <div className="methodology-head">
                <strong style={{ color: 'var(--text-primary)' }}>
                  Metodologia: {MODEL_MODE_LABELS[projection.model.mode]}
                </strong>
                <span className="glass-pill tabular-nums">
                  n = {projection.model.observationsUsed}
                </span>
              </div>

              <div className="methodology-metrics">
                <span>α={projection.model.parameters.alpha.toFixed(2)}</span>
                <span>β={projection.model.parameters.beta.toFixed(2)}</span>
                <span>γ={projection.model.parameters.gamma.toFixed(2)}</span>
                <span>φ={projection.model.parameters.phi.toFixed(2)}</span>
                <span className="privacy-value">
                  RMSE={currencyFmt.format(projection.model.rmse)}
                </span>
                <span className="privacy-value">
                  σ={currencyFmt.format(projection.model.residualStdDev)}
                </span>
              </div>

              <p>
                {projection.model.mode === 'additive_seasonal'
                  ? 'Modelo completo com nível, tendência amortecida e sazonalidade anual ajustados automaticamente para minimizar o erro histórico. A faixa sombreada (95%) se abre conforme o horizonte aumenta, refletindo a incerteza real acumulada.'
                  : projection.model.mode === 'linear_trend'
                    ? `Como há menos de 2 ciclos completos (${projection.model.seasonLength * 2} períodos) na série selecionada, o motor usa Holt Linear amortecido (nível + tendência) e ativa sazonalidade automaticamente ao acumular mais histórico.`
                    : 'Série curta demais para estimar tendência ou sazonalidade: exibindo o último saldo conhecido como referência estável.'}
              </p>
            </div>
          </>
        )}
      </section>
        </>
      )}
    </div>
  );
}
