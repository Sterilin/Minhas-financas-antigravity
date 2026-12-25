import { MONTHS_SHORT_PT } from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  getBalanceAccounts,
  isCreditCardTx,
  resolveTransactionAccountId,
} from '@/services/accounts/accountRegistry';
import { getLatestPeriod, isLaterEntry } from '@/services/analytics/dashboardStats';
import {
  computeHoltWintersForecast,
  type HoltWintersResult,
} from '@/services/analytics/holtWinters';
import { round2 } from '@/services/pdf/pdfUtils';
import type { FinancialAccount, Transaction } from '@/types/schemas';

export type ReportGranularity = 'monthly' | 'quarterly';
export type ReportSourceFilter = 'all' | 'account' | 'card';

export const QUARTERS_SHORT_PT = ['Q1', 'Q2', 'Q3', 'Q4'] as const;

export interface ReportFilterState {
  selectedYears: number[];
  selectionsByYear: Record<number, number[]>;
  granularity: ReportGranularity;
  sourceFilter: ReportSourceFilter;
}

export interface ReportPeriodPoint {
  key: string;
  year: number;
  index: number; // 0..11 (mensal) ou 0..3 (trimestral)
  label: string;
  income: number;
  expenses: number;
  netFlow: number;
  bradescoBalance: number;
  santanderBalance: number;
  balance: number;
}

export interface BalanceHistoryPoint {
  year: number;
  index: number;
  label: string;
  balance: number;
}

export interface ReportSummary {
  points: ReportPeriodPoint[];
  totalIncome: number;
  totalExpenses: number;
  netFlow: number;
  savingsRate: number;
  endingBalance: number;
  endingBradescoBalance: number;
  endingSantanderBalance: number;
  endingBalancesByAccount: Array<{ accountId: string; name: string; balance: number }>;
  continuousBalanceHistory: BalanceHistoryPoint[];
  isCustomSelection: boolean;
}

export interface ProjectionScenarioCard {
  id: 'base' | 'optimistic' | 'conservative';
  label: string;
  finalValue: number;
  deltaAmount: number;
  deltaPct: number;
  targetLabel: string;
}

export interface ProjectionTimeline {
  labels: string[];
  years: number[];
  historical: Array<number | null>;
  projected: Array<number | null>;
  upper: Array<number | null>;
  lower: Array<number | null>;
  model: HoltWintersResult;
  scenarios: ProjectionScenarioCard[];
}

interface MonthlyBucket {
  accountIncome: number;
  accountExpenses: number;
  cardExpenses: number;
  cardCredits: number;
  activeCount: number;
  endByAcc: Map<string, { balance: number; date: string; seq?: number }>;
}

function periodKey(year: number, month0: number): string {
  return `${year}-${String(month0 + 1).padStart(2, '0')}`;
}

function ymToSerial(year: number, month0: number): number {
  return year * 12 + month0;
}

function serialToYm(serial: number): { year: number; month: number } {
  return {
    year: Math.floor(serial / 12),
    month: ((serial % 12) + 12) % 12,
  };
}

export function getAvailableYears(transactions: Transaction[]): number[] {
  const years = new Set<number>();
  for (const tx of transactions) {
    years.add(tx.fiscalYear);
  }
  return Array.from(years).sort((a, b) => a - b);
}

export function buildLast12MonthsFilter(
  transactions: Transaction[],
  sourceFilter: ReportSourceFilter = 'all',
): ReportFilterState {
  const availableYears = new Set(getAvailableYears(transactions));
  const latest = getLatestPeriod(transactions);
  const selectedYearsSet = new Set<number>();
  const selectionsByYear: Record<number, number[]> = {};

  for (let i = 0; i < 12; i += 1) {
    let y = latest.year;
    let m = latest.month - i;
    while (m < 0) {
      m += 12;
      y -= 1;
    }
    if (availableYears.size > 0 && !availableYears.has(y)) continue;

    selectedYearsSet.add(y);
    if (!selectionsByYear[y]) selectionsByYear[y] = [];
    selectionsByYear[y].push(m);
  }

  const selectedYears = Array.from(selectedYearsSet).sort((a, b) => a - b);
  for (const y of selectedYears) {
    selectionsByYear[y].sort((a, b) => a - b);
  }

  return {
    selectedYears,
    selectionsByYear,
    granularity: 'monthly',
    sourceFilter,
  };
}

export function buildAllYearsFilter(
  availableYears: number[],
  granularity: ReportGranularity = 'monthly',
  sourceFilter: ReportSourceFilter = 'all',
): ReportFilterState {
  const sortedYears = [...availableYears].sort((a, b) => a - b);
  const fullIndices =
    granularity === 'monthly'
      ? Array.from({ length: 12 }, (_, idx) => idx)
      : [0, 1, 2, 3];
  const selectionsByYear: Record<number, number[]> = {};
  for (const y of sortedYears) {
    selectionsByYear[y] = [...fullIndices];
  }
  return {
    selectedYears: sortedYears,
    selectionsByYear,
    granularity,
    sourceFilter,
  };
}

function emptyMonthlyBucket(): MonthlyBucket {
  return {
    accountIncome: 0,
    accountExpenses: 0,
    cardExpenses: 0,
    cardCredits: 0,
    activeCount: 0,
    endByAcc: new Map(),
  };
}

export function computeReportSummary(
  transactions: Transaction[],
  filter: ReportFilterState,
  configuredAccounts?: FinancialAccount[],
): ReportSummary {
  const emptyResult: ReportSummary = {
    points: [],
    totalIncome: 0,
    totalExpenses: 0,
    netFlow: 0,
    savingsRate: 0,
    endingBalance: 0,
    endingBradescoBalance: 0,
    endingSantanderBalance: 0,
    endingBalancesByAccount: [],
    continuousBalanceHistory: [],
    isCustomSelection: false,
  };

  if (transactions.length === 0) {
    return emptyResult;
  }

  const accounts = configuredAccounts && configuredAccounts.length > 0
    ? configuredAccounts
    : ensureAccountsFromSettings({
        theme: 'system',
        glassPreset: 'balanced',
        glassIntensity: 68,
        privacyMode: false,
        fiscalStartDay: 16,
        cardFiscalBasis: 'invoice_month',
        paretoScope: 'card',
        allowedEmail: '',
        syncFolderName: '',
        legacySheetName: '',
        driveFolders: { bradesco: '', santanderAccount: '', santanderCard: '' },
        fixedCostCategories: [],
        ignorePatterns: [],
      });
  const balanceAccounts = getBalanceAccounts(accounts);
  const balanceIds = new Set(balanceAccounts.map((a) => a.id));

  // Agrupa transações ativas por período fiscal e acompanha o último saldo conhecido por conta
  const buckets = new Map<string, MonthlyBucket>();
  let minSerial = Number.POSITIVE_INFINITY;
  let maxSerial = Number.NEGATIVE_INFINITY;

  for (const tx of transactions) {
    const serial = ymToSerial(tx.fiscalYear, tx.fiscalMonth);
    if (serial < minSerial) minSerial = serial;
    if (serial > maxSerial) maxSerial = serial;

    const key = periodKey(tx.fiscalYear, tx.fiscalMonth);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = emptyMonthlyBucket();
      buckets.set(key, bucket);
    }

    const accId = resolveTransactionAccountId(tx, accounts);

    // Saldo bancário continua sendo rastreado mesmo em linhas ignoradas (ex.: transferência)
    if (tx.balanceAfter !== undefined && balanceIds.has(accId)) {
      const curr = bucket.endByAcc.get(accId);
      if (!curr || isLaterEntry(tx.date, tx.sequence, curr.date, curr.seq)) {
        bucket.endByAcc.set(accId, { balance: tx.balanceAfter, date: tx.date, seq: tx.sequence });
      }
    }

    if (tx.isIgnored) continue;
    bucket.activeCount += 1;

    if (isCreditCardTx({ ...tx, accountId: accId }, accounts)) {
      if (tx.type === 'expense') bucket.cardExpenses += tx.amount;
      else bucket.cardCredits += tx.amount;
    } else if (tx.type === 'income') {
      bucket.accountIncome += tx.amount;
    } else {
      bucket.accountExpenses += tx.amount;
    }
  }

  if (!Number.isFinite(minSerial) || !Number.isFinite(maxSerial)) {
    return emptyResult;
  }

  // Constrói linha cronológica contínua com carry-forward de saldo (evita quedas falsas para 0)
  const monthlyBalMap = new Map<
    string,
    { bradesco: number; santander: number; total: number; byAccount: Record<string, number> }
  >();
  const runningByAcc = new Map<string, number>();

  for (let serial = minSerial; serial <= maxSerial; serial += 1) {
    const { year, month } = serialToYm(serial);
    const key = periodKey(year, month);
    const bucket = buckets.get(key);
    if (bucket) {
      for (const [accId, entry] of bucket.endByAcc.entries()) {
        runningByAcc.set(accId, entry.balance);
      }
    }

    const byAccount: Record<string, number> = {};
    let total = 0;
    for (const acc of balanceAccounts) {
      const val = round2(runningByAcc.get(acc.id) ?? 0);
      byAccount[acc.id] = val;
      total += val;
    }

    monthlyBalMap.set(key, {
      bradesco: byAccount.bradesco ?? 0,
      santander: byAccount.santander_account ?? 0,
      total: round2(total),
      byAccount,
    });
  }

  const isMonthly = filter.granularity === 'monthly';
  const fullCount = isMonthly ? 12 : 4;
  const sortedYears = [...filter.selectedYears].sort((a, b) => a - b);

  let isCustomSelection = false;
  const points: ReportPeriodPoint[] = [];

  for (const year of sortedYears) {
    const selectedIndices = [...(filter.selectionsByYear[year] ?? [])].sort((a, b) => a - b);
    if (selectedIndices.length > 0 && selectedIndices.length < fullCount) {
      isCustomSelection = true;
    }

    for (const idx of selectedIndices) {
      if (isMonthly) {
        if (idx < 0 || idx > 11) continue;
        const key = periodKey(year, idx);
        const bucket = buckets.get(key);
        const cardNet = round2(Math.max(0, (bucket?.cardExpenses ?? 0) - (bucket?.cardCredits ?? 0)));
        const accInc = round2(bucket?.accountIncome ?? 0);
        const accExp = round2(bucket?.accountExpenses ?? 0);

        let income = 0;
        let expenses = 0;
        if (filter.sourceFilter === 'all') {
          income = accInc;
          expenses = round2(accExp + cardNet);
        } else if (filter.sourceFilter === 'account') {
          income = accInc;
          expenses = accExp;
        } else {
          income = 0;
          expenses = cardNet;
        }

        const isEmpty =
          filter.sourceFilter === 'card'
            ? expenses === 0
            : income === 0 && expenses === 0 && (bucket?.activeCount ?? 0) === 0;
        if (isEmpty) continue;

        const bal = monthlyBalMap.get(key) ?? { bradesco: 0, santander: 0, total: 0 };
        points.push({
          key,
          year,
          index: idx,
          label: MONTHS_SHORT_PT[idx],
          income,
          expenses,
          netFlow: round2(income - expenses),
          bradescoBalance: bal.bradesco,
          santanderBalance: bal.santander,
          balance: bal.total,
        });
      } else {
        if (idx < 0 || idx > 3) continue;
        const startMonth = idx * 3;
        let accInc = 0;
        let accExp = 0;
        let cardExp = 0;
        let cardCred = 0;
        let activeCount = 0;
        let lastQuarterBal = { bradesco: 0, santander: 0, total: 0 };
        let hasBal = false;

        for (let m = startMonth; m < startMonth + 3; m += 1) {
          const serial = ymToSerial(year, m);
          const key = periodKey(year, m);
          const bucket = buckets.get(key);
          if (bucket) {
            accInc += bucket.accountIncome;
            accExp += bucket.accountExpenses;
            cardExp += bucket.cardExpenses;
            cardCred += bucket.cardCredits;
            activeCount += bucket.activeCount;
          }
          if (serial <= maxSerial) {
            const foundBal = monthlyBalMap.get(key);
            if (foundBal) {
              lastQuarterBal = foundBal;
              hasBal = true;
            }
          }
        }

        const cardNet = round2(Math.max(0, cardExp - cardCred));
        const incRounded = round2(accInc);
        const expRounded = round2(accExp);

        let income = 0;
        let expenses = 0;
        if (filter.sourceFilter === 'all') {
          income = incRounded;
          expenses = round2(expRounded + cardNet);
        } else if (filter.sourceFilter === 'account') {
          income = incRounded;
          expenses = expRounded;
        } else {
          income = 0;
          expenses = cardNet;
        }

        const isEmpty =
          filter.sourceFilter === 'card'
            ? expenses === 0
            : income === 0 && expenses === 0 && activeCount === 0;
        if (isEmpty) continue;

        points.push({
          key: `${year}-Q${idx + 1}`,
          year,
          index: idx,
          label: QUARTERS_SHORT_PT[idx],
          income,
          expenses,
          netFlow: round2(income - expenses),
          bradescoBalance: hasBal ? lastQuarterBal.bradesco : 0,
          santanderBalance: hasBal ? lastQuarterBal.santander : 0,
          balance: hasBal ? lastQuarterBal.total : 0,
        });
      }
    }
  }

  const totalIncome = round2(points.reduce((acc, p) => acc + p.income, 0));
  const totalExpenses = round2(points.reduce((acc, p) => acc + p.expenses, 0));
  const netFlow = round2(totalIncome - totalExpenses);
  const savingsRate = totalIncome > 0 ? round2((netFlow / totalIncome) * 100) : 0;

  const lastPoint = points.length > 0 ? points[points.length - 1] : null;
  const endingBalance = lastPoint ? lastPoint.balance : 0;
  const endingBradescoBalance = lastPoint ? lastPoint.bradescoBalance : 0;
  const endingSantanderBalance = lastPoint ? lastPoint.santanderBalance : 0;
  const lastBalLookupKey = lastPoint
    ? isMonthly
      ? lastPoint.key
      : periodKey(lastPoint.year, Math.min(11, lastPoint.index * 3 + 2))
    : null;
  const lastByAccount = (lastBalLookupKey ? monthlyBalMap.get(lastBalLookupKey)?.byAccount : undefined) ?? {};
  const endingBalancesByAccount = balanceAccounts.map((acc) => ({
    accountId: acc.id,
    name: acc.name,
    balance: lastByAccount[acc.id] ?? 0,
  }));

  // Histórico contínuo completo para treinar o Holt-Winters (mesmo quando filtrado em 12 meses)
  let endSerialForModel = maxSerial;
  if (lastPoint) {
    const endMonth = isMonthly ? lastPoint.index : Math.min(11, lastPoint.index * 3 + 2);
    endSerialForModel = Math.min(maxSerial, ymToSerial(lastPoint.year, endMonth));
  }

  const continuousBalanceHistory: BalanceHistoryPoint[] = [];
  if (isMonthly) {
    for (let serial = minSerial; serial <= endSerialForModel; serial += 1) {
      const { year, month } = serialToYm(serial);
      const bal = monthlyBalMap.get(periodKey(year, month))?.total ?? 0;
      continuousBalanceHistory.push({
        year,
        index: month,
        label: MONTHS_SHORT_PT[month],
        balance: bal,
      });
    }
  } else {
    const startYm = serialToYm(minSerial);
    const endYm = serialToYm(endSerialForModel);
    const minQ = startYm.year * 4 + Math.floor(startYm.month / 3);
    const maxQ = endYm.year * 4 + Math.floor(endYm.month / 3);

    for (let qSerial = minQ; qSerial <= maxQ; qSerial += 1) {
      const year = Math.floor(qSerial / 4);
      const qIdx = ((qSerial % 4) + 4) % 4;
      const lastMonthSerial = Math.min(
        endSerialForModel,
        ymToSerial(year, qIdx * 3 + 2),
      );
      const { year: bmY, month: bmM } = serialToYm(lastMonthSerial);
      const bal = monthlyBalMap.get(periodKey(bmY, bmM))?.total ?? 0;
      continuousBalanceHistory.push({
        year,
        index: qIdx,
        label: QUARTERS_SHORT_PT[qIdx],
        balance: bal,
      });
    }
  }

  return {
    points,
    totalIncome,
    totalExpenses,
    netFlow,
    savingsRate,
    endingBalance,
    endingBradescoBalance,
    endingSantanderBalance,
    endingBalancesByAccount,
    continuousBalanceHistory,
    isCustomSelection,
  };
}

export function buildProjectionTimeline(
  summary: ReportSummary,
  granularity: ReportGranularity,
  horizon: number,
): ProjectionTimeline {
  const isMonthly = granularity === 'monthly';
  const seasonLength = isMonthly ? 12 : 4;
  const maxHistVisible = isMonthly ? 12 : 8;
  const series = summary.continuousBalanceHistory;

  const model = computeHoltWintersForecast(
    series.map((p) => p.balance),
    {
      horizon,
      seasonLength,
      confidenceZ: 1.96,
    },
  );

  const histTail = series.slice(Math.max(0, series.length - maxHistVisible));
  const labels = histTail.map((p) => p.label);
  const years = histTail.map((p) => p.year);
  const historical: Array<number | null> = histTail.map((p) => p.balance);
  const projected: Array<number | null> = histTail.map(() => null);
  const upper: Array<number | null> = histTail.map(() => null);
  const lower: Array<number | null> = histTail.map(() => null);

  const lastHist = histTail.length > 0 ? histTail[histTail.length - 1] : null;
  const lastBalance = lastHist ? lastHist.balance : 0;

  if (lastHist) {
    const anchorIdx = histTail.length - 1;
    projected[anchorIdx] = lastBalance;
    upper[anchorIdx] = lastBalance;
    lower[anchorIdx] = lastBalance;
  }

  let curYear = lastHist ? lastHist.year : new Date().getFullYear();
  let curIndex = lastHist ? lastHist.index : isMonthly ? 11 : 3;

  for (const fc of model.forecasts) {
    curIndex += 1;
    if (isMonthly) {
      if (curIndex > 11) {
        curIndex = 0;
        curYear += 1;
      }
      labels.push(MONTHS_SHORT_PT[curIndex]);
    } else {
      if (curIndex > 3) {
        curIndex = 0;
        curYear += 1;
      }
      labels.push(QUARTERS_SHORT_PT[curIndex]);
    }
    years.push(curYear);
    historical.push(null);
    projected.push(fc.base);
    upper.push(fc.upper);
    lower.push(fc.lower);
  }

  const finalFc = model.forecasts[model.forecasts.length - 1];
  const targetLabel = `${labels[labels.length - 1]}/${String(years[years.length - 1]).slice(-2)}`;

  const makeCard = (
    id: ProjectionScenarioCard['id'],
    label: string,
    finalValue: number,
  ): ProjectionScenarioCard => {
    const deltaAmount = round2(finalValue - lastBalance);
    const deltaPct =
      lastBalance !== 0 ? round2((deltaAmount / Math.abs(lastBalance)) * 100) : 0;
    return { id, label, finalValue, deltaAmount, deltaPct, targetLabel };
  };

  const scenarios: ProjectionScenarioCard[] = finalFc
    ? [
        makeCard('base', 'Cenário Base', finalFc.base),
        makeCard('optimistic', 'Cenário Otimista (95%)', finalFc.upper),
        makeCard('conservative', 'Cenário Conservador (95%)', finalFc.lower),
      ]
    : [];

  return {
    labels,
    years,
    historical,
    projected,
    upper,
    lower,
    model,
    scenarios,
  };
}
