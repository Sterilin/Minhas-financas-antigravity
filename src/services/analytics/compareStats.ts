import { MONTHS_SHORT_PT } from '@/config/appConfig';
import { isCreditCardTx } from '@/services/accounts/accountRegistry';
import { getCategoryGroup } from '@/services/analytics/categoryColors';
import { getLatestPeriod } from '@/services/analytics/dashboardStats';
import {
  QUARTERS_SHORT_PT,
  getAvailableYears,
  type ReportSourceFilter,
} from '@/services/analytics/reportStats';
import { round2 } from '@/services/pdf/pdfUtils';
import type {
  CategoryDefinition,
  CategoryGroup,
  ColorFamilyId,
  FinancialAccount,
  Transaction,
} from '@/types/schemas';

export type CompareGranularity = 'monthly' | 'quarterly' | 'yearly';

export interface ComparePeriodRef {
  year: number;
  index: number; // 0..11 mensal, 0..3 trimestral, 0 anual
}

export interface PeriodTotals {
  label: string;
  income: number;
  expenses: number;
  netBalance: number;
  savingsRate: number;
  grossContribution: number;
  redemption: number;
  netContribution: number;
  realContributionRatePct: number;
  byCategory: Record<string, number>;
}

export interface CompareMetricDelta {
  id: 'income' | 'expenses' | 'balance' | 'contribution';
  label: string;
  valueA: number;
  valueB: number;
  delta: number;
  deltaPct: number;
  isFavorable: boolean;
}

export interface CategoryCompareItem {
  category: string;
  amountA: number;
  amountB: number;
  delta: number;
  deltaPct: number;
}

export interface GroupCompareItem {
  groupId: string;
  groupName: string;
  colorFamily: ColorFamilyId;
  amountA: number;
  amountB: number;
  delta: number;
  deltaPct: number;
  children: CategoryCompareItem[];
}

export interface CompareResult {
  granularity: CompareGranularity;
  sourceFilter: ReportSourceFilter;
  periodA: PeriodTotals;
  periodB: PeriodTotals;
  metrics: CompareMetricDelta[];
  contributionDelta: CompareMetricDelta;
  topCategoryDiffs: CategoryCompareItem[];
  topGroupDiffs: GroupCompareItem[];
  periodStepDiff: number | null;
}

function getGranularityFactor(granularity: CompareGranularity): number {
  if (granularity === 'monthly') return 12;
  if (granularity === 'quarterly') return 4;
  return 1;
}

export function shiftComparePeriod(
  ref: ComparePeriodRef,
  granularity: CompareGranularity,
  deltaSteps: number,
): ComparePeriodRef {
  const factor = getGranularityFactor(granularity);
  const currentIndex = granularity === 'yearly' ? 0 : ref.index;
  const total = ref.year * factor + currentIndex + deltaSteps;
  const year = Math.floor(total / factor);
  const index = granularity === 'yearly' ? 0 : ((total % factor) + factor) % factor;
  return { year, index };
}

export function computeStepDifference(
  a: ComparePeriodRef,
  b: ComparePeriodRef,
  granularity: CompareGranularity,
): number {
  const factor = getGranularityFactor(granularity);
  const idxA = granularity === 'yearly' ? 0 : a.index;
  const idxB = granularity === 'yearly' ? 0 : b.index;
  return Math.abs(a.year * factor + idxA - (b.year * factor + idxB));
}

export function formatCompareLabel(
  ref: ComparePeriodRef,
  granularity: CompareGranularity,
): string {
  if (granularity === 'yearly') return String(ref.year);
  const shortYear = String(ref.year).slice(-2);
  if (granularity === 'quarterly') {
    const q = QUARTERS_SHORT_PT[Math.max(0, Math.min(3, ref.index))];
    return `${q}/${shortYear}`;
  }
  const m = MONTHS_SHORT_PT[Math.max(0, Math.min(11, ref.index))];
  return `${m}/${shortYear}`;
}

export function buildInitialCompareSelection(
  transactions: Transaction[],
  granularity: CompareGranularity,
): { periodA: ComparePeriodRef; periodB: ComparePeriodRef; sliderOffset: number } {
  const years = getAvailableYears(transactions);
  const latest = getLatestPeriod(transactions);
  const currentYear = years.length > 0 ? years[years.length - 1] : latest.year;

  const periodA: ComparePeriodRef =
    granularity === 'monthly'
      ? { year: latest.year, index: latest.month }
      : granularity === 'quarterly'
        ? { year: latest.year, index: Math.floor(latest.month / 3) }
        : { year: currentYear, index: 0 };

  const preferredOffset =
    granularity === 'monthly' ? 12 : granularity === 'quarterly' ? 4 : 1;

  let sliderOffset = preferredOffset;
  let candidateB = shiftComparePeriod(periodA, granularity, -preferredOffset);

  if (years.length > 0 && !years.includes(candidateB.year)) {
    sliderOffset = 1;
    candidateB = shiftComparePeriod(periodA, granularity, -1);
    if (!years.includes(candidateB.year)) {
      candidateB = { ...periodA };
    }
  }

  return {
    periodA,
    periodB: candidateB,
    sliderOffset,
  };
}

function matchesPeriod(
  tx: Transaction,
  ref: ComparePeriodRef,
  granularity: CompareGranularity,
): boolean {
  if (tx.fiscalYear !== ref.year) return false;
  if (granularity === 'yearly') return true;
  if (granularity === 'quarterly') {
    return Math.floor(tx.fiscalMonth / 3) === ref.index;
  }
  return tx.fiscalMonth === ref.index;
}

function safeDeltaPct(valueA: number, valueB: number): number {
  const delta = valueA - valueB;
  if (valueB === 0) {
    if (valueA === 0) return 0;
    return delta > 0 ? 100 : -100;
  }
  // Usa módulo no denominador para que Saldo B negativo nunca inverta o sinal da variação
  return round2((delta / Math.abs(valueB)) * 100);
}

function computePeriodTotals(
  transactions: Transaction[],
  ref: ComparePeriodRef,
  granularity: CompareGranularity,
  sourceFilter: ReportSourceFilter,
  accounts?: FinancialAccount[],
): PeriodTotals {
  let accountIncome = 0;
  let accountExpenses = 0;
  let cardExpenses = 0;
  let cardCredits = 0;
  let grossContribution = 0;
  let redemption = 0;
  const byCategory: Record<string, number> = {};

  const addCatExpense = (cat: string, val: number) => {
    byCategory[cat] = round2((byCategory[cat] ?? 0) + val);
  };

  for (const tx of transactions) {
    if (!matchesPeriod(tx, ref, granularity)) continue;
    if (tx.quarantined) continue;

    if (tx.investmentFlow === 'contribution') {
      grossContribution += tx.amount;
      continue;
    }
    if (tx.investmentFlow === 'redemption') {
      redemption += tx.amount;
      continue;
    }

    if (tx.isIgnored) continue;

    if (isCreditCardTx(tx, accounts)) {
      if (tx.type === 'expense') {
        cardExpenses += tx.amount;
        if (sourceFilter === 'all' || sourceFilter === 'card') {
          addCatExpense(tx.category, tx.amount);
        }
      } else {
        cardCredits += tx.amount;
      }
    } else if (tx.type === 'income') {
      accountIncome += tx.amount;
    } else {
      accountExpenses += tx.amount;
      if (sourceFilter === 'all' || sourceFilter === 'account') {
        addCatExpense(tx.category, tx.amount);
      }
    }
  }

  const cardNet = round2(Math.max(0, cardExpenses - cardCredits));
  const accInc = round2(accountIncome);
  const accExp = round2(accountExpenses);

  let income = 0;
  let expenses = 0;
  if (sourceFilter === 'all') {
    income = accInc;
    expenses = round2(accExp + cardNet);
  } else if (sourceFilter === 'account') {
    income = accInc;
    expenses = accExp;
  } else {
    income = 0;
    expenses = cardNet;
  }

  const netBalance = round2(income - expenses);
  const savingsRate = income > 0 ? round2((netBalance / income) * 100) : 0;
  const grossRounded = round2(grossContribution);
  const redempRounded = round2(redemption);
  const netContribution = round2(grossRounded - redempRounded);
  const realContributionRatePct = accInc > 0 ? round2((netContribution / accInc) * 100) : 0;

  return {
    label: formatCompareLabel(ref, granularity),
    income,
    expenses,
    netBalance,
    savingsRate,
    grossContribution: grossRounded,
    redemption: redempRounded,
    netContribution,
    realContributionRatePct,
    byCategory,
  };
}

export function computeComparison(params: {
  transactions: Transaction[];
  granularity: CompareGranularity;
  sourceFilter: ReportSourceFilter;
  periodA: ComparePeriodRef;
  periodB: ComparePeriodRef;
  accounts?: FinancialAccount[];
  categoryGroups?: CategoryGroup[];
  categoryDefinitions?: CategoryDefinition[];
}): CompareResult {
  const {
    transactions,
    granularity,
    sourceFilter,
    periodA,
    periodB,
    accounts,
    categoryGroups,
    categoryDefinitions,
  } = params;

  const totalsA = computePeriodTotals(transactions, periodA, granularity, sourceFilter, accounts);
  const totalsB = computePeriodTotals(transactions, periodB, granularity, sourceFilter, accounts);

  const incomeDelta = round2(totalsA.income - totalsB.income);
  const expensesDelta = round2(totalsA.expenses - totalsB.expenses);
  const balanceDelta = round2(totalsA.netBalance - totalsB.netBalance);
  const contribDeltaVal = round2(totalsA.netContribution - totalsB.netContribution);

  const metrics: CompareMetricDelta[] = [
    {
      id: 'income',
      label: 'Receita',
      valueA: totalsA.income,
      valueB: totalsB.income,
      delta: incomeDelta,
      deltaPct: safeDeltaPct(totalsA.income, totalsB.income),
      isFavorable: incomeDelta >= 0,
    },
    {
      id: 'expenses',
      label: 'Gastos',
      valueA: totalsA.expenses,
      valueB: totalsB.expenses,
      delta: expensesDelta,
      deltaPct: safeDeltaPct(totalsA.expenses, totalsB.expenses),
      isFavorable: expensesDelta <= 0,
    },
    {
      id: 'balance',
      label: 'Saldo',
      valueA: totalsA.netBalance,
      valueB: totalsB.netBalance,
      delta: balanceDelta,
      deltaPct: safeDeltaPct(totalsA.netBalance, totalsB.netBalance),
      isFavorable: balanceDelta >= 0,
    },
  ];

  const contributionDelta: CompareMetricDelta = {
    id: 'contribution',
    label: 'Aporte Real',
    valueA: totalsA.netContribution,
    valueB: totalsB.netContribution,
    delta: contribDeltaVal,
    deltaPct: safeDeltaPct(totalsA.netContribution, totalsB.netContribution),
    isFavorable: contribDeltaVal >= 0,
  };

  const allCats = new Set<string>([
    ...Object.keys(totalsA.byCategory),
    ...Object.keys(totalsB.byCategory),
  ]);

  const allCategoryItems: CategoryCompareItem[] = [];
  const groupAcc = new Map<
    string,
    {
      groupId: string;
      groupName: string;
      colorFamily: ColorFamilyId;
      amountA: number;
      amountB: number;
      children: CategoryCompareItem[];
    }
  >();

  for (const cat of allCats) {
    const amountA = round2(totalsA.byCategory[cat] ?? 0);
    const amountB = round2(totalsB.byCategory[cat] ?? 0);
    if (amountA === 0 && amountB === 0) continue;
    const item: CategoryCompareItem = {
      category: cat,
      amountA,
      amountB,
      delta: round2(amountA - amountB),
      deltaPct: safeDeltaPct(amountA, amountB),
    };
    allCategoryItems.push(item);

    const grp = getCategoryGroup(cat, categoryGroups, categoryDefinitions);
    let gEntry = groupAcc.get(grp.id);
    if (!gEntry) {
      gEntry = {
        groupId: grp.id,
        groupName: grp.name,
        colorFamily: grp.colorFamily,
        amountA: 0,
        amountB: 0,
        children: [],
      };
      groupAcc.set(grp.id, gEntry);
    }
    gEntry.amountA = round2(gEntry.amountA + amountA);
    gEntry.amountB = round2(gEntry.amountB + amountB);
    gEntry.children.push(item);
  }

  allCategoryItems.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const topGroupDiffs: GroupCompareItem[] = Array.from(groupAcc.values())
    .map((g) => ({
      groupId: g.groupId,
      groupName: g.groupName,
      colorFamily: g.colorFamily,
      amountA: g.amountA,
      amountB: g.amountB,
      delta: round2(g.amountA - g.amountB),
      deltaPct: safeDeltaPct(g.amountA, g.amountB),
      children: g.children.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)),
    }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const periodStepDiff =
    granularity === 'yearly'
      ? computeStepDifference(periodA, periodB, 'yearly')
      : computeStepDifference(periodA, periodB, granularity);

  return {
    granularity,
    sourceFilter,
    periodA: totalsA,
    periodB: totalsB,
    metrics,
    contributionDelta,
    topCategoryDiffs: allCategoryItems.slice(0, 6),
    topGroupDiffs,
    periodStepDiff,
  };
}
