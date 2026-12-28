import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  FileUp,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { APP_VERSION, MONTHS_SHORT_PT } from '@/config/appConfig';
import { DivergentFlowChart } from '@/features/compare/DivergentFlowChart';
import {
  ensureCategoryDefinitions,
  ensureCategoryGroups,
  getCategoryColor,
  getGroupColor,
} from '@/services/analytics/categoryColors';
import { ensureAccountsFromSettings } from '@/services/accounts/accountRegistry';
import {
  buildInitialCompareSelection,
  computeComparison,
  computeStepDifference,
  shiftComparePeriod,
  type CompareGranularity,
  type ComparePeriodRef,
} from '@/services/analytics/compareStats';
import {
  QUARTERS_SHORT_PT,
  getAvailableYears,
  type ReportSourceFilter,
} from '@/services/analytics/reportStats';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type { ModuleId } from '@/types/schemas';
import './ComparePage.css';

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const GRANULARITY_OPTIONS: Array<{ value: CompareGranularity; label: string }> = [
  { value: 'monthly', label: 'Mensal' },
  { value: 'quarterly', label: 'Trimestral' },
  { value: 'yearly', label: 'Anual' },
];

const SOURCE_OPTIONS: Array<{ value: ReportSourceFilter; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'account', label: 'Conta' },
  { value: 'card', label: 'Fatura' },
];

const MONTHLY_TICKS = [1, 3, 6, 9, 12];
const QUARTERLY_TICKS = [1, 2, 3, 4];

interface ComparePageProps {
  onNavigate: (id: ModuleId) => void;
}

export function ComparePage({ onNavigate }: ComparePageProps) {
  const { settings, resolvedTheme } = useSettings();
  const { transactions, pdfFileCount, legacyFileCount, loadDevSampleData } = useFinanceData();
  const accounts = useMemo(() => ensureAccountsFromSettings(settings), [settings]);
  const categoryGroups = useMemo(() => ensureCategoryGroups(settings), [settings]);
  const categoryDefinitions = useMemo(() => ensureCategoryDefinitions(settings), [settings]);

  const availableYears = useMemo(() => getAvailableYears(transactions), [transactions]);
  const dataSignature = useMemo(() => {
    if (transactions.length === 0) return 'empty';
    return `${transactions.length}:${availableYears[0] ?? ''}:${availableYears[availableYears.length - 1] ?? ''}`;
  }, [transactions.length, availableYears]);

  const initial = useMemo(
    () => buildInitialCompareSelection(transactions, 'monthly'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [granularity, setGranularity] = useState<CompareGranularity>('monthly');
  const [sourceFilter, setSourceFilter] = useState<ReportSourceFilter>('all');
  const [diffsViewMode, setDiffsViewMode] = useState<'category' | 'group'>('category');
  const [autoSync, setAutoSync] = useState<boolean>(true);
  const [sliderOffset, setSliderOffset] = useState<number>(initial.sliderOffset);
  const [isCustomDiff, setIsCustomDiff] = useState<boolean>(false);
  const [periodA, setPeriodA] = useState<ComparePeriodRef>(initial.periodA);
  const [periodB, setPeriodB] = useState<ComparePeriodRef>(initial.periodB);
  const prevSigRef = useRef<string>('__init__');

  useEffect(() => {
    if (prevSigRef.current !== dataSignature) {
      prevSigRef.current = dataSignature;
      if (transactions.length > 0) {
        const next = buildInitialCompareSelection(transactions, granularity);
        setPeriodA(next.periodA);
        setPeriodB(next.periodB);
        setSliderOffset(next.sliderOffset);
        setIsCustomDiff(false);
      }
    }
  }, [dataSignature, granularity, transactions]);

  const clampToAvailableYears = (candidate: ComparePeriodRef): ComparePeriodRef => {
    if (availableYears.length === 0) return candidate;
    if (availableYears.includes(candidate.year)) return candidate;
    const minY = availableYears[0];
    const maxY = availableYears[availableYears.length - 1];
    const clampedYear = candidate.year < minY ? minY : candidate.year > maxY ? maxY : candidate.year;
    return { year: clampedYear, index: candidate.index };
  };

  const applySliderOffset = (nextOffset: number, baseA: ComparePeriodRef, g: CompareGranularity) => {
    setSliderOffset(nextOffset);
    setIsCustomDiff(false);
    const nextB = clampToAvailableYears(shiftComparePeriod(baseA, g, -nextOffset));
    setPeriodB(nextB);
  };

  const handleGranularityChange = (nextG: CompareGranularity) => {
    if (nextG === granularity) return;
    setGranularity(nextG);
    const nextInit = buildInitialCompareSelection(transactions, nextG);
    setPeriodA(nextInit.periodA);
    setPeriodB(nextInit.periodB);
    setSliderOffset(nextInit.sliderOffset);
    setIsCustomDiff(false);
  };

  const handleToggleAutoSync = () => {
    const nextSync = !autoSync;
    setAutoSync(nextSync);
    if (nextSync && granularity !== 'yearly') {
      applySliderOffset(sliderOffset, periodA, granularity);
    }
  };

  const handleChangePeriodA = (nextA: ComparePeriodRef) => {
    setPeriodA(nextA);
    if (autoSync && granularity !== 'yearly') {
      const nextB = clampToAvailableYears(shiftComparePeriod(nextA, granularity, -sliderOffset));
      setPeriodB(nextB);
      setIsCustomDiff(false);
    } else if (granularity !== 'yearly') {
      const diff = computeStepDifference(nextA, periodB, granularity);
      const maxSlider = granularity === 'monthly' ? 12 : 4;
      if (diff >= 1 && diff <= maxSlider) {
        setSliderOffset(diff);
        setIsCustomDiff(false);
      } else {
        setIsCustomDiff(true);
      }
    }
  };

  const handleChangePeriodB = (nextB: ComparePeriodRef) => {
    setPeriodB(nextB);
    if (granularity !== 'yearly') {
      const diff = computeStepDifference(periodA, nextB, granularity);
      const maxSlider = granularity === 'monthly' ? 12 : 4;
      if (diff >= 1 && diff <= maxSlider) {
        setSliderOffset(diff);
        setIsCustomDiff(false);
      } else {
        setIsCustomDiff(true);
      }
    }
  };

  const handleSwapPeriods = () => {
    const prevA = periodA;
    const prevB = periodB;
    setPeriodA(prevB);
    setPeriodB(prevA);
    if (granularity !== 'yearly') {
      const diff = computeStepDifference(prevB, prevA, granularity);
      const maxSlider = granularity === 'monthly' ? 12 : 4;
      if (diff >= 1 && diff <= maxSlider) {
        setSliderOffset(diff);
        setIsCustomDiff(false);
      } else {
        setIsCustomDiff(true);
      }
    }
  };

  const result = useMemo(
    () =>
      computeComparison({
        transactions,
        granularity,
        sourceFilter,
        periodA,
        periodB,
        accounts,
        categoryGroups,
        categoryDefinitions,
      }),
    [transactions, granularity, sourceFilter, periodA, periodB, accounts, categoryGroups, categoryDefinitions],
  );

  const sliderMax = granularity === 'monthly' ? 12 : 4;
  const sliderTicks = granularity === 'monthly' ? MONTHLY_TICKS : QUARTERLY_TICKS;
  const periodLabels = granularity === 'monthly' ? MONTHS_SHORT_PT : QUARTERS_SHORT_PT;

  const diffIndicatorText = isCustomDiff
    ? 'Personalizado'
    : granularity === 'monthly'
      ? `${sliderOffset} ${sliderOffset === 1 ? 'Mês' : 'Meses'} de diferença`
      : `${sliderOffset} ${sliderOffset === 1 ? 'Trimestre' : 'Trimestres'} de diferença`;

  const maxBal = Math.max(
    Math.abs(result.periodA.netBalance),
    Math.abs(result.periodB.netBalance),
    1,
  );
  const pctA = Math.round((Math.abs(result.periodA.netBalance) / maxBal) * 100);
  const pctB = Math.round((Math.abs(result.periodB.netBalance) / maxBal) * 100);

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
              <ArrowLeftRight size={12} />
              Ativo na v{APP_VERSION}
            </span>
            <h1 className="page-title">Comparativo</h1>
            <p className="page-subtitle">
              Coloque qualquer <strong>Período A vs B</strong> lado a lado (Mensal, Trimestral ou
              Anual) com sincronização automática de diferença temporal.
            </p>
          </div>
        </header>

        <section className="glass-card compare-empty-card">
          <h2 className="section-heading">Nenhum dado sincronizado ainda</h2>
          <p className="page-subtitle" style={{ marginTop: 0 }}>
            Sincronize seus PDFs e o histórico legado em <strong>Enviar PDF & Sync</strong> para
            comparar meses, trimestres ou anos inteiros lado a lado.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              id="compare-empty-open-upload"
              type="button"
              className="glass-button-primary"
              onClick={() => onNavigate('upload')}
            >
              <FileUp size={15} />
              <span>Abrir Enviar PDF & Sync</span>
            </button>
            {import.meta.env.DEV && (
              <button
                id="btn-compare-load-dev-sample"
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
          <h1 className="page-title">Comparativo</h1>
          <p className="page-subtitle">
            Compare qualquer <strong>Período A</strong> contra <strong>Período B</strong> com
            chave <em>Auto Sinc.</em>, controle de distância no tempo e impacto por categoria.
          </p>
        </div>
      </header>

      {/* Card de Controles */}
      <section className="glass-card compare-controls-card" aria-label="Controles do comparativo">
        <div className="compare-toolbar">
          <div className="compare-segmented" role="group" aria-label="Tipo de período">
            {GRANULARITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                id={`compare-type-${opt.value}`}
                type="button"
                className="compare-segmented-btn"
                aria-pressed={granularity === opt.value}
                onClick={() => handleGranularityChange(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="compare-toolbar-right">
            <div className="compare-segmented" role="group" aria-label="Fonte dos dados">
              {SOURCE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  id={`compare-source-${opt.value}`}
                  type="button"
                  className="compare-segmented-btn"
                  aria-pressed={sourceFilter === opt.value}
                  onClick={() => setSourceFilter(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {granularity !== 'yearly' && (
              <div className="compare-autosync-wrap">
                <span id="compare-autosync-label">Auto Sinc.</span>
                <button
                  id="compare-auto-sync"
                  type="button"
                  role="switch"
                  aria-checked={autoSync}
                  aria-labelledby="compare-autosync-label"
                  className="switch-btn"
                  onClick={handleToggleAutoSync}
                >
                  <span className="switch-thumb" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Seletores A vs B */}
        <div className="compare-selector-row">
          <div className="compare-period-box">
            <span className="compare-period-label">
              <span className="compare-dot-a" aria-hidden="true" />
              Referência (A)
            </span>
            <div
              className={
                granularity === 'yearly' ? 'compare-select-single' : 'compare-select-pair'
              }
            >
              <select
                id="comp-year-a"
                aria-label="Ano de Referência A"
                className="glass-input tabular-nums"
                value={periodA.year}
                onChange={(e) =>
                  handleChangePeriodA({ ...periodA, year: Number(e.target.value) })
                }
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              {granularity !== 'yearly' && (
                <select
                  id="comp-period-a"
                  aria-label="Período de Referência A"
                  className="glass-input"
                  value={periodA.index}
                  onChange={(e) =>
                    handleChangePeriodA({ ...periodA, index: Number(e.target.value) })
                  }
                >
                  {periodLabels.map((lbl, idx) => (
                    <option key={lbl} value={idx}>
                      {lbl}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="compare-center-actions">
            <span className="compare-vs-badge" aria-hidden="true">
              VS
            </span>
            <button
              id="btn-swap-compare"
              type="button"
              className="compare-swap-btn"
              title="Inverter Período A e Período B"
              aria-label="Inverter Período A e Período B"
              onClick={handleSwapPeriods}
            >
              <ArrowLeftRight size={12} />
              <span>A ↔ B</span>
            </button>
          </div>

          <div className="compare-period-box">
            <span className="compare-period-label">
              <span className="compare-dot-b" aria-hidden="true" />
              Comparação (B)
            </span>
            <div
              className={
                granularity === 'yearly' ? 'compare-select-single' : 'compare-select-pair'
              }
            >
              <select
                id="comp-year-b"
                aria-label="Ano de Comparação B"
                className="glass-input tabular-nums"
                value={periodB.year}
                onChange={(e) =>
                  handleChangePeriodB({ ...periodB, year: Number(e.target.value) })
                }
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              {granularity !== 'yearly' && (
                <select
                  id="comp-period-b"
                  aria-label="Período de Comparação B"
                  className="glass-input"
                  value={periodB.index}
                  onChange={(e) =>
                    handleChangePeriodB({ ...periodB, index: Number(e.target.value) })
                  }
                >
                  {periodLabels.map((lbl, idx) => (
                    <option key={lbl} value={idx}>
                      {lbl}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </div>

        {/* Slider de diferença temporal (oculto no modo Anual) */}
        {granularity !== 'yearly' && (
          <div className="compare-slider-box" id="compare-slider-container">
            <div className="compare-slider-head">
              <span className="compare-slider-title">Diferença de tempo</span>
              <span
                id="compare-diff-indicator"
                className={`glass-pill ${isCustomDiff ? '' : 'glass-pill-balance'}`}
              >
                {diffIndicatorText}
              </span>
            </div>
            <div className="compare-slider-ticks tabular-nums">
              {sliderTicks.map((tick) => (
                <span
                  key={tick}
                  className={
                    !isCustomDiff && sliderOffset === tick
                      ? 'compare-slider-tick-active'
                      : undefined
                  }
                >
                  {granularity === 'monthly' ? `${tick}m` : `${tick} Tri`}
                </span>
              ))}
            </div>
            <input
              id="compare-slider"
              type="range"
              min={1}
              max={sliderMax}
              step={1}
              value={sliderOffset}
              aria-label="Diferença de tempo entre Período A e Período B"
              className="compare-range"
              onChange={(e) => applySliderOffset(Number(e.target.value), periodA, granularity)}
            />
          </div>
        )}
      </section>

      {/* Badges de Variação (Receita, Gastos, Saldo) */}
      <section
        id="compare-flow-badges"
        className="compare-badges-grid"
        aria-label="Resumo da variação"
      >
        {result.metrics.map((metric) => {
          const sign = metric.delta > 0 ? '+' : metric.delta < 0 ? '−' : '';
          const Icon = metric.delta >= 0 ? TrendingUp : TrendingDown;
          return (
            <article
              key={metric.id}
              id={`compare-badge-${metric.id}`}
              className="glass-card compare-badge-card"
            >
              <div className="compare-badge-top">
                <span className="compare-slider-title">{metric.label}</span>
                <span
                  className={`compare-badge-pct tabular-nums ${
                    metric.isFavorable ? 'compare-tone-good' : 'compare-tone-bad'
                  }`}
                >
                  <Icon size={17} />
                  {metric.deltaPct >= 0 ? '+' : ''}
                  {metric.deltaPct.toFixed(1)}%
                </span>
              </div>
              <div className="compare-badge-sub tabular-nums privacy-value">
                {sign}
                {currencyFmt.format(Math.abs(metric.delta))} vs {result.periodB.label}
              </div>
              <div className="compare-badge-meta tabular-nums privacy-value">
                A: {currencyFmt.format(metric.valueA)} · B: {currencyFmt.format(metric.valueB)}
              </div>
            </article>
          );
        })}
      </section>

      {/* Card adicional: Taxa de Aporte Real (Poupança Privada) */}
      <article
        id="compare-contribution-card"
        className="glass-card compare-badge-card"
        aria-label="Comparativo de Aporte Real na poupança privada"
        style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
      >
        <div>
          <span className="compare-slider-title">Aporte Real · Poupança Privada (Líquido)</span>
          <div className="compare-badge-meta tabular-nums privacy-value" style={{ marginTop: 4 }}>
            {result.periodA.label}:{' '}
            <strong style={{ color: 'var(--color-income)' }}>
              {currencyFmt.format(result.periodA.netContribution)}
            </strong>{' '}
            ({result.periodA.realContributionRatePct.toFixed(1)}% da receita) ·{' '}
            {result.periodB.label}:{' '}
            <strong>{currencyFmt.format(result.periodB.netContribution)}</strong>{' '}
            ({result.periodB.realContributionRatePct.toFixed(1)}%)
          </div>
        </div>
        <span
          className={`compare-badge-pct tabular-nums ${
            result.contributionDelta.isFavorable ? 'compare-tone-good' : 'compare-tone-bad'
          }`}
          style={{ fontSize: '0.96rem' }}
        >
          {result.contributionDelta.delta >= 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
          {result.contributionDelta.delta >= 0 ? '+' : '−'}
          {currencyFmt.format(Math.abs(result.contributionDelta.delta))} (
          {result.contributionDelta.deltaPct >= 0 ? '+' : ''}
          {result.contributionDelta.deltaPct.toFixed(1)}%)
        </span>
      </article>

      {/* Bento Principal: Gráfico Divergente + Evolução do Saldo */}
      <section className="compare-bento-grid">
        <article className="glass-card compare-panel" aria-labelledby="compare-flow-heading">
          <div>
            <h2 id="compare-flow-heading" className="section-heading">
              Fluxo de Caixa Comparativo
            </h2>
            <p className="section-caption">
              Receitas acima do eixo zero e gastos abaixo, facilitando a comparação visual direta.
            </p>
          </div>
          <DivergentFlowChart
            periodA={result.periodA}
            periodB={result.periodB}
            theme={resolvedTheme}
          />
        </article>

        <article className="glass-card compare-panel" aria-labelledby="compare-balance-heading">
          <div>
            <h2 id="compare-balance-heading" className="section-heading">
              Evolução do Saldo
            </h2>
            <p className="section-caption">
              Resultado líquido (Receita − Gastos) entre {result.periodA.label} e{' '}
              {result.periodB.label}.
            </p>
          </div>

          <div className="balance-cols-stage" id="balance-evolution-container">
            <div className="balance-col-item">
              <span className="balance-col-tag">Ref. ({result.periodA.label})</span>
              <div className="balance-col-track">
                <div
                  className="balance-col-fill balance-col-fill-a"
                  style={{ height: `${Math.max(4, pctA)}%` }}
                />
              </div>
              <span
                className={`balance-col-val tabular-nums privacy-value ${
                  result.periodA.netBalance >= 0
                    ? 'balance-col-val-pos'
                    : 'balance-col-val-neg'
                }`}
              >
                {currencyFmt.format(result.periodA.netBalance)}
              </span>
              <span className="section-caption tabular-nums">{pctA}%</span>
            </div>

            <div className="balance-col-item">
              <span className="balance-col-tag">Comp. ({result.periodB.label})</span>
              <div className="balance-col-track">
                <div
                  className="balance-col-fill balance-col-fill-b"
                  style={{ height: `${Math.max(4, pctB)}%` }}
                />
              </div>
              <span
                className={`balance-col-val tabular-nums privacy-value ${
                  result.periodB.netBalance >= 0
                    ? 'balance-col-val-pos'
                    : 'balance-col-val-neg'
                }`}
              >
                {currencyFmt.format(result.periodB.netBalance)}
              </span>
              <span className="section-caption tabular-nums">{pctB}%</span>
            </div>
          </div>
        </article>
      </section>

      {/* Maiores diferenças por categoria ou grupo */}
      <section className="glass-card compare-panel" aria-labelledby="compare-cats-heading">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
          <div>
            <h2 id="compare-cats-heading" className="section-heading">
              {diffsViewMode === 'group'
                ? 'Principais Diferenças por Grupo'
                : 'Principais Diferenças por Categoria'}
            </h2>
            <p className="section-caption">
              {diffsViewMode === 'group'
                ? `Blocos consolidados de gastos comparando ${result.periodA.label} contra ${result.periodB.label}.`
                : `Onde seus gastos mais subiram ou caíram comparando ${result.periodA.label} contra ${result.periodB.label}.`}
            </p>
          </div>
          <div className="compare-segmented" role="group" aria-label="Modo de agrupamento das diferenças">
            <button
              id="compare-mode-category"
              type="button"
              className="compare-segmented-btn"
              aria-pressed={diffsViewMode === 'category'}
              onClick={() => setDiffsViewMode('category')}
            >
              Por Categoria
            </button>
            <button
              id="compare-mode-group"
              type="button"
              className="compare-segmented-btn"
              aria-pressed={diffsViewMode === 'group'}
              onClick={() => setDiffsViewMode('group')}
            >
              Por Grupo
            </button>
          </div>
        </div>

        {diffsViewMode === 'category' ? (
          result.topCategoryDiffs.length === 0 ? (
            <div className="empty-state">
              Sem despesas registradas para comparar nesses dois períodos.
            </div>
          ) : (
            <div className="compare-cat-list">
              {result.topCategoryDiffs.map((item) => {
                const isIncrease = item.delta > 0;
                return (
                  <div key={item.category} className="compare-cat-row">
                    <span className="compare-cat-name">
                      <span
                        className="compare-cat-dot"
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
                    <span className="compare-cat-values tabular-nums privacy-value">
                      {result.periodA.label}: <strong>{currencyFmt.format(item.amountA)}</strong> ·{' '}
                      {result.periodB.label}: {currencyFmt.format(item.amountB)}
                    </span>
                    <span
                      className={`glass-pill tabular-nums privacy-value ${
                        isIncrease ? 'glass-pill-expense' : 'glass-pill-income'
                      }`}
                    >
                      {isIncrease ? '+' : item.delta < 0 ? '−' : ''}
                      {currencyFmt.format(Math.abs(item.delta))}
                    </span>
                  </div>
                );
              })}
            </div>
          )
        ) : result.topGroupDiffs.length === 0 ? (
          <div className="empty-state">
            Sem despesas registradas para comparar nesses dois períodos.
          </div>
        ) : (
          <div className="compare-group-list">
            {result.topGroupDiffs.map((grp) => {
              const gColor = getGroupColor(grp.groupId, categoryGroups, resolvedTheme);
              const isIncrease = grp.delta > 0;
              return (
                <div
                  key={grp.groupId}
                  className="compare-group-block"
                  style={{ borderLeftColor: gColor }}
                >
                  <div className="compare-cat-row" style={{ padding: 0, borderBottom: 'none' }}>
                    <span className="compare-cat-name">
                      <span className="compare-cat-dot" style={{ backgroundColor: gColor }} />
                      {grp.groupName}
                    </span>
                    <span className="compare-cat-values tabular-nums privacy-value">
                      {result.periodA.label}: <strong>{currencyFmt.format(grp.amountA)}</strong> ·{' '}
                      {result.periodB.label}: {currencyFmt.format(grp.amountB)}
                    </span>
                    <span
                      className={`glass-pill tabular-nums privacy-value ${
                        isIncrease ? 'glass-pill-expense' : 'glass-pill-income'
                      }`}
                    >
                      {isIncrease ? '+' : grp.delta < 0 ? '−' : ''}
                      {currencyFmt.format(Math.abs(grp.delta))}
                    </span>
                  </div>
                  {grp.children.length > 0 && (
                    <div className="compare-group-children">
                      {grp.children.map((child) => {
                        const childInc = child.delta > 0;
                        return (
                          <span key={child.category} className="compare-group-child tabular-nums">
                            <span
                              className="compare-group-child-dot"
                              style={{
                                backgroundColor: getCategoryColor(
                                  child.category,
                                  resolvedTheme,
                                  categoryDefinitions,
                                ),
                              }}
                            />
                            <span>{child.category}</span>
                            <span
                              className="privacy-value"
                              style={{
                                fontWeight: 600,
                                color: childInc
                                  ? 'var(--color-expense)'
                                  : child.delta < 0
                                    ? 'var(--color-income)'
                                    : 'var(--text-tertiary)',
                              }}
                            >
                              {childInc ? '+' : child.delta < 0 ? '−' : ''}
                              {currencyFmt.format(Math.abs(child.delta))}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
