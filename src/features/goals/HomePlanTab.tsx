import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Home,
  Link2,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { HelpTip } from '@/components/ui/HelpTip';
import { MAX_HOME_SCENARIOS } from '@/config/appConfig';
import {
  HomeFinancingChart,
  type FinancingChartMode,
} from '@/features/goals/HomeFinancingChart';
import { HomeRentVsBuyChart } from '@/features/goals/HomeRentVsBuyChart';
import { HomeScenarioModal } from '@/features/goals/HomeScenarioModal';
import type { RunwayStats } from '@/services/analytics/goalStats';
import {
  computeFinancingComparison,
  computeHomePhasesProgress,
  computeRentVsBuyComparison,
  createDefaultHomeScenario,
  extractRealHomeBaseline,
  type HomeStrategyId,
  type RentVsBuyHorizon,
} from '@/services/analytics/homePlanStats';
import type { PortfolioSummary } from '@/services/analytics/portfolioStats';
import { useFinanceData, type GoalUpsertInput } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type { HomeScenario } from '@/types/schemas';
import '@/features/goals/HomePlanTab.css';

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const pct1Fmt = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const PHASE_COLORS = [
  'var(--color-balance)',
  'var(--color-income)',
  'var(--color-warning)',
  'var(--text-secondary)',
];

const STRATEGY_LABELS: Record<HomeStrategyId, string> = {
  buy_now: 'Comprar Financiado agora',
  rent_invest: 'Alugar + Investir diferença',
  wait_bigger_down: 'Esperar c/ entrada maior',
};

const HORIZON_OPTIONS: RentVsBuyHorizon[] = [5, 10, 20, 30];

interface HomePlanTabProps {
  portfolioSummary: PortfolioSummary;
  runway: RunwayStats;
}

export function HomePlanTab({ portfolioSummary, runway }: HomePlanTabProps) {
  const { settings, resolvedTheme } = useSettings();
  const {
    transactions,
    portfolio,
    goals,
    homePlan,
    saveGoal,
    saveHomeScenario,
    deleteHomeScenario,
    setActiveHomeScenario,
    duplicateHomeScenario,
  } = useFinanceData();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingScenario, setEditingScenario] = useState<HomeScenario | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [finChartMode, setFinChartMode] = useState<FinancingChartMode>('balance');
  const [horizonYears, setHorizonYears] = useState<RentVsBuyHorizon>(20);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [syncingGoal, setSyncingGoal] = useState(false);

  const baseline = useMemo(
    () => extractRealHomeBaseline(transactions, settings, portfolio),
    [transactions, settings, portfolio],
  );

  const activeScenarios = useMemo(
    () => homePlan.scenarios.filter((s) => !s.deletedAt),
    [homePlan.scenarios],
  );

  const activeScenario = useMemo(
    () =>
      activeScenarios.find((s) => s.id === homePlan.activeScenarioId) ??
      activeScenarios[0] ??
      null,
    [activeScenarios, homePlan.activeScenarioId],
  );

  const housingBucketBalance = portfolioSummary.bucketTotals.housing ?? 0;

  const phases = useMemo(
    () =>
      activeScenario
        ? computeHomePhasesProgress(activeScenario, housingBucketBalance, runway.monthlyBurn)
        : null,
    [activeScenario, housingBucketBalance, runway.monthlyBurn],
  );

  const financing = useMemo(
    () =>
      activeScenario && phases
        ? computeFinancingComparison(activeScenario, phases, baseline)
        : null,
    [activeScenario, phases, baseline],
  );

  const rentVsBuy = useMemo(
    () =>
      activeScenario && phases && financing
        ? computeRentVsBuyComparison(activeScenario, phases, financing, horizonYears)
        : null,
    [activeScenario, phases, financing, horizonYears],
  );

  const comparisonRows = useMemo(
    () =>
      activeScenarios.map((s) => {
        const ph = computeHomePhasesProgress(s, housingBucketBalance, runway.monthlyBurn);
        const fin = computeFinancingComparison(s, ph, baseline);
        return { scenario: s, phases: ph, financing: fin };
      }),
    [activeScenarios, housingBucketBalance, runway.monthlyBurn, baseline],
  );

  const defaultDraft = useMemo(
    () => createDefaultHomeScenario(baseline, 'ready', activeScenarios.length),
    [baseline, activeScenarios.length],
  );

  const showFeedback = (msg: string) => {
    setFeedbackMsg(msg);
    window.setTimeout(() => {
      setFeedbackMsg((curr) => (curr === msg ? null : curr));
    }, 3400);
  };

  const patchActive = (patch: Partial<HomeScenario>) => {
    if (!activeScenario) return;
    saveHomeScenario({
      ...activeScenario,
      ...patch,
      id: activeScenario.id,
    });
  };

  const handleSyncGoal = async () => {
    if (!activeScenario || !phases) return;
    setSyncingGoal(true);
    try {
      const existingGoal = activeScenario.linkedGoalId
        ? goals.find((g) => g.id === activeScenario.linkedGoalId)
        : undefined;
      const input: GoalUpsertInput = {
        id: existingGoal?.id,
        title: `Casa Própria · ${activeScenario.name}`,
        targetAmount: phases.totalTargetToday,
        currentAmount: 0,
        monthlyContribution:
          activeScenario.monthlyContribution > 0 ? activeScenario.monthlyContribution : undefined,
        annualYieldPct:
          activeScenario.investmentYieldAnnualPct > 0
            ? activeScenario.investmentYieldAnnualPct
            : undefined,
        priority: 'alta',
        icon: 'home',
        allocationMode: 'portfolio_bucket',
        linkedBucket: 'housing',
        trackRealBalance: false,
        notes: `Meta composta (4 fases: Entrada, ITBI/Registro, Reserva Pós-Compra e Reforma) vinculada ao balde Casa Própria da Carteira.`,
      };
      const saved = await saveGoal(input);
      if (saved.id !== activeScenario.linkedGoalId) {
        patchActive({ linkedGoalId: saved.id });
      }
      showFeedback(
        existingGoal
          ? 'Meta vinculada atualizada na aba Objetivos.'
          : 'Meta criada na aba Objetivos vinculada ao balde Casa Própria.',
      );
    } finally {
      setSyncingGoal(false);
    }
  };

  const hasExtra =
    Boolean(activeScenario) &&
    ((activeScenario?.extraMonthlyAmortization ?? 0) > 0 ||
      Boolean(activeScenario?.useFgtsEvery24Months && (activeScenario?.fgtsMonthlyDeposit ?? 0) > 0));

  return (
    <div id="home-plan-tab-root" className="home-plan-stack">
      {feedbackMsg && (
        <div
          className="glass-surface"
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--radius-md)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: '0.84rem',
            color: 'var(--color-income)',
          }}
        >
          <Check size={15} style={{ flexShrink: 0 }} />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Barra de cenários */}
      <div className="glass-surface home-scenario-bar">
        <div className="home-scenario-pills" role="group" aria-label="Cenários da Casa Própria">
          {activeScenarios.length === 0 ? (
            <span className="section-caption">Nenhum cenário salvo ainda</span>
          ) : (
            activeScenarios.map((s) => (
              <button
                key={s.id}
                id={`home-scenario-pill-${s.id}`}
                type="button"
                className="home-scenario-pill"
                aria-pressed={activeScenario?.id === s.id}
                onClick={() => setActiveHomeScenario(s.id)}
              >
                <Home size={13} style={{ flexShrink: 0 }} />
                <span>{s.name}</span>
              </button>
            ))
          )}
        </div>

        <div className="home-actions-row">
          {activeScenario && (
            <>
              <button
                id="btn-sync-home-goal"
                type="button"
                className="glass-button"
                disabled={syncingGoal}
                onClick={() => void handleSyncGoal()}
                style={{ padding: '7px 12px', fontSize: '0.8rem' }}
              >
                <Link2 size={14} style={{ flexShrink: 0 }} />
                <span>
                  {activeScenario.linkedGoalId
                    ? 'Atualizar Meta em Objetivos'
                    : 'Criar Meta em Objetivos'}
                </span>
              </button>

              <button
                id="btn-edit-home-scenario"
                type="button"
                className="glass-icon-btn"
                aria-label="Editar cenário ativo"
                title="Editar cenário"
                onClick={() => {
                  setEditingScenario(activeScenario);
                  setIsModalOpen(true);
                }}
              >
                <Edit3 size={14} />
              </button>

              {activeScenarios.length < MAX_HOME_SCENARIOS && (
                <button
                  id="btn-duplicate-home-scenario"
                  type="button"
                  className="glass-icon-btn"
                  aria-label="Duplicar cenário ativo"
                  title="Duplicar cenário"
                  onClick={() => {
                    const copy = duplicateHomeScenario(activeScenario.id);
                    if (copy) showFeedback(`Cenário "${copy.name}" duplicado.`);
                  }}
                >
                  <Copy size={14} />
                </button>
              )}

              {confirmDeleteId === activeScenario.id ? (
                <button
                  id="btn-confirm-delete-home-scenario"
                  type="button"
                  className="glass-button"
                  style={{
                    padding: '6px 10px',
                    fontSize: '0.76rem',
                    color: 'var(--color-expense)',
                    borderColor: 'var(--color-expense)',
                  }}
                  onClick={() => {
                    deleteHomeScenario(activeScenario.id);
                    setConfirmDeleteId(null);
                    showFeedback(`Cenário "${activeScenario.name}" removido.`);
                  }}
                >
                  Confirmar
                </button>
              ) : (
                <button
                  id="btn-delete-home-scenario"
                  type="button"
                  className="glass-icon-btn"
                  aria-label="Excluir cenário ativo"
                  title="Excluir cenário"
                  onClick={() => setConfirmDeleteId(activeScenario.id)}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </>
          )}

          {activeScenarios.length < MAX_HOME_SCENARIOS && (
            <button
              id="btn-new-home-scenario"
              type="button"
              className="glass-button-primary"
              style={{ padding: '7px 14px', fontSize: '0.82rem' }}
              onClick={() => {
                setEditingScenario(null);
                setIsModalOpen(true);
              }}
            >
              <Plus size={15} style={{ flexShrink: 0 }} />
              <span>Novo Cenário</span>
            </button>
          )}
        </div>
      </div>

      {!activeScenario || !phases || !financing || !rentVsBuy ? (
        <section className="glass-card home-section-card" style={{ alignItems: 'flex-start' }}>
          <h2 className="section-heading">Comece seu Planejamento da Casa Própria</h2>
          <p className="section-caption" style={{ margin: 0, maxWidth: 520 }}>
            Crie até {MAX_HOME_SCENARIOS} cenários lado a lado. Os dados atuais de renda, aluguel,
            parcelas e índices da Carteira são pré-preenchidos automaticamente.
          </p>
          <button
            id="btn-create-first-home-scenario"
            type="button"
            className="glass-button-primary"
            onClick={() => {
              setEditingScenario(null);
              setIsModalOpen(true);
            }}
          >
            <Plus size={15} style={{ flexShrink: 0 }} />
            <span>Criar primeiro cenário</span>
          </button>
        </section>
      ) : (
        <>
          {/* SEÇÃO 1: Meta Composta em 4 Fases */}
          <section className="glass-card home-section-card" aria-labelledby="home-phases-heading">
            <div className="home-section-head">
              <div>
                <h2 id="home-phases-heading" className="section-heading title-with-help">
                  <span>1. Meta Composta em 4 Fases — {activeScenario.name}</span>
                  <HelpTip label="4 Fases da Casa Própria">
                    O <strong>FGTS</strong> abate a Entrada primeiro; em seguida, o balde{' '}
                    <strong>Médio Prazo · Casa Própria</strong> da Carteira (
                    <span className="privacy-value tabular-nums">
                      {currencyFmt.format(housingBucketBalance)}
                    </span>
                    ) preenche as 4 fases em cascata sem tocar na sua reserva de emergência.
                  </HelpTip>
                </h2>
              </div>

              <div className="goals-segmented" role="group" aria-label="Tipo de compra">
                <button
                  id="home-mode-ready"
                  type="button"
                  className="goals-segmented-btn"
                  aria-pressed={activeScenario.mode === 'ready'}
                  onClick={() => patchActive({ mode: 'ready', constructionMonths: 0 })}
                >
                  Pronto (IPCA)
                </button>
                <button
                  id="home-mode-off_plan"
                  type="button"
                  className="goals-segmented-btn"
                  aria-pressed={activeScenario.mode === 'off_plan'}
                  onClick={() =>
                    patchActive({
                      mode: 'off_plan',
                      constructionMonths:
                        activeScenario.constructionMonths > 0
                          ? activeScenario.constructionMonths
                          : 24,
                    })
                  }
                >
                  Na Planta (INCC)
                </button>
              </div>
            </div>

            <div className="home-kpi-grid">
              <div className="home-kpi-box">
                <span className="home-kpi-label">Total das 4 Fases (hoje)</span>
                <strong id="home-kpi-target" className="home-kpi-value tabular-nums privacy-value">
                  {currencyFmt.format(phases.totalTargetToday)}
                </strong>
                <span className="section-caption">
                  Imóvel: {currencyFmt.format(activeScenario.propertyPrice)}
                </span>
              </div>

              <div className="home-kpi-box">
                <span className="home-kpi-label">Acumulado (Balde + FGTS)</span>
                <strong
                  id="home-kpi-covered"
                  className="home-kpi-value tabular-nums privacy-value"
                  style={{ color: 'var(--color-income)' }}
                >
                  {currencyFmt.format(phases.totalCoveredToday)}
                </strong>
                <span className="section-caption tabular-nums">
                  {pct1Fmt.format(phases.overallProgressPct)}% concluído
                </span>
              </div>

              <div className="home-kpi-box">
                <span className="home-kpi-label">Falta Acumular</span>
                <strong
                  id="home-kpi-remaining"
                  className="home-kpi-value tabular-nums privacy-value"
                  style={{ color: 'var(--color-balance)' }}
                >
                  {currencyFmt.format(phases.totalRemainingToday)}
                </strong>
                <span className="section-caption">
                  {activeScenario.mode === 'off_plan' && phases.inccConstructionAdjustment > 0
                    ? `INCC obra: +${currencyFmt.format(phases.inccConstructionAdjustment)}`
                    : 'Sem correção de obra'}
                </span>
              </div>

              <div className="home-kpi-box">
                <span className="home-kpi-label">
                  Prazo c/ {activeScenario.mode === 'off_plan' ? 'INCC' : 'IPCA'}
                </span>
                <strong id="home-kpi-eta" className="home-kpi-value tabular-nums">
                  {phases.monthsToComplete === 0
                    ? 'Pronto!'
                    : phases.monthsToComplete !== null
                      ? `${phases.monthsToComplete}m`
                      : '> 30 anos'}
                </strong>
                <span className="section-caption">
                  {phases.projectedCompletionLabel ?? 'Ajuste aporte mensal'}
                </span>
              </div>
            </div>

            <div className="home-phases-list">
              {phases.phases.map((phase, idx) => (
                <div key={phase.id} id={`home-phase-${phase.id}`} className="home-phase-card">
                  <div className="home-phase-top">
                    <div>
                      <div className="home-phase-title">{phase.title}</div>
                      <div className="section-caption">{phase.subtitle}</div>
                    </div>
                    <span
                      className={`glass-pill ${phase.isComplete ? 'glass-pill-income' : ''}`}
                    >
                      {pct1Fmt.format(phase.progressPct)}%
                    </span>
                  </div>

                  <div className="home-phase-track">
                    <div
                      className="home-phase-fill"
                      style={{
                        width: `${Math.min(100, phase.progressPct)}%`,
                        backgroundColor: phase.isComplete
                          ? 'var(--color-income)'
                          : PHASE_COLORS[idx] ?? 'var(--color-balance)',
                      }}
                    />
                  </div>

                  <div className="home-phase-meta">
                    <span className="privacy-value tabular-nums">
                      Coberto: <strong>{currencyFmt.format(phase.coveredAmount)}</strong> de{' '}
                      {currencyFmt.format(phase.targetAmount)}
                      {phase.fgtsApplied > 0
                        ? ` (FGTS: ${currencyFmt.format(phase.fgtsApplied)})`
                        : ''}
                    </span>
                    <span className="privacy-value tabular-nums">
                      {phase.isComplete
                        ? 'Fase concluída'
                        : `Falta ${currencyFmt.format(phase.remainingAmount)}`}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="home-quick-controls">
              <div className="home-inline-field">
                <label htmlFor="home-quick-fgts">Saldo FGTS (R$)</label>
                <input
                  id="home-quick-fgts"
                  type="number"
                  min="0"
                  step="500"
                  className="glass-input tabular-nums"
                  value={activeScenario.fgtsBalance}
                  onChange={(e) =>
                    patchActive({ fgtsBalance: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </div>
              <div className="home-inline-field">
                <label htmlFor="home-quick-contrib">Aporte Mensal (R$)</label>
                <input
                  id="home-quick-contrib"
                  type="number"
                  min="0"
                  step="100"
                  className="glass-input tabular-nums"
                  value={activeScenario.monthlyContribution}
                  onChange={(e) =>
                    patchActive({ monthlyContribution: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </div>
              <div className="home-inline-field">
                <label htmlFor="home-quick-index">
                  {activeScenario.mode === 'off_plan' ? 'INCC (% a.a.)' : 'IPCA (% a.a.)'}
                </label>
                <input
                  id="home-quick-index"
                  type="number"
                  min="-10"
                  max="40"
                  step="0.1"
                  className="glass-input tabular-nums"
                  value={activeScenario.priceIndexAnnualPct}
                  onChange={(e) =>
                    patchActive({ priceIndexAnnualPct: Number(e.target.value) || 0 })
                  }
                />
              </div>
              {activeScenario.mode === 'off_plan' && (
                <div className="home-inline-field">
                  <label htmlFor="home-quick-const">Meses de Obra</label>
                  <input
                    id="home-quick-const"
                    type="number"
                    min="0"
                    max="120"
                    step="1"
                    className="glass-input tabular-nums"
                    value={activeScenario.constructionMonths}
                    onChange={(e) =>
                      patchActive({
                        constructionMonths: Math.max(0, Math.round(Number(e.target.value) || 0)),
                      })
                    }
                  />
                </div>
              )}
            </div>
          </section>

          {/* SEÇÃO 2: Simulador de Financiamento (SAC × PRICE + FGTS) */}
          <section className="glass-card home-section-card" aria-labelledby="home-fin-heading">
            <div className="home-section-head">
              <div>
                <h2 id="home-fin-heading" className="section-heading title-with-help">
                  <span>2. Simulador de Financiamento (SAC × PRICE + FGTS)</span>
                  <HelpTip label="SAC, PRICE e TR">
                    No <strong>SAC</strong> as parcelas começam mais altas e caem ao longo do tempo,
                    gerando menos juros no total. Na <strong>PRICE</strong> as parcelas são fixas
                    (corrigidas apenas pela TR). Amortizações extras e o uso do FGTS a cada 24 meses
                    podem reduzir o prazo ou a parcela.
                  </HelpTip>
                </h2>
                <p className="section-caption">
                  Valor financiado estimado:{' '}
                  <strong className="privacy-value tabular-nums">
                    {currencyFmt.format(financing.principal)}
                  </strong>{' '}
                  · {activeScenario.financingTermMonths} meses · Juros{' '}
                  {pct1Fmt.format(activeScenario.interestRateAnnualPct)}% a.a. + TR{' '}
                  {pct1Fmt.format(activeScenario.trAnnualPct)}% a.a.
                </p>
              </div>
              <div className="goals-segmented" role="group" aria-label="Modo de amortização extra">
                <button
                  id="home-amort-term"
                  type="button"
                  className="goals-segmented-btn"
                  aria-pressed={activeScenario.extraAmortizationMode === 'reduce_term'}
                  onClick={() => patchActive({ extraAmortizationMode: 'reduce_term' })}
                >
                  Reduzir Prazo
                </button>
                <button
                  id="home-amort-installment"
                  type="button"
                  className="goals-segmented-btn"
                  aria-pressed={activeScenario.extraAmortizationMode === 'reduce_installment'}
                  onClick={() => patchActive({ extraAmortizationMode: 'reduce_installment' })}
                >
                  Reduzir Parcela
                </button>
              </div>
            </div>

            {/* Banner Regra dos 30% */}
            <div
              id="home-rule-30-banner"
              className={`home-rule-banner home-rule-${financing.incomeRuleStatus}`}
              role="status"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                {financing.incomeRuleStatus === 'safe' ? (
                  <CheckCircle2 size={18} style={{ flexShrink: 0, color: 'var(--color-income)' }} />
                ) : financing.incomeRuleStatus === 'warning' ? (
                  <AlertTriangle size={18} style={{ flexShrink: 0, color: 'var(--color-warning)' }} />
                ) : (
                  <ShieldAlert size={18} style={{ flexShrink: 0, color: 'var(--color-expense)' }} />
                )}
                <div>
                  <strong>
                    Regra dos 30%: {pct1Fmt.format(financing.financingOnlyPct)}% só parcela ·{' '}
                    {pct1Fmt.format(financing.combinedPct)}% c/ parcelas do cartão
                  </strong>
                  <div className="section-caption">
                    {financing.incomeRuleMessage} (Renda base:{' '}
                    {currencyFmt.format(financing.effectiveIncome)} · Parcelas cartão:{' '}
                    {currencyFmt.format(financing.activeCardInstallmentsMonthly)}/mês)
                  </div>
                </div>
              </div>
            </div>

            {/* Cards lado a lado SAC vs PRICE */}
            <div className="home-fin-grid">
              {(
                [
                  {
                    id: 'sac' as const,
                    title: 'SAC (Parcelas Decrescentes)',
                    base: financing.sacBase,
                    extra: financing.sacWithExtra,
                  },
                  {
                    id: 'price' as const,
                    title: 'PRICE (Parcelas Fixas)',
                    base: financing.priceBase,
                    extra: financing.priceWithExtra,
                  },
                ]
              ).map((item) => (
                <button
                  key={item.id}
                  id={`home-sys-${item.id}`}
                  type="button"
                  className="home-system-card"
                  aria-pressed={activeScenario.preferredSystem === item.id}
                  onClick={() => patchActive({ preferredSystem: item.id })}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: '0.94rem', color: 'var(--text-primary)' }}>
                      {item.title}
                    </strong>
                    <span
                      className={`glass-pill ${
                        activeScenario.preferredSystem === item.id ? 'glass-pill-balance' : ''
                      }`}
                    >
                      {activeScenario.preferredSystem === item.id ? 'Selecionado' : 'Selecionar'}
                    </span>
                  </div>

                  <div className="home-system-metrics">
                    <div>
                      <span className="home-kpi-label">1ª Parcela</span>
                      <div className="privacy-value tabular-nums" style={{ fontWeight: 700, fontSize: '1.08rem' }}>
                        {currencyFmt.format(item.base.firstInstallment)}
                      </div>
                    </div>
                    <div>
                      <span className="home-kpi-label">Última Parcela</span>
                      <div className="privacy-value tabular-nums" style={{ fontWeight: 600 }}>
                        {currencyFmt.format(item.base.lastInstallment)}
                      </div>
                    </div>
                    <div>
                      <span className="home-kpi-label">Total de Juros</span>
                      <div className="privacy-value tabular-nums" style={{ fontWeight: 600, color: 'var(--color-expense)' }}>
                        {currencyFmt.format(item.base.totalInterest)}
                      </div>
                    </div>
                    <div>
                      <span className="home-kpi-label">Total Pago (c/ taxas)</span>
                      <div className="privacy-value tabular-nums" style={{ fontWeight: 600 }}>
                        {currencyFmt.format(item.base.totalPaid)}
                      </div>
                    </div>
                  </div>

                  {hasExtra && (
                    <span className="glass-pill glass-pill-income" style={{ alignSelf: 'flex-start' }}>
                      c/ Amortização: -{item.extra.monthsSaved}m · Economia{' '}
                      {currencyFmt.format(item.extra.interestSaved)}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="home-quick-controls">
              <div className="home-inline-field">
                <label htmlFor="home-extra-amort-input">Amortização Extra (R$/mês)</label>
                <input
                  id="home-extra-amort-input"
                  type="number"
                  min="0"
                  step="50"
                  className="glass-input tabular-nums"
                  value={activeScenario.extraMonthlyAmortization}
                  onChange={(e) =>
                    patchActive({
                      extraMonthlyAmortization: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                />
              </div>

              <label className="home-checkbox-row" style={{ paddingBottom: 8 }}>
                <input
                  id="home-fgts-24m-toggle"
                  type="checkbox"
                  checked={activeScenario.useFgtsEvery24Months}
                  onChange={(e) => patchActive({ useFgtsEvery24Months: e.target.checked })}
                />
                <span>Amortizar FGTS a cada 24 meses</span>
              </label>

              <div className="goals-segmented" style={{ marginLeft: 'auto' }} role="group" aria-label="Modo do gráfico de financiamento">
                <button
                  id="btn-fin-chart-balance"
                  type="button"
                  className="goals-segmented-btn"
                  aria-pressed={finChartMode === 'balance'}
                  onClick={() => setFinChartMode('balance')}
                >
                  Saldo Devedor
                </button>
                <button
                  id="btn-fin-chart-installment"
                  type="button"
                  className="goals-segmented-btn"
                  aria-pressed={finChartMode === 'installment'}
                  onClick={() => setFinChartMode('installment')}
                >
                  Parcela Mensal
                </button>
              </div>
            </div>

            <HomeFinancingChart
              sacBase={financing.sacBase}
              priceBase={financing.priceBase}
              selectedWithExtra={financing.selectedWithExtra}
              hasExtra={hasExtra}
              mode={finChartMode}
              theme={resolvedTheme}
            />
          </section>

          {/* SEÇÃO 3: Comparativo Estratégico (3 Caminhos) */}
          <section className="glass-card home-section-card" aria-labelledby="home-strategy-heading">
            <div className="home-section-head">
              <div>
                <h2 id="home-strategy-heading" className="section-heading title-with-help">
                  <span>3. Alugar + Investir × Comprar × Esperar</span>
                  <HelpTip label="Alugar × Comprar × Esperar">
                    Compara os 3 caminhos partindo do mesmo capital inicial (
                    {currencyFmt.format(rentVsBuy.initialCashCapital)}) e do mesmo orçamento mensal
                    ao longo de {horizonYears} anos.
                  </HelpTip>
                </h2>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <span id="home-breakeven-pill" className="glass-pill glass-pill-balance">
                  {rentVsBuy.breakevenYearBuyVsRent !== null
                    ? `Ponto de virada: Ano ${rentVsBuy.breakevenYearBuyVsRent}`
                    : `Alugar vence até o Ano ${horizonYears}`}
                </span>
                <div className="goals-segmented" role="group" aria-label="Horizonte de comparação">
                  {HORIZON_OPTIONS.map((h) => (
                    <button
                      key={h}
                      id={`home-horizon-${h}`}
                      type="button"
                      className="goals-segmented-btn"
                      aria-pressed={horizonYears === h}
                      onClick={() => setHorizonYears(h)}
                    >
                      {h}a
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="home-strategy-grid">
              {(
                [
                  {
                    id: 'buy_now' as const,
                    value: rentVsBuy.finalSummary.buyNow,
                    note: `Imóvel valorizado − saldo devedor + sobras investidas`,
                  },
                  {
                    id: 'rent_invest' as const,
                    value: rentVsBuy.finalSummary.rentInvest,
                    note: `Aluguel ${currencyFmt.format(activeScenario.currentRentMonthly)}/mês + diferença rendendo`,
                  },
                  {
                    id: 'wait_bigger_down' as const,
                    value: rentVsBuy.finalSummary.waitBiggerDown,
                    note: `Espera ${activeScenario.waitYears}a (entrada ~${pct1Fmt.format(rentVsBuy.waitDownPaymentPct)}%)`,
                  },
                ]
              ).map((st) => {
                const isBest = rentVsBuy.finalSummary.bestStrategy === st.id;
                return (
                  <article
                    key={st.id}
                    className={`home-strategy-card ${isBest ? 'home-strategy-best' : ''}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span className="home-kpi-label">{STRATEGY_LABELS[st.id]}</span>
                      {isBest && <span className="glass-pill glass-pill-income">Melhor</span>}
                    </div>
                    <strong className="home-kpi-value tabular-nums privacy-value">
                      {currencyFmt.format(st.value)}
                    </strong>
                    <span className="section-caption">{st.note}</span>
                  </article>
                );
              })}
            </div>

            <div className="home-quick-controls">
              <div className="home-inline-field">
                <label htmlFor="home-quick-rent">Aluguel Atual (R$)</label>
                <input
                  id="home-quick-rent"
                  type="number"
                  min="0"
                  step="50"
                  className="glass-input tabular-nums"
                  value={activeScenario.currentRentMonthly}
                  onChange={(e) =>
                    patchActive({ currentRentMonthly: Math.max(0, Number(e.target.value) || 0) })
                  }
                />
              </div>
              <div className="home-inline-field">
                <label htmlFor="home-quick-yield">Carteira Líq. (% a.a.)</label>
                <input
                  id="home-quick-yield"
                  type="number"
                  min="0"
                  max="40"
                  step="0.1"
                  className="glass-input tabular-nums"
                  value={activeScenario.investmentYieldAnnualPct}
                  onChange={(e) =>
                    patchActive({
                      investmentYieldAnnualPct: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                />
              </div>
              <div className="home-inline-field">
                <label htmlFor="home-quick-apprec">Valorização (% a.a.)</label>
                <input
                  id="home-quick-apprec"
                  type="number"
                  min="-10"
                  max="40"
                  step="0.1"
                  className="glass-input tabular-nums"
                  value={activeScenario.propertyAppreciationAnnualPct}
                  onChange={(e) =>
                    patchActive({ propertyAppreciationAnnualPct: Number(e.target.value) || 0 })
                  }
                />
              </div>
              <div className="home-inline-field">
                <label htmlFor="home-quick-wait">Esperar (anos)</label>
                <select
                  id="home-quick-wait"
                  className="glass-input"
                  value={activeScenario.waitYears}
                  onChange={(e) => patchActive({ waitYears: Number(e.target.value) || 2 })}
                >
                  {[1, 2, 3, 4, 5].map((y) => (
                    <option key={y} value={y}>
                      {y} ano{y > 1 ? 's' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <HomeRentVsBuyChart
              points={rentVsBuy.yearlySeries}
              waitYears={activeScenario.waitYears}
              theme={resolvedTheme}
            />
          </section>

          {/* SEÇÃO 4: Comparativo Lado a Lado dos Cenários */}
          {comparisonRows.length >= 2 && (
            <section className="glass-card home-section-card" aria-labelledby="home-compare-heading">
              <div>
                <h2 id="home-compare-heading" className="section-heading">
                  4. Comparação Lado a Lado ({comparisonRows.length} cenários)
                </h2>
              </div>

              <div className="home-table-wrap">
                <table className="home-table">
                  <thead>
                    <tr>
                      <th>Cenário</th>
                      <th>Tipo</th>
                      <th className="is-num">Imóvel</th>
                      <th className="is-num">Meta 4 Fases</th>
                      <th className="is-num">Progresso</th>
                      <th className="is-num">1ª Parcela</th>
                      <th className="is-num">Regra 30%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparisonRows.map(({ scenario: s, phases: ph, financing: fin }) => (
                      <tr
                        key={s.id}
                        style={{
                          cursor: 'pointer',
                          background:
                            activeScenario.id === s.id ? 'var(--bg-subtle)' : undefined,
                        }}
                        onClick={() => setActiveHomeScenario(s.id)}
                      >
                        <td>
                          <strong>{s.name}</strong>
                        </td>
                        <td>
                          <span className="glass-pill">
                            {s.mode === 'off_plan' ? 'Planta (INCC)' : 'Pronto (IPCA)'}
                          </span>
                        </td>
                        <td className="is-num tabular-nums privacy-value">
                          {currencyFmt.format(s.propertyPrice)}
                        </td>
                        <td className="is-num tabular-nums privacy-value">
                          {currencyFmt.format(ph.totalTargetToday)}
                        </td>
                        <td className="is-num tabular-nums">
                          {pct1Fmt.format(ph.overallProgressPct)}%
                        </td>
                        <td className="is-num tabular-nums privacy-value">
                          {currencyFmt.format(fin.selectedBase.firstInstallment)}
                        </td>
                        <td className="is-num">
                          <span
                            className={`glass-pill ${
                              fin.incomeRuleStatus === 'safe'
                                ? 'glass-pill-income'
                                : fin.incomeRuleStatus === 'warning'
                                  ? 'glass-pill-warning'
                                  : 'glass-pill-expense'
                            }`}
                          >
                            {pct1Fmt.format(fin.combinedPct)}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      <HomeScenarioModal
        isOpen={isModalOpen}
        editingScenario={editingScenario}
        defaultDraft={defaultDraft}
        onClose={() => {
          setIsModalOpen(false);
          setEditingScenario(null);
        }}
        onSave={(input) => {
          saveHomeScenario(input);
          showFeedback(
            editingScenario
              ? `Cenário "${input.name}" atualizado.`
              : `Cenário "${input.name}" criado com sucesso.`,
          );
        }}
      />
    </div>
  );
}
