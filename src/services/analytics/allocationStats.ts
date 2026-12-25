import {
  DEFAULT_ALLOCATION_RULE,
  DEFAULT_ESSENTIAL_CATEGORIES,
  MONTHS_SHORT_PT,
} from '@/config/appConfig';
import { isCreditCardTx } from '@/services/accounts/accountRegistry';
import { computeGoalProjection } from '@/services/analytics/goalStats';
import { computeInstallmentsSummary } from '@/services/analytics/installmentStats';
import { round2 } from '@/services/pdf/pdfUtils';
import type {
  AllocationRuleConfig,
  FinancialAccount,
  FinancialGoal,
  Transaction,
  UserSettings,
} from '@/types/schemas';

export interface EffectiveAllocationConfig {
  rule: AllocationRuleConfig;
  essentialCategories: string[];
  essentialSet: Set<string>;
  categoryBudgets: Record<string, number>;
  runwayTargetMonths: number;
}

export interface PeriodAllocationStats {
  year: number;
  month: number;
  label: string;
  income: number;
  essentialsAmount: number;
  lifestyleAmount: number;
  totalExpenses: number;
  grossContribution: number;
  redemption: number;
  netContribution: number;
  effectiveInvested: number;
  accountingSavings: number;
  idleCashSavings: number;
  essentialsPct: number;
  lifestylePct: number;
  investedPct: number;
  idleSavingsPct: number;
  totalSavingsPct: number;
  realContributionRatePct: number;
  byCategory: Record<string, number>;
  contributionTxs: Transaction[];
  redemptionTxs: Transaction[];
}

export interface CategoryBudgetStatusItem {
  category: string;
  isEssential: boolean;
  currentSpent: number;
  avg3m: number;
  limit: number | null;
  usagePct: number;
  overAmount: number;
  status: 'over' | 'warning' | 'ok' | 'unset';
  monthsSavedIfOnLimit: number;
}

export interface CategoryBudgetsSummary {
  items: CategoryBudgetStatusItem[];
  totalBudgeted: number;
  totalSpentInBudgeted: number;
  totalOverAmount: number;
  totalMonthsSavedIfOnLimits: number;
  referenceGoalTitle: string | null;
}

export interface CapacityTimelinePoint {
  billingMonth: string;
  label: string;
  committedInstallments: number;
  cumulativeReleased: number;
  projectedCapacity: number;
  plannedGoalsMonthly: number;
  gap: number;
  finishingMerchants: string[];
}

export interface ContributionCapacitySummary {
  avgIncome3m: number;
  avgExpense3m: number;
  baseMonthlySurplus: number;
  avgNetContribution3m: number;
  currentInstallmentsCommitted: number;
  totalFutureRelease: number;
  plannedGoalsMonthly: number;
  coveragePct: number;
  horizonMonths: number;
  timeline: CapacityTimelinePoint[];
}

function periodSerial(year: number, month0: number): number {
  return year * 12 + month0;
}

function formatMonthLabel(year: number, month0: number): string {
  return `${MONTHS_SHORT_PT[month0] ?? month0 + 1}/${String(year).slice(-2)}`;
}

export function normalizeAllocationRule(raw?: AllocationRuleConfig): AllocationRuleConfig {
  const base = raw ?? DEFAULT_ALLOCATION_RULE;
  const e = Number.isFinite(base.essentialsPct) ? Math.max(0, Math.min(100, base.essentialsPct)) : 50;
  const l = Number.isFinite(base.lifestylePct) ? Math.max(0, Math.min(100, base.lifestylePct)) : 20;
  const s = Number.isFinite(base.savingsPct) ? Math.max(0, Math.min(100, base.savingsPct)) : 30;
  const sum = e + l + s;
  if (sum <= 0) return { ...DEFAULT_ALLOCATION_RULE };
  if (Math.abs(sum - 100) < 0.01) {
    return {
      essentialsPct: round2(e),
      lifestylePct: round2(l),
      savingsPct: round2(s),
    };
  }
  const essentialsPct = round2((e / sum) * 100);
  const lifestylePct = round2((l / sum) * 100);
  const savingsPct = round2(Math.max(0, 100 - essentialsPct - lifestylePct));
  return { essentialsPct, lifestylePct, savingsPct };
}

export function getEffectiveAllocationConfig(settings: UserSettings): EffectiveAllocationConfig {
  const essentialCategories =
    Array.isArray(settings.essentialCategories) && settings.essentialCategories.length > 0
      ? settings.essentialCategories
      : [...DEFAULT_ESSENTIAL_CATEGORIES];

  const categoryBudgets: Record<string, number> = {};
  if (settings.categoryBudgets && typeof settings.categoryBudgets === 'object') {
    for (const [key, val] of Object.entries(settings.categoryBudgets)) {
      if (key.trim() && typeof val === 'number' && Number.isFinite(val) && val > 0) {
        categoryBudgets[key.trim()] = round2(val);
      }
    }
  }

  const rawRunway = settings.runwayTargetMonths ?? 6;
  const runwayTargetMonths = Math.min(12, Math.max(3, Math.round(rawRunway)));

  return {
    rule: normalizeAllocationRule(settings.allocationRule),
    essentialCategories,
    essentialSet: new Set(essentialCategories.map((c) => c.toLowerCase().trim())),
    categoryBudgets,
    runwayTargetMonths,
  };
}

/**
 * Calcula a alocação real de um mês fiscal (Essenciais, Estilo de Vida, Aporte Real
 * efetivado e Sobra parada em conta) comparada com a renda do período.
 */
export function computePeriodAllocation(
  transactions: Transaction[],
  settings: UserSettings,
  year: number,
  month: number,
): PeriodAllocationStats {
  const cfg = getEffectiveAllocationConfig(settings);
  let accountIncome = 0;
  let cardCredits = 0;
  let essentialsRaw = 0;
  let lifestyleRaw = 0;
  let grossContribution = 0;
  let redemption = 0;
  const byCategory: Record<string, number> = {};
  const contributionTxs: Transaction[] = [];
  const redemptionTxs: Transaction[] = [];

  for (const tx of transactions) {
    if (tx.fiscalYear !== year || tx.fiscalMonth !== month) continue;
    if (tx.quarantined) continue;

    if (tx.investmentFlow === 'contribution') {
      grossContribution += tx.amount;
      contributionTxs.push(tx);
      continue;
    }
    if (tx.investmentFlow === 'redemption') {
      redemption += tx.amount;
      redemptionTxs.push(tx);
      continue;
    }

    if (tx.isIgnored) continue;

    const card = isCreditCardTx(tx, settings.accounts);
    if (card) {
      if (tx.type === 'expense') {
        const isEss = cfg.essentialSet.has(tx.category.toLowerCase().trim());
        if (isEss) essentialsRaw += tx.amount;
        else lifestyleRaw += tx.amount;
        byCategory[tx.category] = round2((byCategory[tx.category] ?? 0) + tx.amount);
      } else {
        cardCredits += tx.amount;
      }
    } else if (tx.type === 'income') {
      accountIncome += tx.amount;
    } else {
      const isEss = cfg.essentialSet.has(tx.category.toLowerCase().trim());
      if (isEss) essentialsRaw += tx.amount;
      else lifestyleRaw += tx.amount;
      byCategory[tx.category] = round2((byCategory[tx.category] ?? 0) + tx.amount);
    }
  }

  // Abate eventuais estornos de cartão do bloco de estilo de vida (ou essenciais se zerar)
  let remainingCredit = cardCredits;
  if (remainingCredit > 0) {
    const deductLifestyle = Math.min(lifestyleRaw, remainingCredit);
    lifestyleRaw -= deductLifestyle;
    remainingCredit -= deductLifestyle;
  }
  if (remainingCredit > 0) {
    essentialsRaw = Math.max(0, essentialsRaw - remainingCredit);
  }

  const income = round2(accountIncome);
  const essentialsAmount = round2(essentialsRaw);
  const lifestyleAmount = round2(lifestyleRaw);
  const totalExpenses = round2(essentialsAmount + lifestyleAmount);
  const grossRounded = round2(grossContribution);
  const redempRounded = round2(redemption);
  const netContribution = round2(grossRounded - redempRounded);
  const effectiveInvested = round2(Math.max(0, netContribution));
  const accountingSavings = round2(Math.max(0, income - totalExpenses));
  const idleCashSavings = round2(Math.max(0, accountingSavings - effectiveInvested));

  const pctOfIncome = (val: number) => (income > 0 ? round2((val / income) * 100) : 0);

  return {
    year,
    month,
    label: formatMonthLabel(year, month),
    income,
    essentialsAmount,
    lifestyleAmount,
    totalExpenses,
    grossContribution: grossRounded,
    redemption: redempRounded,
    netContribution,
    effectiveInvested,
    accountingSavings,
    idleCashSavings,
    essentialsPct: pctOfIncome(essentialsAmount),
    lifestylePct: pctOfIncome(lifestyleAmount),
    investedPct: pctOfIncome(effectiveInvested),
    idleSavingsPct: pctOfIncome(idleCashSavings),
    totalSavingsPct: pctOfIncome(accountingSavings),
    realContributionRatePct: pctOfIncome(netContribution),
    byCategory,
    contributionTxs: contributionTxs.sort((a, b) => b.amount - a.amount),
    redemptionTxs: redemptionTxs.sort((a, b) => b.amount - a.amount),
  };
}

export function computeAllocationHistory(
  transactions: Transaction[],
  settings: UserSettings,
  periods: Array<{ year: number; month: number }>,
): PeriodAllocationStats[] {
  return periods.map((p) => computePeriodAllocation(transactions, settings, p.year, p.month));
}

function getCategoryAvg3m(
  transactions: Transaction[],
  _settings: UserSettings,
  targetYear: number,
  targetMonth: number,
): { avgs: Record<string, number>; monthsCount: number } {
  const targetSerial = periodSerial(targetYear, targetMonth);
  const buckets = new Map<number, Record<string, number>>();

  for (const tx of transactions) {
    if (tx.isIgnored || tx.quarantined || tx.investmentFlow) continue;
    if (tx.type !== 'expense') continue;
    const s = periodSerial(tx.fiscalYear, tx.fiscalMonth);
    if (s > targetSerial || s < targetSerial - 2) continue;
    const map = buckets.get(s) ?? {};
    map[tx.category] = round2((map[tx.category] ?? 0) + tx.amount);
    buckets.set(s, map);
  }

  const monthsCount = Math.max(1, buckets.size);
  const totals: Record<string, number> = {};
  for (const map of buckets.values()) {
    for (const [cat, val] of Object.entries(map)) {
      totals[cat] = (totals[cat] ?? 0) + val;
    }
  }

  const avgs: Record<string, number> = {};
  for (const [cat, sum] of Object.entries(totals)) {
    avgs[cat] = round2(sum / monthsCount);
  }

  return { avgs, monthsCount: buckets.size };
}

/**
 * Sugere tetos mensais por categoria com base na média dos últimos 3 meses fiscais,
 * opcionalmente aplicando redução % nas categorias variáveis (não essenciais).
 */
export function suggestCategoryBudgets(
  transactions: Transaction[],
  settings: UserSettings,
  targetYear: number,
  targetMonth: number,
  variableDiscountPct = 0,
): Record<string, number> {
  const cfg = getEffectiveAllocationConfig(settings);
  const { avgs } = getCategoryAvg3m(transactions, settings, targetYear, targetMonth);
  const discount = Math.max(0, Math.min(80, variableDiscountPct));
  const out: Record<string, number> = {};

  for (const [cat, avg] of Object.entries(avgs)) {
    if (avg <= 0) continue;
    const isEss = cfg.essentialSet.has(cat.toLowerCase().trim());
    const adjusted = isEss || discount === 0 ? avg : avg * (1 - discount / 100);
    // Arredonda para múltiplos de R$ 10 para facilitar gestão prática
    const rounded = Math.max(10, Math.round(adjusted / 10) * 10);
    out[cat] = rounded;
  }
  return out;
}

/**
 * Estima quantos meses uma economia mensal adicional antecipa o atingimento de uma meta.
 */
export function estimateMonthsSavedOnGoal(
  goal: FinancialGoal | null,
  effectiveCurrent: number,
  extraMonthlySavings: number,
  nowDate: Date = new Date(),
): number {
  if (!goal || extraMonthlySavings <= 0) return 0;
  const baseProj = computeGoalProjection(goal, effectiveCurrent, nowDate, effectiveCurrent);
  if (baseProj.isCompleted) return 0;

  const boostGoal: FinancialGoal = {
    ...goal,
    monthlyContribution: (goal.monthlyContribution ?? 0) + extraMonthlySavings,
  };
  const boostProj = computeGoalProjection(boostGoal, effectiveCurrent, nowDate, effectiveCurrent);
  if (boostProj.monthsLeft === null) return 0;
  if (baseProj.monthsLeft === null) return 0;
  return Math.max(0, baseProj.monthsLeft - boostProj.monthsLeft);
}

export function computeCategoryBudgetsStatus(params: {
  transactions: Transaction[];
  settings: UserSettings;
  year: number;
  month: number;
  referenceGoal: FinancialGoal | null;
  referenceGoalCurrent: number;
  nowDate?: Date;
}): CategoryBudgetsSummary {
  const {
    transactions,
    settings,
    year,
    month,
    referenceGoal,
    referenceGoalCurrent,
    nowDate = new Date(),
  } = params;
  const cfg = getEffectiveAllocationConfig(settings);
  const allocation = computePeriodAllocation(transactions, settings, year, month);
  const { avgs } = getCategoryAvg3m(transactions, settings, year, month);

  const allCats = new Set<string>([
    ...Object.keys(allocation.byCategory),
    ...Object.keys(avgs),
    ...Object.keys(cfg.categoryBudgets),
  ]);

  const items: CategoryBudgetStatusItem[] = [];
  let totalBudgeted = 0;
  let totalSpentInBudgeted = 0;
  let totalOverAmount = 0;

  for (const cat of allCats) {
    const currentSpent = round2(allocation.byCategory[cat] ?? 0);
    const avg3m = round2(avgs[cat] ?? 0);
    const limit = cfg.categoryBudgets[cat] ?? null;
    if (currentSpent === 0 && avg3m === 0 && limit === null) continue;

    const isEssential = cfg.essentialSet.has(cat.toLowerCase().trim());
    let usagePct = 0;
    let overAmount = 0;
    let status: CategoryBudgetStatusItem['status'] = 'unset';
    let monthsSavedIfOnLimit = 0;

    if (limit !== null && limit > 0) {
      totalBudgeted += limit;
      totalSpentInBudgeted += currentSpent;
      usagePct = round2((currentSpent / limit) * 100);
      overAmount = round2(Math.max(0, currentSpent - limit));
      if (overAmount > 0) {
        status = 'over';
        totalOverAmount += overAmount;
        monthsSavedIfOnLimit = estimateMonthsSavedOnGoal(
          referenceGoal,
          referenceGoalCurrent,
          overAmount,
          nowDate,
        );
      } else if (usagePct >= 80) {
        status = 'warning';
      } else {
        status = 'ok';
      }
    }

    items.push({
      category: cat,
      isEssential,
      currentSpent,
      avg3m,
      limit,
      usagePct,
      overAmount,
      status,
      monthsSavedIfOnLimit,
    });
  }

  const orderRank: Record<CategoryBudgetStatusItem['status'], number> = {
    over: 0,
    warning: 1,
    ok: 2,
    unset: 3,
  };
  items.sort((a, b) => {
    const r = orderRank[a.status] - orderRank[b.status];
    if (r !== 0) return r;
    return b.currentSpent - a.currentSpent;
  });

  const roundedTotalOver = round2(totalOverAmount);
  const totalMonthsSavedIfOnLimits = estimateMonthsSavedOnGoal(
    referenceGoal,
    referenceGoalCurrent,
    roundedTotalOver,
    nowDate,
  );

  return {
    items,
    totalBudgeted: round2(totalBudgeted),
    totalSpentInBudgeted: round2(totalSpentInBudgeted),
    totalOverAmount: roundedTotalOver,
    totalMonthsSavedIfOnLimits,
    referenceGoalTitle: referenceGoal?.title ?? null,
  };
}

/**
 * Calcula a Capacidade Real de Aporte em horizonte dinâmico até a quitação
 * de todas as parcelas ativas cadastradas.
 */
export function computeContributionCapacity(params: {
  transactions: Transaction[];
  settings: UserSettings;
  goals: FinancialGoal[];
  accounts?: FinancialAccount[];
}): ContributionCapacitySummary {
  const { transactions, settings, goals, accounts } = params;

  // Coleta últimos 3 meses ativos para estimar sobra base e aporte real médio
  const serials = new Map<number, { y: number; m: number }>();
  for (const tx of transactions) {
    if (tx.quarantined) continue;
    const s = periodSerial(tx.fiscalYear, tx.fiscalMonth);
    if (!serials.has(s)) serials.set(s, { y: tx.fiscalYear, m: tx.fiscalMonth });
  }
  const orderedPeriods = Array.from(serials.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([, val]) => val);

  const recentStats = orderedPeriods
    .slice(0, 6)
    .map((p) => computePeriodAllocation(transactions, settings, p.y, p.m))
    .filter((s) => s.income > 0 || s.totalExpenses > 0)
    .slice(0, 3);

  const count = recentStats.length;
  const avgIncome3m =
    count > 0 ? round2(recentStats.reduce((a, b) => a + b.income, 0) / count) : 0;
  const avgExpense3m =
    count > 0 ? round2(recentStats.reduce((a, b) => a + b.totalExpenses, 0) / count) : 0;
  const baseMonthlySurplus = round2(Math.max(0, avgIncome3m - avgExpense3m));
  const avgNetContribution3m =
    count > 0 ? round2(recentStats.reduce((a, b) => a + b.netContribution, 0) / count) : 0;

  const activeGoals = goals.filter((g) => !g.deletedAt);
  const plannedGoalsMonthly = round2(
    activeGoals.reduce((acc, g) => acc + Math.max(0, g.monthlyContribution ?? 0), 0),
  );

  const instSummary = computeInstallmentsSummary(transactions, accounts, 'all');
  const currentInstallmentsCommitted = round2(instSummary.currentMonthCommitted);

  // Horizonte dinâmico até a quitação da última parcela ativa (mín 6m se não houver, teto 36m)
  let timeline: CapacityTimelinePoint[] = [];
  if (instSummary.timeline.length > 0) {
    const startIdx = Math.max(
      0,
      instSummary.timeline.findIndex((t) => t.isCurrentReference),
    );
    const futurePoints = instSummary.timeline.slice(startIdx, startIdx + 36);
    const baseline = futurePoints[0]?.totalAmount ?? currentInstallmentsCommitted;

    timeline = futurePoints.map((pt) => {
      const cumulativeReleased = round2(Math.max(0, baseline - pt.totalAmount));
      const projectedCapacity = round2(baseMonthlySurplus + cumulativeReleased);
      return {
        billingMonth: pt.billingMonth,
        label: pt.label,
        committedInstallments: pt.totalAmount,
        cumulativeReleased,
        projectedCapacity,
        plannedGoalsMonthly,
        gap: round2(projectedCapacity - plannedGoalsMonthly),
        finishingMerchants: pt.finishingMerchants,
      };
    });
  } else {
    const latest = orderedPeriods[0] ?? {
      y: new Date().getFullYear(),
      m: new Date().getMonth(),
    };
    const startSerial = periodSerial(latest.y, latest.m);
    for (let i = 0; i < 6; i += 1) {
      const s = startSerial + i;
      const y = Math.floor(s / 12);
      const m = ((s % 12) + 12) % 12;
      timeline.push({
        billingMonth: `${y}-${String(m + 1).padStart(2, '0')}`,
        label: formatMonthLabel(y, m),
        committedInstallments: 0,
        cumulativeReleased: 0,
        projectedCapacity: baseMonthlySurplus,
        plannedGoalsMonthly,
        gap: round2(baseMonthlySurplus - plannedGoalsMonthly),
        finishingMerchants: [],
      });
    }
  }

  const totalFutureRelease =
    timeline.length > 0 ? timeline[timeline.length - 1].cumulativeReleased : 0;
  const coveragePct =
    plannedGoalsMonthly > 0
      ? round2(Math.min(200, (baseMonthlySurplus / plannedGoalsMonthly) * 100))
      : baseMonthlySurplus > 0
        ? 100
        : 0;

  return {
    avgIncome3m,
    avgExpense3m,
    baseMonthlySurplus,
    avgNetContribution3m,
    currentInstallmentsCommitted,
    totalFutureRelease,
    plannedGoalsMonthly,
    coveragePct,
    horizonMonths: timeline.length,
    timeline,
  };
}
