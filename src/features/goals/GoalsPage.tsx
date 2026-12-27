import { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  Edit3,
  Flame,
  Home,
  Plus,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { GoalCoverImage } from '@/features/goals/GoalCoverImage';
import { GoalFormModal } from '@/features/goals/GoalFormModal';
import { HomePlanTab } from '@/features/goals/HomePlanTab';
import { PortfolioTab } from '@/features/goals/PortfolioTab';
import { SimulatorsPanel } from '@/features/goals/SimulatorsPanel';
import {
  computeContributionCapacity,
  getEffectiveAllocationConfig,
} from '@/services/analytics/allocationStats';
import {
  computeGoalProjection,
  computeRunwayStats,
  computeWealthAllocationSummary,
  type RunwayMode,
  type RunwayStatus,
} from '@/services/analytics/goalStats';
import {
  computePortfolioSummary,
  PORTFOLIO_BUCKET_LABELS,
} from '@/services/analytics/portfolioStats';
import { useFinanceData, type GoalUpsertInput } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type { FinancialGoal, GoalPriority, ModuleId } from '@/types/schemas';
import '@/features/reports/AllocationAndBudgetTab.css';
import '@/features/goals/GoalsPage.css';

type GoalsMainTab = 'list' | 'portfolio' | 'home' | 'simulators';
type PriorityFilter = 'all' | GoalPriority;

interface GoalsPageProps {
  onNavigate?: (moduleId: ModuleId) => void;
}

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const number1Fmt = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const PRIORITY_META: Record<GoalPriority, { label: string; pillClass: string; order: number }> = {
  alta: { label: 'Prioridade Alta', pillClass: 'glass-pill-expense', order: 0 },
  media: { label: 'Prioridade Média', pillClass: 'glass-pill-warning', order: 1 },
  baixa: { label: 'Prioridade Baixa', pillClass: 'glass-pill-income', order: 2 },
};

const RUNWAY_PILL_CLASS: Record<RunwayStatus, string> = {
  critical: 'glass-pill-expense',
  attention: 'glass-pill-warning',
  healthy: 'glass-pill-balance',
  excellent: 'glass-pill-income',
};

const RUNWAY_FLOOR_OPTIONS = [3, 6, 9, 12] as const;

function formatTargetDatePt(isoDate?: string): string | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function GoalsPage({ onNavigate }: GoalsPageProps) {
  const { settings, setRunwayTargetMonths } = useSettings();
  const {
    transactions,
    goals,
    portfolio,
    homePlan,
    saveGoal,
    addGoalContribution,
    deleteGoal,
    loadDevSampleData,
  } = useFinanceData();

  const [runwayMode, setRunwayMode] = useState<RunwayMode>('lifestyle');
  const [activeTab, setActiveTab] = useState<GoalsMainTab>('list');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');

  useEffect(() => {
    try {
      const requested = sessionStorage.getItem('mf_goals_tab');
      if (
        requested === 'list' ||
        requested === 'portfolio' ||
        requested === 'home' ||
        requested === 'simulators'
      ) {
        setActiveTab(requested);
        sessionStorage.removeItem('mf_goals_tab');
      }
    } catch {
      // ignora se sessionStorage não estiver disponível
    }
  }, []);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<FinancialGoal | null>(null);
  const [modalPrefill, setModalPrefill] = useState<Partial<GoalUpsertInput> | null>(null);

  const [quickContribGoalId, setQuickContribGoalId] = useState<string | null>(null);
  const [quickContribValue, setQuickContribValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const allocCfg = useMemo(() => getEffectiveAllocationConfig(settings), [settings]);

  const portfolioSummary = useMemo(
    () => computePortfolioSummary(portfolio),
    [portfolio],
  );

  const runway = useMemo(
    () => computeRunwayStats(transactions, settings, runwayMode, portfolioSummary.liquidD0Total),
    [transactions, settings, runwayMode, portfolioSummary.liquidD0Total],
  );

  const wealthSummary = useMemo(
    () =>
      computeWealthAllocationSummary({
        goals,
        runway,
        runwayTargetMonths: allocCfg.runwayTargetMonths,
        portfolioBucketTotals: portfolioSummary.bucketTotals,
      }),
    [goals, runway, allocCfg.runwayTargetMonths, portfolioSummary.bucketTotals],
  );

  const capacity = useMemo(
    () =>
      computeContributionCapacity({
        transactions,
        settings,
        goals,
        accounts: settings.accounts,
      }),
    [transactions, settings, goals],
  );

  const filteredGoals = useMemo(() => {
    const list =
      priorityFilter === 'all'
        ? goals
        : goals.filter((goal) => goal.priority === priorityFilter);
    return [...list].sort((a, b) => {
      const orderDiff = PRIORITY_META[a.priority].order - PRIORITY_META[b.priority].order;
      if (orderDiff !== 0) return orderDiff;
      return a.title.localeCompare(b.title, 'pt-BR');
    });
  }, [goals, priorityFilter]);

  const showFeedback = (msg: string) => {
    setFeedbackMsg(msg);
    window.setTimeout(() => {
      setFeedbackMsg((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const openNewGoalModal = (prefill: Partial<GoalUpsertInput> | null = null) => {
    setEditingGoal(null);
    setModalPrefill(prefill);
    setIsModalOpen(true);
  };

  const openEditGoalModal = (goal: FinancialGoal) => {
    setEditingGoal(goal);
    setModalPrefill(null);
    setIsModalOpen(true);
  };

  const handleSaveGoal = async (
    input: GoalUpsertInput,
    newImageFile: File | null,
    removeImage: boolean,
  ) => {
    await saveGoal(input, newImageFile, removeImage);
    setActiveTab('list');
    showFeedback(editingGoal ? 'Meta atualizada e salva no Drive.' : 'Meta criada e salva com segurança.');
  };

  const handleConfirmQuickContribution = (goal: FinancialGoal) => {
    const val = Number(quickContribValue);
    if (!Number.isFinite(val) || val <= 0) return;
    addGoalContribution(goal.id, val);
    setQuickContribGoalId(null);
    setQuickContribValue('');
    showFeedback(`Aporte de ${currencyFmt.format(val)} registrado em "${goal.title}".`);
  };

  const handleDeleteGoal = async (goal: FinancialGoal) => {
    await deleteGoal(goal.id);
    setConfirmDeleteId(null);
    showFeedback(
      goal.imageDriveFileId
        ? `Meta "${goal.title}" removida (foto enviada para a Lixeira do Drive por 30 dias).`
        : `Meta "${goal.title}" removida.`,
    );
  };

  const hasNoData = transactions.length === 0 && goals.length === 0;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="glass-pill">
            <Target size={13} />
            <span>Patrimônio &amp; Metas · v0.10.0</span>
          </span>
          <h1 className="page-title" style={{ marginTop: 10 }}>
            Patrimônio &amp; Metas
          </h1>
          <p className="page-subtitle">
            Proteja sua reserva de emergência sem dupla contagem, gerencie sua Carteira
            Diversificada, planeje sua Casa Própria e acompanhe objetivos no Drive.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {import.meta.env.DEV && hasNoData && (
            <button
              id="btn-goals-load-dev-sample"
              type="button"
              className="glass-button"
              onClick={loadDevSampleData}
            >
              <Sparkles size={15} />
              <span>Carregar dados fictícios (DEV)</span>
            </button>
          )}
          <button
            id="btn-new-goal"
            type="button"
            className="glass-button-primary"
            onClick={() => openNewGoalModal(null)}
          >
            <Plus size={16} />
            <span>Nova Meta</span>
          </button>
        </div>
      </header>

      {feedbackMsg && (
        <div
          className="glass-surface"
          role="status"
          style={{
            padding: '10px 16px',
            borderRadius: 'var(--radius-md)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: '0.84rem',
            color: 'var(--color-income)',
          }}
        >
          <Check size={15} />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Card Runway sempre visível no topo */}
      <section id="runway-card" className="glass-card runway-card" aria-labelledby="runway-title">
        <div className="runway-top">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
            <div className="runway-title-row">
              <h2 id="runway-title" className="section-heading">
                Cobertura de Emergência (Runway)
              </h2>
              <span className={`glass-pill ${RUNWAY_PILL_CLASS[runway.status]}`}>
                {runway.statusLabel}
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <div className="goals-segmented" role="group" aria-label="Base de cálculo do Runway">
                <button
                  id="runway-mode-lifestyle"
                  type="button"
                  className="goals-segmented-btn"
                  aria-pressed={runwayMode === 'lifestyle'}
                  onClick={() => setRunwayMode('lifestyle')}
                >
                  Padrão de Vida
                </button>
                <button
                  id="runway-mode-essential"
                  type="button"
                  className="goals-segmented-btn"
                  aria-pressed={runwayMode === 'essential'}
                  onClick={() => setRunwayMode('essential')}
                >
                  Essencial (Fixos)
                </button>
              </div>

              <div className="goals-segmented" role="group" aria-label="Piso protegido da reserva">
                {RUNWAY_FLOOR_OPTIONS.map((m) => (
                  <button
                    key={m}
                    id={`runway-target-${m}`}
                    type="button"
                    className="goals-segmented-btn"
                    aria-pressed={allocCfg.runwayTargetMonths === m}
                    onClick={() => setRunwayTargetMonths(m)}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="runway-score">
            <div id="goal-runway-val" className="runway-val tabular-nums">
              {runway.monthlyBurn > 0 ? `${number1Fmt.format(runway.monthsCovered)} meses` : '—'}
            </div>
            <div className="section-caption">
              Piso protegido: {allocCfg.runwayTargetMonths}m ({currencyFmt.format(wealthSummary.runwayFloorAmount)})
            </div>
          </div>
        </div>

        <div className="runway-bar-wrap">
          <div className="runway-bar-labels">
            <span>0m</span>
            <span>3m (mínimo)</span>
            <span>6m (saudável)</span>
            <span>12m+ (excelente)</span>
          </div>
          <div className="runway-track" role="progressbar" aria-valuenow={runway.barPct} aria-valuemin={0} aria-valuemax={100}>
            <div
              className={`runway-fill runway-fill-${runway.status}`}
              style={{ width: `${runway.monthlyBurn > 0 ? Math.max(2, runway.barPct) : 0}%` }}
            />
          </div>
        </div>

        <div className="runway-footer-grid">
          <div className="runway-stat-box">
            <span className="section-caption">
              {runway.portfolioLiquidD0 > 0
                ? 'Saldo Real + D+0 da Carteira'
                : 'Saldo Real Consolidado (Contas ativas)'}
            </span>
            <strong id="goal-total-balance" className="runway-stat-val tabular-nums privacy-value">
              {currencyFmt.format(runway.realBalance)}
            </strong>
            {runway.portfolioLiquidD0 > 0 && (
              <span className="section-caption tabular-nums">
                Caixa {currencyFmt.format(runway.cashBalance)} + D+0 {currencyFmt.format(runway.portfolioLiquidD0)}
              </span>
            )}
          </div>
          <div className="runway-stat-box">
            <span className="section-caption">
              {runwayMode === 'lifestyle'
                ? `Média de gasto mensal (${runway.expenseMonthsUsed || 0}m)`
                : `Custo fixo médio mensal (${runway.fixedMonthsUsed || 0}m)`}
            </span>
            <strong id="goal-avg-expense" className="runway-stat-val tabular-nums privacy-value">
              {currencyFmt.format(runway.monthlyBurn)}
            </strong>
          </div>
        </div>
      </section>

      {/* Card Alocação do Patrimônio (Zero Dupla Contagem) */}
      <section
        id="wealth-allocation-card"
        className="glass-card"
        style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}
        aria-labelledby="wealth-alloc-heading"
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <h2 id="wealth-alloc-heading" className="section-heading">
              Alocação do Patrimônio (Zero Dupla Contagem)
            </h2>
            <p className="section-caption">
              Cada real aparece uma única vez entre Reserva Protegida ({wealthSummary.runwayTargetMonths}m),
              Metas alocadas no caixa e Saldo livre para novos objetivos.
              {wealthSummary.totalAllocatedFromPortfolio > 0
                ? ` Metas ligadas a baldes da Carteira (${currencyFmt.format(wealthSummary.totalAllocatedFromPortfolio)}) não descontam do caixa.`
                : ''}
            </p>
          </div>
          <span
            className={`glass-pill ${
              wealthSummary.overAllocatedAmount > 0 ? 'glass-pill-expense' : 'glass-pill-income'
            }`}
          >
            {wealthSummary.overAllocatedAmount > 0
              ? `Excesso alocado: ${currencyFmt.format(wealthSummary.overAllocatedAmount)}`
              : `Livre para alocar: ${currencyFmt.format(wealthSummary.unallocatedFreeCash)}`}
          </span>
        </div>

        <div className="alloc-track" aria-label="Distribuição do Saldo Real">
          <div
            className="alloc-bar-seg alloc-bar-invested"
            style={{
              width: `${runway.realBalance > 0 ? Math.min(100, (wealthSummary.runwayProtected / runway.realBalance) * 100) : 0}%`,
            }}
            title={`Reserva protegida: ${currencyFmt.format(wealthSummary.runwayProtected)}`}
          />
          <div
            className="alloc-bar-seg alloc-bar-essentials"
            style={{
              width: `${runway.realBalance > 0 ? Math.min(100, (wealthSummary.totalAllocatedFromCash / runway.realBalance) * 100) : 0}%`,
            }}
            title={`Alocado em metas (caixa): ${currencyFmt.format(wealthSummary.totalAllocatedFromCash)}`}
          />
          <div
            className="alloc-bar-seg alloc-bar-idle"
            style={{
              width: `${runway.realBalance > 0 ? Math.min(100, (wealthSummary.unallocatedFreeCash / runway.realBalance) * 100) : 0}%`,
            }}
            title={`Livre para alocar: ${currencyFmt.format(wealthSummary.unallocatedFreeCash)}`}
          />
        </div>

        <div className="alloc-grid-4">
          <div className="alloc-bucket">
            <span className="alloc-bucket-title">Reserva Protegida</span>
            <strong className="alloc-bucket-value privacy-value" style={{ color: 'var(--color-income)' }}>
              {currencyFmt.format(wealthSummary.runwayProtected)}
            </strong>
            <span className="section-caption">Piso {wealthSummary.runwayTargetMonths}m do Runway</span>
          </div>
          <div className="alloc-bucket">
            <span className="alloc-bucket-title">Alocado em Metas</span>
            <strong className="alloc-bucket-value privacy-value" style={{ color: 'var(--color-warning)' }}>
              {currencyFmt.format(wealthSummary.totalAllocatedToGoals)}
            </strong>
            <span className="section-caption">{goals.length} objetivo(s) ativo(s)</span>
          </div>
          <div className="alloc-bucket">
            <span className="alloc-bucket-title">Livre para Alocar</span>
            <strong className="alloc-bucket-value privacy-value" style={{ color: 'var(--color-balance)' }}>
              {currencyFmt.format(wealthSummary.unallocatedFreeCash)}
            </strong>
            <span className="section-caption">Excedente sem vínculo</span>
          </div>
          <div className="alloc-bucket">
            <span className="alloc-bucket-title">Aporte Mensal</span>
            <strong className="alloc-bucket-value privacy-value">
              {currencyFmt.format(capacity.plannedGoalsMonthly)}
            </strong>
            <span className="section-caption">
              Sobra base: {currencyFmt.format(capacity.baseMonthlySurplus)}/mês
            </span>
          </div>
        </div>

        {wealthSummary.warnings.map((warning) => (
          <div
            key={warning}
            className="glass-surface"
            role="alert"
            style={{
              padding: '9px 12px',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.8rem',
              color: 'var(--color-warning)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <ShieldCheck size={15} style={{ flexShrink: 0 }} />
            <span>{warning}</span>
          </div>
        ))}
      </section>

      {/* Navegação em 4 abas segmentadas */}
      <div className="goals-main-tabs">
        <div className="goals-segmented" role="tablist" aria-label="Seções de Patrimônio e Metas" style={{ flexWrap: 'wrap' }}>
          <button
            id="goals-tab-list"
            type="button"
            role="tab"
            aria-selected={activeTab === 'list'}
            aria-pressed={activeTab === 'list'}
            className="goals-segmented-btn"
            onClick={() => setActiveTab('list')}
          >
            <Target size={14} style={{ flexShrink: 0 }} />
            <span>Objetivos ({goals.length})</span>
          </button>
          <button
            id="goals-tab-portfolio"
            type="button"
            role="tab"
            aria-selected={activeTab === 'portfolio'}
            aria-pressed={activeTab === 'portfolio'}
            className="goals-segmented-btn"
            onClick={() => setActiveTab('portfolio')}
          >
            <Briefcase size={14} style={{ flexShrink: 0 }} />
            <span>Carteira ({portfolioSummary.activeAssets.length})</span>
          </button>
          <button
            id="goals-tab-home"
            type="button"
            role="tab"
            aria-selected={activeTab === 'home'}
            aria-pressed={activeTab === 'home'}
            className="goals-segmented-btn"
            onClick={() => setActiveTab('home')}
          >
            <Home size={14} style={{ flexShrink: 0 }} />
            <span>Casa Própria ({homePlan.scenarios.filter((s) => !s.deletedAt).length})</span>
          </button>
          <button
            id="goals-tab-simulators"
            type="button"
            role="tab"
            aria-selected={activeTab === 'simulators'}
            aria-pressed={activeTab === 'simulators'}
            className="goals-segmented-btn"
            onClick={() => setActiveTab('simulators')}
          >
            <Flame size={14} style={{ flexShrink: 0 }} />
            <span>Simuladores</span>
          </button>
        </div>

        <span className="section-caption" style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <ShieldCheck size={14} style={{ flexShrink: 0 }} />
          <span>
            Salvas em <code>minhas-financas-sync.json</code> + fotos privadas no Drive
          </span>
        </span>
      </div>

      {activeTab === 'list' ? (
        <>
          <div className="goals-toolbar">
            <div className="goals-pill-row" role="group" aria-label="Filtrar metas por prioridade">
              {(
                [
                  { id: 'all', label: `Todas (${goals.length})` },
                  {
                    id: 'alta',
                    label: `Alta (${goals.filter((g) => g.priority === 'alta').length})`,
                  },
                  {
                    id: 'media',
                    label: `Média (${goals.filter((g) => g.priority === 'media').length})`,
                  },
                  {
                    id: 'baixa',
                    label: `Baixa (${goals.filter((g) => g.priority === 'baixa').length})`,
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  id={`goal-filter-${item.id}`}
                  type="button"
                  className="goal-filter-pill"
                  aria-pressed={priorityFilter === item.id}
                  onClick={() => setPriorityFilter(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {filteredGoals.length === 0 ? (
            <section className="glass-card goals-empty-card">
              <h3 className="section-heading">
                {goals.length === 0
                  ? 'Nenhuma meta cadastrada ainda'
                  : 'Nenhuma meta com essa prioridade'}
              </h3>
              <p className="section-caption">
                {goals.length === 0
                  ? 'Suas metas começam limpas no novo formato seguro (sem importar a aba antiga da planilha). Crie seu primeiro objetivo ou use os Simuladores de Viagem e FIRE.'
                  : 'Altere o filtro acima ou cadastre um novo objetivo.'}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  className="glass-button-primary"
                  onClick={() => openNewGoalModal(null)}
                >
                  <Plus size={15} />
                  <span>Criar primeira meta</span>
                </button>
                {onNavigate && transactions.length === 0 && (
                  <button
                    type="button"
                    className="glass-button"
                    onClick={() => onNavigate('upload')}
                  >
                    <UploadCloud size={15} />
                    <span>Sincronizar PDFs</span>
                  </button>
                )}
              </div>
            </section>
          ) : (
            <div className="goals-list">
              {filteredGoals.map((goal) => {
                const allocMode = wealthSummary.modeByGoalId[goal.id] ?? 'manual';
                const effectiveCur = wealthSummary.effectiveCurrentByGoalId[goal.id];
                const proj = computeGoalProjection(goal, runway.realBalance, new Date(), effectiveCur);
                const pMeta = PRIORITY_META[goal.priority];
                const barClass = proj.isCompleted
                  ? 'goal-progress-green'
                  : allocMode === 'runway_surplus'
                    ? 'goal-progress-blue'
                    : goal.priority === 'alta'
                      ? 'goal-progress-amber'
                      : 'goal-progress-blue';
                const linkedAccName =
                  allocMode === 'account'
                    ? (runway.accountBalances.find((a) => a.accountId === goal.linkedAccountId)?.name ??
                        'Conta')
                    : '';
                const targetDateLabel = formatTargetDatePt(goal.targetDate);
                const isQuickOpen = quickContribGoalId === goal.id;
                const isConfirmingDel = confirmDeleteId === goal.id;

                return (
                  <article
                    key={goal.id}
                    id={`goal-card-${goal.id}`}
                    className="glass-card goal-card"
                  >
                    <GoalCoverImage goal={goal} />

                    <div className="goal-body">
                      <div className="goal-card-head">
                        <div style={{ minWidth: 0 }}>
                          <h3 className="goal-title">{goal.title}</h3>
                          <div className="goal-badges">
                            <span className={`glass-pill ${pMeta.pillClass}`}>{pMeta.label}</span>
                            {allocMode === 'runway_surplus' && (
                              <span className="glass-pill glass-pill-balance">
                                Excedente do Runway
                              </span>
                            )}
                            {allocMode === 'account' && (
                              <span className="glass-pill glass-pill-balance">
                                Conta: {linkedAccName}
                              </span>
                            )}
                            {allocMode === 'portfolio_bucket' && (
                              <span className="glass-pill glass-pill-balance">
                                Balde: {PORTFOLIO_BUCKET_LABELS[goal.linkedBucket ?? 'housing']}
                              </span>
                            )}
                            {proj.isCompleted && (
                              <span className="glass-pill glass-pill-income">Concluída</span>
                            )}
                            {targetDateLabel && (
                              <span className="glass-pill">Prazo: {targetDateLabel}</span>
                            )}
                          </div>
                        </div>

                        <div className="goal-card-actions">
                          <button
                            id={`btn-edit-goal-${goal.id}`}
                            type="button"
                            className="glass-icon-btn"
                            title="Editar meta"
                            aria-label={`Editar ${goal.title}`}
                            onClick={() => openEditGoalModal(goal)}
                          >
                            <Edit3 size={15} />
                          </button>
                          {isConfirmingDel ? (
                            <button
                              id={`btn-confirm-delete-goal-${goal.id}`}
                              type="button"
                              className="glass-button"
                              style={{
                                padding: '6px 10px',
                                fontSize: '0.75rem',
                                color: 'var(--color-expense)',
                                borderColor: 'var(--color-expense)',
                              }}
                              onClick={() => void handleDeleteGoal(goal)}
                            >
                              Confirmar
                            </button>
                          ) : (
                            <button
                              id={`btn-delete-goal-${goal.id}`}
                              type="button"
                              className="glass-icon-btn"
                              title="Excluir meta"
                              aria-label={`Excluir ${goal.title}`}
                              onClick={() => setConfirmDeleteId(goal.id)}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="goal-metrics-grid">
                        <div className="goal-metric-item">
                          <span className="goal-metric-label">Acumulado</span>
                          <span className="goal-metric-value tabular-nums privacy-value">
                            {currencyFmt.format(proj.effectiveCurrent)}
                          </span>
                        </div>
                        <div className="goal-metric-item">
                          <span className="goal-metric-label">Valor Alvo</span>
                          <span className="goal-metric-value tabular-nums privacy-value">
                            {currencyFmt.format(goal.targetAmount)}
                          </span>
                        </div>
                        <div className="goal-metric-item">
                          <span className="goal-metric-label">Aporte Mensal</span>
                          <span className="goal-metric-value tabular-nums privacy-value">
                            {goal.monthlyContribution && goal.monthlyContribution > 0
                              ? `${currencyFmt.format(goal.monthlyContribution)}/mês`
                              : '—'}
                          </span>
                        </div>
                        <div className="goal-metric-item">
                          <span className="goal-metric-label">Previsão</span>
                          <span className="goal-metric-value tabular-nums">
                            {proj.isCompleted
                              ? 'Atingida'
                              : proj.monthsLeft !== null
                                ? `${proj.monthsLeft}m (${proj.estimatedCompletionLabel})`
                                : 'Sem previsão'}
                          </span>
                        </div>
                      </div>

                      <div className="goal-progress-wrap">
                        <div className="goal-progress-head">
                          <span>
                            Progresso:{' '}
                            <strong className="tabular-nums">{proj.progressPct.toFixed(1)}%</strong>
                          </span>
                          <span className="privacy-value tabular-nums">
                            {proj.isCompleted
                              ? 'Meta batida!'
                              : `Faltam ${currencyFmt.format(proj.remaining)}`}
                          </span>
                        </div>
                        <div className="goal-progress-track">
                          <div
                            className={`goal-progress-fill ${barClass}`}
                            style={{ width: `${Math.min(100, Math.max(2, proj.progressPct))}%` }}
                          />
                        </div>
                        {(goal.annualYieldPct || proj.requiredMonthlyForDate !== null || goal.notes) && (
                          <p className="section-caption" style={{ marginTop: 2 }}>
                            {goal.annualYieldPct
                              ? `Rendimento est.: ${goal.annualYieldPct}% a.a.${proj.estimatedYieldEarned > 0 ? ` (~${currencyFmt.format(proj.estimatedYieldEarned)} em juros)` : ''}. `
                              : ''}
                            {proj.requiredMonthlyForDate !== null && !proj.isCompleted
                              ? `Para bater o prazo: ${currencyFmt.format(proj.requiredMonthlyForDate)}/mês. `
                              : ''}
                            {goal.notes ? goal.notes : ''}
                          </p>
                        )}
                      </div>

                      <div className="goal-quick-row">
                        {goal.trackRealBalance ? (
                          <span className="section-caption">
                            Valor atualizado automaticamente pelas contas incluídas no Saldo Real.
                          </span>
                        ) : isQuickOpen ? (
                          <>
                            <input
                              id={`input-quick-contrib-${goal.id}`}
                              type="number"
                              min="0.01"
                              step="0.01"
                              placeholder="Valor (R$)"
                              className="glass-input goal-quick-input tabular-nums"
                              value={quickContribValue}
                              onChange={(e) => setQuickContribValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleConfirmQuickContribution(goal);
                                }
                              }}
                              autoFocus
                            />
                            <button
                              id={`btn-save-quick-contrib-${goal.id}`}
                              type="button"
                              className="glass-button-primary"
                              style={{ padding: '8px 14px', fontSize: '0.8rem' }}
                              onClick={() => handleConfirmQuickContribution(goal)}
                            >
                              <Check size={14} />
                              <span>Confirmar</span>
                            </button>
                            <button
                              type="button"
                              className="glass-button"
                              style={{ padding: '8px 12px', fontSize: '0.8rem' }}
                              onClick={() => {
                                setQuickContribGoalId(null);
                                setQuickContribValue('');
                              }}
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            id={`btn-quick-contrib-${goal.id}`}
                            type="button"
                            className="glass-button"
                            style={{ padding: '7px 12px', fontSize: '0.8rem' }}
                            onClick={() => {
                              setQuickContribGoalId(goal.id);
                              setQuickContribValue(
                                goal.monthlyContribution ? String(goal.monthlyContribution) : '',
                              );
                            }}
                          >
                            <PlusCircle size={14} />
                            <span>Registrar Aporte</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : activeTab === 'portfolio' ? (
        <PortfolioTab
          summary={portfolioSummary}
          suggestedContribution={capacity.baseMonthlySurplus}
        />
      ) : activeTab === 'home' ? (
        <HomePlanTab
          portfolioSummary={portfolioSummary}
          runway={runway}
        />
      ) : (
        <SimulatorsPanel
          runway={runway}
          portfolioTotalValue={portfolioSummary.totalValue}
          onCreateGoalFromSim={(prefill) => openNewGoalModal(prefill)}
        />
      )}

      <GoalFormModal
        isOpen={isModalOpen}
        editingGoal={editingGoal}
        prefill={modalPrefill}
        realBalance={runway.realBalance}
        surplusAboveRunway={wealthSummary.surplusAboveRunway}
        accountBalances={runway.accountBalances}
        portfolioBucketTotals={portfolioSummary.bucketTotals}
        onClose={() => {
          setIsModalOpen(false);
          setEditingGoal(null);
          setModalPrefill(null);
        }}
        onSave={handleSaveGoal}
      />
    </div>
  );
}
