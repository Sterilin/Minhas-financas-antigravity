import { useMemo, useState } from 'react';
import {
  PiggyBank,
  Scissors,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { MONTHS_SHORT_PT } from '@/config/appConfig';
import { ensureAccountsFromSettings } from '@/services/accounts/accountRegistry';
import {
  computeAllocationHistory,
  computeCategoryBudgetsStatus,
  computeContributionCapacity,
  computePeriodAllocation,
  getEffectiveAllocationConfig,
  suggestCategoryBudgets,
} from '@/services/analytics/allocationStats';
import { getAvailablePeriods, getLatestPeriod } from '@/services/analytics/dashboardStats';
import {
  computeRunwayStats,
  computeWealthAllocationSummary,
} from '@/services/analytics/goalStats';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import './AllocationAndBudgetTab.css';

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const pctFmt = (v: number) => `${v.toFixed(1).replace('.', ',')}%`;

const ALLOCATION_PRESETS = [
  { id: 'home', label: '50 / 20 / 30 (Casa Própria)', e: 50, l: 20, s: 30 },
  { id: 'classic', label: '50 / 30 / 20 (Clássica)', e: 50, l: 30, s: 20 },
  { id: 'accel', label: '45 / 20 / 35 (Acelerada)', e: 45, l: 20, s: 35 },
] as const;

export function AllocationAndBudgetTab() {
  const {
    settings,
    setAllocationRule,
    setCategoryBudget,
    replaceCategoryBudgets,
  } = useSettings();
  const { transactions, goals } = useFinanceData();
  const accounts = useMemo(() => ensureAccountsFromSettings(settings), [settings]);

  const availablePeriods = useMemo(() => getAvailablePeriods(transactions), [transactions]);
  const latestPeriod = useMemo(() => getLatestPeriod(transactions), [transactions]);
  const defaultPeriod = useMemo(() => {
    for (let i = availablePeriods.length - 1; i >= 0; i -= 1) {
      const p = availablePeriods[i];
      const st = computePeriodAllocation(transactions, settings, p.year, p.month);
      if (st.income > 0 && st.totalExpenses > 0) return p;
    }
    return latestPeriod;
  }, [availablePeriods, transactions, settings, latestPeriod]);

  const [selectedPeriodKey, setSelectedPeriodKey] = useState<string>('');
  const selectedPeriod = useMemo(() => {
    if (selectedPeriodKey) {
      const hit = availablePeriods.find((p) => `${p.year}-${p.month}` === selectedPeriodKey);
      if (hit) return hit;
    }
    return defaultPeriod;
  }, [selectedPeriodKey, availablePeriods, defaultPeriod]);

  const [selectedRefGoalId, setSelectedRefGoalId] = useState<string>(goals[0]?.id ?? '');
  const [ruleTip, setRuleTip] = useState<string | null>(null);

  const cfg = useMemo(() => getEffectiveAllocationConfig(settings), [settings]);

  const currentAlloc = useMemo(
    () => computePeriodAllocation(transactions, settings, selectedPeriod.year, selectedPeriod.month),
    [transactions, settings, selectedPeriod.year, selectedPeriod.month],
  );

  const historyStats = useMemo(() => {
    const last6 = availablePeriods.slice(-6).reverse();
    return computeAllocationHistory(transactions, settings, last6);
  }, [transactions, settings, availablePeriods]);

  const runway = useMemo(
    () => computeRunwayStats(transactions, settings, 'lifestyle'),
    [transactions, settings],
  );
  const wealthSummary = useMemo(
    () =>
      computeWealthAllocationSummary({
        goals,
        runway,
        runwayTargetMonths: cfg.runwayTargetMonths,
      }),
    [goals, runway, cfg.runwayTargetMonths],
  );

  const referenceGoal = useMemo(() => {
    if (goals.length === 0) return null;
    return goals.find((g) => g.id === selectedRefGoalId) ?? goals[0];
  }, [goals, selectedRefGoalId]);

  const referenceGoalCurrent = referenceGoal
    ? (wealthSummary.effectiveCurrentByGoalId[referenceGoal.id] ?? referenceGoal.currentAmount)
    : 0;

  const budgetsSummary = useMemo(
    () =>
      computeCategoryBudgetsStatus({
        transactions,
        settings,
        year: selectedPeriod.year,
        month: selectedPeriod.month,
        referenceGoal,
        referenceGoalCurrent,
      }),
    [transactions, settings, selectedPeriod.year, selectedPeriod.month, referenceGoal, referenceGoalCurrent],
  );

  const capacity = useMemo(
    () => computeContributionCapacity({ transactions, settings, goals, accounts }),
    [transactions, settings, goals, accounts],
  );

  const handleRuleInput = (field: 'essentialsPct' | 'lifestylePct' | 'savingsPct', raw: string) => {
    const val = Math.min(100, Math.max(0, Number(raw) || 0));
    const curr = settings.allocationRule ?? { essentialsPct: 50, lifestylePct: 20, savingsPct: 30 };
    setAllocationRule({ ...curr, [field]: val });
  };

  const applyPreset = (e: number, l: number, s: number, label: string) => {
    setAllocationRule({ essentialsPct: e, lifestylePct: l, savingsPct: s });
    setRuleTip(`Preset aplicado: ${label}`);
    window.setTimeout(() => setRuleTip(null), 2600);
  };

  const handleSuggest = (discountPct: number) => {
    const suggested = suggestCategoryBudgets(
      transactions,
      settings,
      selectedPeriod.year,
      selectedPeriod.month,
      discountPct,
    );
    replaceCategoryBudgets(suggested);
    setRuleTip(
      discountPct > 0
        ? `Tetos sugeridos com −${discountPct}% nas categorias variáveis.`
        : 'Tetos sugeridos pela média dos últimos 3 meses.',
    );
    window.setTimeout(() => setRuleTip(null), 3200);
  };

  const rawRule = settings.allocationRule ?? { essentialsPct: 50, lifestylePct: 20, savingsPct: 30 };
  const rawRuleSum = Math.round((rawRule.essentialsPct + rawRule.lifestylePct + rawRule.savingsPct) * 10) / 10;

  return (
    <div className="page-stack" style={{ gap: 18 }}>
      {/* 1. Regra de Alocação 50/20/30 + Aporte Real vs Sobra em Conta */}
      <section id="allocation-rule-section" className="glass-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <h2 className="section-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <PiggyBank size={18} style={{ color: 'var(--color-income)', flexShrink: 0 }} />
              <span>Regra de Alocação da Renda — {currentAlloc.label}</span>
            </h2>
            <p className="section-caption">
              Compara seus gastos reais e o que realmente foi transferido para a poupança privada
              (<strong>Aporte Real</strong>) contra a sua meta percentual.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {availablePeriods.length > 0 && (
              <select
                id="alloc-month-select"
                aria-label="Selecionar mês fiscal da alocação"
                className="glass-input"
                style={{ width: 'auto', minWidth: 112, padding: '6px 10px', fontSize: '0.82rem' }}
                value={`${selectedPeriod.year}-${selectedPeriod.month}`}
                onChange={(e) => setSelectedPeriodKey(e.target.value)}
              >
                {[...availablePeriods].reverse().map((p) => (
                  <option key={`${p.year}-${p.month}`} value={`${p.year}-${p.month}`}>
                    {MONTHS_SHORT_PT[p.month]}/{String(p.year).slice(-2)}
                  </option>
                ))}
              </select>
            )}
            <span className={`glass-pill ${Math.abs(rawRuleSum - 100) < 0.2 ? 'glass-pill-income' : 'glass-pill-warning'}`}>
              Soma alvo: {pctFmt(rawRuleSum)}
            </span>
          </div>
        </div>

        <div className="alloc-presets-row">
          {ALLOCATION_PRESETS.map((p) => (
            <button
              key={p.id}
              id={`btn-alloc-preset-${p.id}`}
              type="button"
              className="glass-button"
              onClick={() => applyPreset(p.e, p.l, p.s, p.label)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="alloc-controls-row">
          <div className="alloc-input-group">
            <label htmlFor="alloc-ess-input">Essenciais (%)</label>
            <input
              id="alloc-ess-input"
              type="number"
              min={0}
              max={100}
              step={1}
              className="glass-input tabular-nums"
              value={rawRule.essentialsPct}
              onChange={(e) => handleRuleInput('essentialsPct', e.target.value)}
            />
          </div>
          <div className="alloc-input-group">
            <label htmlFor="alloc-life-input">Estilo de Vida (%)</label>
            <input
              id="alloc-life-input"
              type="number"
              min={0}
              max={100}
              step={1}
              className="glass-input tabular-nums"
              value={rawRule.lifestylePct}
              onChange={(e) => handleRuleInput('lifestylePct', e.target.value)}
            />
          </div>
          <div className="alloc-input-group">
            <label htmlFor="alloc-sav-input">Aportes (%)</label>
            <input
              id="alloc-sav-input"
              type="number"
              min={0}
              max={100}
              step={1}
              className="glass-input tabular-nums"
              value={rawRule.savingsPct}
              onChange={(e) => handleRuleInput('savingsPct', e.target.value)}
            />
          </div>
          {ruleTip && (
            <span className="glass-pill glass-pill-income" role="status">
              {ruleTip}
            </span>
          )}
        </div>

        <div className="alloc-grid-3">
          <article className="alloc-bucket">
            <div className="alloc-bucket-head">
              <span className="alloc-bucket-title">Essenciais</span>
              <span className={`glass-pill ${currentAlloc.essentialsPct <= cfg.rule.essentialsPct ? 'glass-pill-income' : 'glass-pill-expense'}`}>
                {pctFmt(currentAlloc.essentialsPct)} / {pctFmt(cfg.rule.essentialsPct)}
              </span>
            </div>
            <div className="alloc-bucket-value privacy-value">
              {currencyFmt.format(currentAlloc.essentialsAmount)}
            </div>
            <div className="alloc-track" aria-hidden="true">
              <div
                className="alloc-bar-seg alloc-bar-essentials"
                style={{ width: `${Math.min(100, cfg.rule.essentialsPct > 0 ? (currentAlloc.essentialsPct / cfg.rule.essentialsPct) * 100 : 0)}%` }}
              />
            </div>
            <span className="section-caption">
              Base: {cfg.essentialCategories.length} categorias essenciais configuradas.
            </span>
          </article>

          <article className="alloc-bucket">
            <div className="alloc-bucket-head">
              <span className="alloc-bucket-title">Estilo de Vida</span>
              <span className={`glass-pill ${currentAlloc.lifestylePct <= cfg.rule.lifestylePct ? 'glass-pill-income' : 'glass-pill-expense'}`}>
                {pctFmt(currentAlloc.lifestylePct)} / {pctFmt(cfg.rule.lifestylePct)}
              </span>
            </div>
            <div className="alloc-bucket-value privacy-value">
              {currencyFmt.format(currentAlloc.lifestyleAmount)}
            </div>
            <div className="alloc-track" aria-hidden="true">
              <div
                className="alloc-bar-seg alloc-bar-lifestyle"
                style={{ width: `${Math.min(100, cfg.rule.lifestylePct > 0 ? (currentAlloc.lifestylePct / cfg.rule.lifestylePct) * 100 : 0)}%` }}
              />
            </div>
            <span className="section-caption">
              Demais gastos variáveis (lazer, compras, restaurantes etc.).
            </span>
          </article>

          <article className="alloc-bucket">
            <div className="alloc-bucket-head">
              <span className="alloc-bucket-title">Aportes (Poupança Privada)</span>
              <span className={`glass-pill ${currentAlloc.totalSavingsPct >= cfg.rule.savingsPct ? 'glass-pill-income' : 'glass-pill-warning'}`}>
                {pctFmt(currentAlloc.totalSavingsPct)} / {pctFmt(cfg.rule.savingsPct)}
              </span>
            </div>
            <div className="alloc-bucket-value privacy-value">
              {currencyFmt.format(currentAlloc.effectiveInvested)}
              <span className="section-caption" style={{ fontWeight: 500, marginLeft: 6 }}>
                + {currencyFmt.format(currentAlloc.idleCashSavings)} em conta
              </span>
            </div>
            <div className="alloc-track" aria-label="Barra empilhada de Aporte Real e Sobra em Conta">
              <div
                className="alloc-bar-seg alloc-bar-invested"
                style={{ width: `${Math.min(100, cfg.rule.savingsPct > 0 ? (currentAlloc.investedPct / cfg.rule.savingsPct) * 100 : 0)}%` }}
                title={`Aporte Real: ${pctFmt(currentAlloc.investedPct)}`}
              />
              <div
                className="alloc-bar-seg alloc-bar-idle"
                style={{
                  width: `${Math.min(
                    Math.max(0, 100 - (cfg.rule.savingsPct > 0 ? (currentAlloc.investedPct / cfg.rule.savingsPct) * 100 : 0)),
                    cfg.rule.savingsPct > 0 ? (currentAlloc.idleSavingsPct / cfg.rule.savingsPct) * 100 : 0,
                  )}%`,
                }}
                title={`Sobra em conta: ${pctFmt(currentAlloc.idleSavingsPct)}`}
              />
            </div>
            <div className="alloc-legend-row">
              <span className="alloc-legend-item">
                <span className="alloc-legend-dot" style={{ background: 'var(--color-income)' }} />
                Aporte Real ({pctFmt(currentAlloc.investedPct)})
              </span>
              <span className="alloc-legend-item">
                <span className="alloc-legend-dot" style={{ background: 'var(--color-balance)' }} />
                Sobra em conta ({pctFmt(currentAlloc.idleSavingsPct)})
              </span>
            </div>
          </article>
        </div>

        {historyStats.length > 0 && (
          <div className="alloc-table-wrap">
            <table className="alloc-table" aria-label="Histórico recente de alocação">
              <thead>
                <tr>
                  <th>Mês</th>
                  <th className="num">Receita</th>
                  <th className="num">Essenciais</th>
                  <th className="num">Estilo</th>
                  <th className="num">Aporte Real</th>
                  <th className="num">Sobra em Conta</th>
                  <th className="num">Taxa Aporte</th>
                </tr>
              </thead>
              <tbody>
                {historyStats.map((row) => (
                  <tr key={`${row.year}-${row.month}`}>
                    <td><strong>{row.label}</strong></td>
                    <td className="num privacy-value">{currencyFmt.format(row.income)}</td>
                    <td className="num privacy-value">
                      {currencyFmt.format(row.essentialsAmount)} ({pctFmt(row.essentialsPct)})
                    </td>
                    <td className="num privacy-value">
                      {currencyFmt.format(row.lifestyleAmount)} ({pctFmt(row.lifestylePct)})
                    </td>
                    <td className="num privacy-value" style={{ color: 'var(--color-income)', fontWeight: 600 }}>
                      {currencyFmt.format(row.netContribution)}
                    </td>
                    <td className="num privacy-value" style={{ color: 'var(--color-balance)' }}>
                      {currencyFmt.format(row.idleCashSavings)}
                    </td>
                    <td className="num">{pctFmt(row.realContributionRatePct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. Tetos de Orçamento por Categoria & Impacto em Meses na Meta */}
      <section id="category-budgets-section" className="glass-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <h2 className="section-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Target size={18} style={{ color: 'var(--color-balance)', flexShrink: 0 }} />
              <span>Tetos de Orçamento &amp; Impacto nas Metas</span>
            </h2>
            <p className="section-caption">
              Defina limites mensais por categoria e veja quantos meses de antecedência você ganha
              na meta selecionada ao respeitar o teto.
            </p>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              id="btn-suggest-budgets"
              type="button"
              className="glass-button"
              onClick={() => handleSuggest(0)}
            >
              <Sparkles size={14} />
              <span>Sugerir tetos (média 3m)</span>
            </button>
            <button
              id="btn-suggest-budgets-cut10"
              type="button"
              className="glass-button"
              onClick={() => handleSuggest(10)}
            >
              <Scissors size={14} />
              <span>−10% nas variáveis</span>
            </button>
            {Object.keys(cfg.categoryBudgets).length > 0 && (
              <button
                id="btn-clear-budgets"
                type="button"
                className="glass-button"
                onClick={() => replaceCategoryBudgets({})}
              >
                <Trash2 size={14} />
                <span>Limpar</span>
              </button>
            )}
          </div>
        </div>

        <div className="alloc-controls-row" style={{ justifyContent: 'space-between' }}>
          <div className="alloc-input-group" style={{ minWidth: 240 }}>
            <label htmlFor="budget-impact-goal-select">Meta de referência para impacto em meses</label>
            <select
              id="budget-impact-goal-select"
              className="glass-input"
              value={referenceGoal?.id ?? ''}
              onChange={(e) => setSelectedRefGoalId(e.target.value)}
              disabled={goals.length === 0}
            >
              {goals.length === 0 ? (
                <option value="">Crie uma meta em Patrimônio &amp; Metas</option>
              ) : (
                goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title} ({currencyFmt.format(g.targetAmount)})
                  </option>
                ))
              )}
            </select>
          </div>

          {budgetsSummary.totalBudgeted > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <span className="glass-pill">
                Teto total: <strong className="privacy-value">{currencyFmt.format(budgetsSummary.totalBudgeted)}</strong>
              </span>
              {budgetsSummary.totalOverAmount > 0 ? (
                <span className="glass-pill glass-pill-expense">
                  Excedente: <strong className="privacy-value">{currencyFmt.format(budgetsSummary.totalOverAmount)}</strong>
                  {budgetsSummary.totalMonthsSavedIfOnLimits > 0
                    ? ` (até −${budgetsSummary.totalMonthsSavedIfOnLimits} meses na meta)`
                    : ''}
                </span>
              ) : (
                <span className="glass-pill glass-pill-income">Tudo dentro do teto!</span>
              )}
            </div>
          )}
        </div>

        {budgetsSummary.items.length === 0 ? (
          <p className="section-caption">Nenhum gasto registrado para montar tetos ainda.</p>
        ) : (
          <div className="alloc-table-wrap">
            <table className="alloc-table" aria-label="Tetos de orçamento por categoria">
              <thead>
                <tr>
                  <th>Categoria</th>
                  <th>Tipo</th>
                  <th className="num">Gasto ({currentAlloc.label})</th>
                  <th className="num">Média 3m</th>
                  <th className="num">Teto (R$)</th>
                  <th>Uso</th>
                  <th>Impacto</th>
                </tr>
              </thead>
              <tbody>
                {budgetsSummary.items.map((item) => (
                  <tr key={item.category}>
                    <td><strong>{item.category}</strong></td>
                    <td>
                      <span className={`glass-pill ${item.isEssential ? 'glass-pill-warning' : ''}`}>
                        {item.isEssential ? 'Essencial' : 'Variável'}
                      </span>
                    </td>
                    <td className="num privacy-value">{currencyFmt.format(item.currentSpent)}</td>
                    <td className="num privacy-value">{currencyFmt.format(item.avg3m)}</td>
                    <td className="num">
                      <input
                        type="number"
                        min={0}
                        step={10}
                        aria-label={`Teto mensal para ${item.category}`}
                        className="glass-input budget-limit-input tabular-nums"
                        placeholder="Sem teto"
                        value={item.limit ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          setCategoryBudget(item.category, raw === '' ? null : Number(raw));
                        }}
                      />
                    </td>
                    <td>
                      {item.limit ? (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span className="budget-bar-mini" aria-hidden="true">
                            <span
                              className={`alloc-bar-seg ${
                                item.status === 'over'
                                  ? 'alloc-bar-over'
                                  : item.status === 'warning'
                                    ? 'alloc-bar-essentials'
                                    : 'alloc-bar-ok'
                              }`}
                              style={{ width: `${Math.min(100, item.usagePct)}%`, display: 'block' }}
                            />
                          </span>
                          <span className="tabular-nums" style={{ fontSize: '0.76rem' }}>
                            {Math.round(item.usagePct)}%
                          </span>
                        </div>
                      ) : (
                        <span className="section-caption">—</span>
                      )}
                    </td>
                    <td>
                      {item.status === 'over' ? (
                        <span className="glass-pill glass-pill-expense">
                          +{currencyFmt.format(item.overAmount)}
                          {item.monthsSavedIfOnLimit > 0 ? ` · −${item.monthsSavedIfOnLimit}m` : ''}
                        </span>
                      ) : item.status === 'warning' ? (
                        <span className="glass-pill glass-pill-warning">Atenção</span>
                      ) : item.status === 'ok' ? (
                        <span className="glass-pill glass-pill-income">No teto</span>
                      ) : (
                        <span className="section-caption">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 3. Capacidade Real de Aporte (Horizonte Dinâmico das Parcelas) */}
      <section id="contribution-capacity-section" className="glass-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <h2 className="section-heading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <TrendingUp size={18} style={{ color: 'var(--color-income)', flexShrink: 0 }} />
            <span>Capacidade Real de Aporte (Horizonte Dinâmico)</span>
          </h2>
          <p className="section-caption">
            Soma sua sobra mensal média ({currencyFmt.format(capacity.baseMonthlySurplus)}) com o
            valor liberado automaticamente conforme cada compra parcelada é quitada ({capacity.horizonMonths} meses projetados).
          </p>
        </div>

        <div className="alloc-grid-4">
          <div className="alloc-bucket">
            <span className="alloc-bucket-title">Sobra Base (Média 3m)</span>
            <div className="alloc-bucket-value privacy-value">
              {currencyFmt.format(capacity.baseMonthlySurplus)}
            </div>
            <span className="section-caption">
              Aporte real médio: {currencyFmt.format(capacity.avgNetContribution3m)}/mês
            </span>
          </div>
          <div className="alloc-bucket">
            <span className="alloc-bucket-title">Parcelas Hoje</span>
            <div className="alloc-bucket-value privacy-value">
              {currencyFmt.format(capacity.currentInstallmentsCommitted)}
            </div>
            <span className="section-caption">Comprometidas no mês atual</span>
          </div>
          <div className="alloc-bucket">
            <span className="alloc-bucket-title">Total a Liberar</span>
            <div className="alloc-bucket-value privacy-value" style={{ color: 'var(--color-income)' }}>
              +{currencyFmt.format(capacity.totalFutureRelease)}
            </div>
            <span className="section-caption">Até quitar todas as parcelas</span>
          </div>
          <div className="alloc-bucket">
            <span className="alloc-bucket-title">Soma das Metas</span>
            <div className="alloc-bucket-value privacy-value">
              {currencyFmt.format(capacity.plannedGoalsMonthly)}
            </div>
            <span className={`glass-pill ${capacity.baseMonthlySurplus >= capacity.plannedGoalsMonthly ? 'glass-pill-income' : 'glass-pill-warning'}`}>
              {capacity.plannedGoalsMonthly === 0
                ? 'Sem metas com aporte'
                : `${Math.round(capacity.coveragePct)}% coberto hoje`}
            </span>
          </div>
        </div>

        <div className="alloc-table-wrap">
          <table className="alloc-table" aria-label="Linha do tempo dinâmica de capacidade de aporte">
            <thead>
              <tr>
                <th>Mês</th>
                <th className="num">Parcelas</th>
                <th className="num">Liberado (+)</th>
                <th className="num">Capacidade Total</th>
                <th className="num">Metas</th>
                <th className="num">Folga / Déficit</th>
                <th>Quita neste mês</th>
              </tr>
            </thead>
            <tbody>
              {capacity.timeline.map((pt) => (
                <tr key={pt.billingMonth}>
                  <td><strong>{pt.label}</strong></td>
                  <td className="num privacy-value">{currencyFmt.format(pt.committedInstallments)}</td>
                  <td className="num privacy-value" style={{ color: pt.cumulativeReleased > 0 ? 'var(--color-income)' : undefined }}>
                    {pt.cumulativeReleased > 0 ? `+${currencyFmt.format(pt.cumulativeReleased)}` : '—'}
                  </td>
                  <td className="num privacy-value" style={{ fontWeight: 700 }}>
                    {currencyFmt.format(pt.projectedCapacity)}
                  </td>
                  <td className="num privacy-value">{currencyFmt.format(pt.plannedGoalsMonthly)}</td>
                  <td className="num privacy-value">
                    <span className={`glass-pill ${pt.gap >= 0 ? 'glass-pill-income' : 'glass-pill-expense'}`}>
                      {pt.gap >= 0 ? '+' : ''}{currencyFmt.format(pt.gap)}
                    </span>
                  </td>
                  <td className="section-caption">
                    {pt.finishingMerchants.length > 0 ? pt.finishingMerchants.join(', ') : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
