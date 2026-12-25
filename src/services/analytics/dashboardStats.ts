import { MONTHS_SHORT_PT } from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  getBalanceAccounts,
  isCreditCardTx,
  resolveTransactionAccountId,
} from '@/services/accounts/accountRegistry';
import { round2 } from '@/services/pdf/pdfUtils';
import type {
  AccountColorToken,
  FinancialAccount,
  ParetoScope,
  Transaction,
  UserSettings,
} from '@/types/schemas';

export interface YearMonthPeriod {
  year: number;
  month: number; // 0..11
}

export interface ParetoItem {
  category: string;
  current: number;
  avgLimit3m: number;
  sharePct: number;
  isOverLimit: boolean;
}

export interface HeatmapDay {
  day: number;
  total: number;
  topCategory: string;
  intensity: number; // 0..1
  transactions: Transaction[];
}

export interface ConsumptionRootsData {
  labels: string[];
  categories: string[];
  series: Record<string, number[]>;
  totals: number[];
}

export interface AccountBalanceBreakdown {
  accountId: string;
  name: string;
  colorToken?: AccountColorToken;
  balance: number;
  date: string | null;
}

export interface CardInvoiceBreakdown {
  accountId: string;
  name: string;
  total: number;
}

export interface DashboardStats {
  period: YearMonthPeriod;
  scope: ParetoScope;
  realBalance: number;
  bradescoBalance: number;
  santanderBalance: number;
  accountBalances: AccountBalanceBreakdown[];
  cardInvoices: CardInvoiceBreakdown[];
  balanceAsOfDate: string | null;
  cardInvoiceTotal: number;
  currentMonthIncome: number;
  predictedIncome: number;
  avgFixedCost: number;
  disposableRate: number;
  disposableAmount: number;
  consumptionRoots12m: ConsumptionRootsData;
  pareto: {
    items: ParetoItem[];
    coveredTotal: number;
    grandTotal: number;
    coveragePct: number;
  };
  dailyHeatmap: HeatmapDay[];
  recentTransactions: Transaction[];
}

function periodKey(year: number, month0: number): string {
  return `${year}-${String(month0 + 1).padStart(2, '0')}`;
}

function shiftPeriod(year: number, month0: number, deltaMonths: number): YearMonthPeriod {
  const total = year * 12 + month0 + deltaMonths;
  return {
    year: Math.floor(total / 12),
    month: ((total % 12) + 12) % 12,
  };
}

function matchesScope(
  tx: Transaction,
  scope: ParetoScope,
  accounts: FinancialAccount[],
): boolean {
  if (scope === 'all') return true;
  return isCreditCardTx(tx, accounts);
}

export function getAvailablePeriods(transactions: Transaction[]): YearMonthPeriod[] {
  const map = new Map<string, YearMonthPeriod>();
  for (const tx of transactions) {
    const key = periodKey(tx.fiscalYear, tx.fiscalMonth);
    if (!map.has(key)) {
      map.set(key, { year: tx.fiscalYear, month: tx.fiscalMonth });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
}

export function getLatestPeriod(transactions: Transaction[]): YearMonthPeriod {
  const periods = getAvailablePeriods(transactions);
  if (periods.length === 0) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }
  return periods[periods.length - 1];
}

/**
 * Decide se um lançamento é "mais recente" que o atual guardado. No mesmo dia usa a posição
 * (`sequence`) dentro do extrato; sem posição, mantém o critério antigo (o último percorrido vence).
 */
export function isLaterEntry(
  date: string,
  seq: number | undefined,
  currentDate: string | undefined,
  currentSeq: number | undefined,
): boolean {
  if (currentDate === undefined || currentDate === '') return true;
  if (date !== currentDate) return date > currentDate;
  if (seq !== undefined && currentSeq !== undefined) return seq > currentSeq;
  return true;
}

function getLatestBalanceForAccountUpTo(
  transactions: Transaction[],
  accountId: string,
  accounts: FinancialAccount[],
  endDateIso: string,
): { balance: number; date: string | null } {
  let latestDate = '';
  let latestSeq: number | undefined;
  let latestBalance = 0;
  let found = false;

  for (const tx of transactions) {
    if (tx.balanceAfter === undefined) continue;
    if (tx.date > endDateIso) continue;
    if (resolveTransactionAccountId(tx, accounts) !== accountId) continue;
    if (!found || isLaterEntry(tx.date, tx.sequence, latestDate, latestSeq)) {
      latestDate = tx.date;
      latestSeq = tx.sequence;
      latestBalance = tx.balanceAfter;
      found = true;
    }
  }

  return { balance: round2(latestBalance), date: found ? latestDate : null };
}

export function computeDashboardStats(params: {
  transactions: Transaction[];
  settings: UserSettings;
  year: number;
  month: number;
  scope: ParetoScope;
}): DashboardStats {
  const { transactions, settings, year, month, scope } = params;
  const targetKey = periodKey(year, month);
  const accounts = ensureAccountsFromSettings(settings);
  const balanceAccounts = getBalanceAccounts(accounts);

  // Calcula data limite para buscar o saldo bancário conhecido até o período selecionado
  const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
  const endDateIso = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDayOfMonth).padStart(2, '0')}`;

  const accountBalances: AccountBalanceBreakdown[] = balanceAccounts.map((acc) => {
    const latest = getLatestBalanceForAccountUpTo(transactions, acc.id, accounts, endDateIso);
    return {
      accountId: acc.id,
      name: acc.name,
      colorToken: acc.colorToken,
      balance: latest.balance,
      date: latest.date,
    };
  });

  const realBalance = round2(accountBalances.reduce((acc, b) => acc + b.balance, 0));
  const bradescoBalance = accountBalances.find((b) => b.accountId === 'bradesco')?.balance ?? 0;
  const santanderBalance =
    accountBalances.find((b) => b.accountId === 'santander_account')?.balance ?? 0;
  const balanceAsOfDate =
    accountBalances
      .map((b) => b.date)
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop() ?? null;

  const fixedSet = new Set(settings.fixedCostCategories.map((c) => c.toLowerCase().trim()));

  // Agrupamento O(N) por período fiscal
  const periodTxs = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    const key = periodKey(tx.fiscalYear, tx.fiscalMonth);
    const list = periodTxs.get(key);
    if (list) list.push(tx);
    else periodTxs.set(key, [tx]);
  }

  const currentTxs = periodTxs.get(targetKey) ?? [];
  const activeCurrentTxs = currentTxs.filter((tx) => !tx.isIgnored);

  // Fatura do mês (soma líquida de todos os cartões de crédito)
  const cardTotalsMap = new Map<string, { exp: number; cred: number }>();
  for (const tx of activeCurrentTxs) {
    if (!isCreditCardTx(tx, accounts)) continue;
    const accId = resolveTransactionAccountId(tx, accounts);
    const curr = cardTotalsMap.get(accId) ?? { exp: 0, cred: 0 };
    if (tx.type === 'expense') curr.exp += tx.amount;
    else curr.cred += tx.amount;
    cardTotalsMap.set(accId, curr);
  }

  const cardInvoices: CardInvoiceBreakdown[] = Array.from(cardTotalsMap.entries()).map(
    ([accountId, vals]) => {
      const acc = accounts.find((a) => a.id === accountId);
      const label = acc ? (acc.cardLast4 ? `${acc.name} ••${acc.cardLast4}` : acc.name) : 'Cartão';
      return {
        accountId,
        name: label,
        total: round2(Math.max(0, vals.exp - vals.cred)),
      };
    },
  );
  const cardInvoiceTotal = round2(cardInvoices.reduce((acc, c) => acc + c.total, 0));

  // Receita do mês atual
  const currentMonthIncome = round2(
    activeCurrentTxs
      .filter((tx) => tx.type === 'income' && !isCreditCardTx(tx, accounts))
      .reduce((acc, tx) => acc + tx.amount, 0),
  );

  // Média 3 meses anteriores (receita prevista e custo fixo médio)
  let sumIncome = 0;
  let incomeMonths = 0;
  let sumFixed = 0;
  let fixedMonths = 0;

  for (let i = 1; i <= 3; i += 1) {
    const prev = shiftPeriod(year, month, -i);
    const list = (periodTxs.get(periodKey(prev.year, prev.month)) ?? []).filter((t) => !t.isIgnored);
    if (list.length === 0) continue;

    const inc = list
      .filter((t) => t.type === 'income' && !isCreditCardTx(t, accounts))
      .reduce((acc, t) => acc + t.amount, 0);
    if (inc > 0) {
      sumIncome += inc;
      incomeMonths += 1;
    }

    const fix = list
      .filter((t) => t.type === 'expense' && fixedSet.has(t.category.toLowerCase().trim()))
      .reduce((acc, t) => acc + t.amount, 0);
    sumFixed += fix;
    fixedMonths += 1;
  }

  const predictedIncome = incomeMonths > 0 ? round2(sumIncome / incomeMonths) : currentMonthIncome;
  const avgFixedCost = fixedMonths > 0 ? round2(sumFixed / fixedMonths) : 0;

  // Fórmula real corrigida: (Receita Média 3m − Custo Fixo Médio 3m) ÷ Receita Média 3m
  const disposableAmount = round2(predictedIncome - avgFixedCost);
  const disposableRate =
    predictedIncome > 0 ? round2(((predictedIncome - avgFixedCost) / predictedIncome) * 100) : 0;

  // Raízes do Consumo (12 meses terminando no período selecionado)
  const labels: string[] = [];
  const monthBuckets: Array<Map<string, number>> = [];
  const allCatsSet = new Set<string>();
  const totals: number[] = [];

  for (let i = 11; i >= 0; i -= 1) {
    const p = shiftPeriod(year, month, -i);
    labels.push(`${MONTHS_SHORT_PT[p.month]}/${String(p.year).slice(-2)}`);
    const bucket = new Map<string, number>();
    let monthTotal = 0;

    const list = (periodTxs.get(periodKey(p.year, p.month)) ?? []).filter(
      (t) => !t.isIgnored && t.type === 'expense' && matchesScope(t, scope, accounts),
    );
    for (const tx of list) {
      bucket.set(tx.category, round2((bucket.get(tx.category) ?? 0) + tx.amount));
      allCatsSet.add(tx.category);
      monthTotal += tx.amount;
    }
    monthBuckets.push(bucket);
    totals.push(round2(monthTotal));
  }

  const categories = Array.from(allCatsSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const series: Record<string, number[]> = {};
  for (const cat of categories) {
    series[cat] = monthBuckets.map((bucket) => round2(bucket.get(cat) ?? 0));
  }

  // Pareto 80/20 do período selecionado vs média dos 3 meses anteriores
  const currentScopedExpenses = activeCurrentTxs.filter(
    (t) => t.type === 'expense' && matchesScope(t, scope, accounts),
  );
  const currentByCat = new Map<string, number>();
  let grandTotal = 0;

  for (const tx of currentScopedExpenses) {
    currentByCat.set(tx.category, round2((currentByCat.get(tx.category) ?? 0) + tx.amount));
    grandTotal += tx.amount;
  }
  grandTotal = round2(grandTotal);

  const histByCat = new Map<string, number>();
  let histMonthCount = 0;
  for (let i = 1; i <= 3; i += 1) {
    const prev = shiftPeriod(year, month, -i);
    const list = (periodTxs.get(periodKey(prev.year, prev.month)) ?? []).filter(
      (t) => !t.isIgnored && t.type === 'expense' && matchesScope(t, scope, accounts),
    );
    if (list.length > 0) histMonthCount += 1;
    for (const tx of list) {
      histByCat.set(tx.category, (histByCat.get(tx.category) ?? 0) + tx.amount);
    }
  }
  const divisor = Math.max(histMonthCount, 1);

  const sortedCats = Array.from(currentByCat.entries()).sort((a, b) => b[1] - a[1]);
  const paretoItems: ParetoItem[] = [];
  let coveredTotal = 0;

  for (const [category, current] of sortedCats) {
    const avgLimit3m = round2((histByCat.get(category) ?? 0) / divisor);
    const sharePct = grandTotal > 0 ? round2((current / grandTotal) * 100) : 0;
    paretoItems.push({
      category,
      current,
      avgLimit3m,
      sharePct,
      isOverLimit: avgLimit3m > 0 && current > avgLimit3m,
    });
    coveredTotal = round2(coveredTotal + current);
    if (grandTotal > 0 && coveredTotal / grandTotal >= 0.8) break;
  }

  // Clima Diário (Heatmap 1..31)
  const dayBuckets: Transaction[][] = Array.from({ length: 31 }, () => []);
  for (const tx of currentScopedExpenses) {
    const day = Number(tx.date.slice(8, 10));
    if (day >= 1 && day <= 31) {
      dayBuckets[day - 1].push(tx);
    }
  }

  const rawDays = dayBuckets.map((txs, idx) => {
    const byCat = new Map<string, number>();
    let total = 0;
    for (const tx of txs) {
      byCat.set(tx.category, (byCat.get(tx.category) ?? 0) + tx.amount);
      total += tx.amount;
    }
    let topCategory = '';
    let topVal = 0;
    for (const [cat, val] of byCat.entries()) {
      if (val > topVal) {
        topVal = val;
        topCategory = cat;
      }
    }
    return {
      day: idx + 1,
      total: round2(total),
      topCategory,
      transactions: [...txs].sort((a, b) => b.amount - a.amount),
    };
  });

  const maxDayTotal = rawDays.reduce((max, d) => Math.max(max, d.total), 0);
  const dailyHeatmap: HeatmapDay[] = rawDays.map((d) => ({
    ...d,
    intensity: maxDayTotal > 0 && d.total > 0 ? Math.max(0.32, d.total / maxDayTotal) : 0,
  }));

  const recentTransactions = [...activeCurrentTxs]
    .sort((a, b) => (b.date !== a.date ? b.date.localeCompare(a.date) : b.amount - a.amount))
    .slice(0, 8);

  return {
    period: { year, month },
    scope,
    realBalance,
    bradescoBalance,
    santanderBalance,
    accountBalances,
    cardInvoices,
    balanceAsOfDate,
    cardInvoiceTotal,
    currentMonthIncome,
    predictedIncome,
    avgFixedCost,
    disposableRate,
    disposableAmount,
    consumptionRoots12m: { labels, categories, series, totals },
    pareto: {
      items: paretoItems,
      coveredTotal,
      grandTotal,
      coveragePct: grandTotal > 0 ? round2((coveredTotal / grandTotal) * 100) : 0,
    },
    dailyHeatmap,
    recentTransactions,
  };
}
