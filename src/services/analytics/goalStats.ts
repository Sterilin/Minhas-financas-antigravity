import { MONTHS_SHORT_PT } from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  getBalanceAccounts,
  isCreditCardTx,
  resolveTransactionAccountId,
} from '@/services/accounts/accountRegistry';
import { isLaterEntry } from '@/services/analytics/dashboardStats';
import { round2 } from '@/services/pdf/pdfUtils';
import type {
  FinancialGoal,
  GoalAllocationMode,
  PortfolioBucketId,
  Transaction,
  UserSettings,
} from '@/types/schemas';

export type RunwayMode = 'lifestyle' | 'essential';
export type RunwayStatus = 'critical' | 'attention' | 'healthy' | 'excellent';

export interface RunwayAccountBalance {
  accountId: string;
  name: string;
  balance: number;
}

export interface RunwayStats {
  mode: RunwayMode;
  cashBalance: number;
  portfolioLiquidD0: number;
  realBalance: number;
  bradescoBalance: number;
  santanderBalance: number;
  accountBalances: RunwayAccountBalance[];
  avgExpense6m: number;
  avgFixedCost3m: number;
  avgIncome3m: number;
  monthlyBurn: number;
  monthsCovered: number;
  status: RunwayStatus;
  statusLabel: string;
  barPct: number;
  expenseMonthsUsed: number;
  fixedMonthsUsed: number;
}

export interface WealthAllocationSummary {
  runwayTargetMonths: number;
  runwayFloorAmount: number;
  runwayProtected: number;
  surplusAboveRunway: number;
  totalAllocatedFromCash: number;
  totalAllocatedFromPortfolio: number;
  totalAllocatedToGoals: number;
  unallocatedFreeCash: number;
  overAllocatedAmount: number;
  effectiveCurrentByGoalId: Record<string, number>;
  modeByGoalId: Record<string, GoalAllocationMode>;
  warnings: string[];
}

export interface GoalProjection {
  effectiveCurrent: number;
  remaining: number;
  progressPct: number;
  isCompleted: boolean;
  monthsLeft: number | null; // null = sem aporte/rendimento suficiente para atingir a meta
  estimatedCompletionLabel: string | null;
  estimatedYieldEarned: number;
  requiredMonthlyForDate: number | null;
  monthsUntilTargetDate: number | null;
}

export interface TravelSimInput {
  days: number;
  people: number;
  stay: number;
  foodPerMeal: number;
  transportPerDay: number;
  cleaningAndFees: number;
  tolls: number;
  extras: number;
  safetyMarginPct: number;
  planMode: 'contribution' | 'time';
  monthlyContribution: number;
  targetMonths: number;
}

export interface TravelSimResult {
  foodTotal: number;
  transportTotal: number;
  subtotal: number;
  marginAmount: number;
  total: number;
  monthsNeeded: number | null;
  monthlyNeeded: number | null;
}

export interface FireSimInput {
  monthlyExpenses: number;
  currentInvested: number;
  monthlyContribution: number;
  safeWithdrawalRatePct: number;
  realAnnualReturnPct: number;
}

export interface FireSimResult {
  fireTarget: number;
  progressPct: number;
  passiveIncomeToday: number;
  isAchieved: boolean;
  monthsToFire: number | null;
  yearsToFire: number | null;
  remainingYears: number;
  remainingMonths: number;
  projectedYear: number | null;
}

function periodSerial(year: number, month0: number): number {
  return year * 12 + month0;
}

function formatMonthYearShort(date: Date): string {
  return `${MONTHS_SHORT_PT[date.getMonth()]}/${String(date.getFullYear()).slice(-2)}`;
}

/**
 * Calcula o Runway de Emergência respeitando todas as contas marcadas com
 * `includeInRealBalance`, o desempate `sequence` e ignorando quarentena/ignorados.
 */
export function computeRunwayStats(
  transactions: Transaction[],
  settings: UserSettings,
  mode: RunwayMode,
  portfolioLiquidD0 = 0,
): RunwayStats {
  const accounts = ensureAccountsFromSettings(settings);
  const balanceIds = new Set(getBalanceAccounts(accounts).map((a) => a.id));
  const latestByAcc = new Map<string, { balance: number; date: string; seq?: number }>();

  const fixedSet = new Set(settings.fixedCostCategories.map((c) => c.toLowerCase().trim()));

  interface PeriodBucket {
    serial: number;
    accountExp: number;
    cardExp: number;
    cardCred: number;
    fixedExp: number;
    income: number;
    activeCount: number;
  }

  const buckets = new Map<number, PeriodBucket>();

  for (const tx of transactions) {
    const accId = resolveTransactionAccountId(tx, accounts);
    if (tx.balanceAfter !== undefined && balanceIds.has(accId)) {
      const curr = latestByAcc.get(accId);
      if (!curr || isLaterEntry(tx.date, tx.sequence, curr.date, curr.seq)) {
        latestByAcc.set(accId, { balance: tx.balanceAfter, date: tx.date, seq: tx.sequence });
      }
    }

    if (tx.isIgnored || tx.quarantined) continue;

    const serial = periodSerial(tx.fiscalYear, tx.fiscalMonth);
    let b = buckets.get(serial);
    if (!b) {
      b = {
        serial,
        accountExp: 0,
        cardExp: 0,
        cardCred: 0,
        fixedExp: 0,
        income: 0,
        activeCount: 0,
      };
      buckets.set(serial, b);
    }

    b.activeCount += 1;
    if (isCreditCardTx({ ...tx, accountId: accId }, accounts)) {
      if (tx.type === 'expense') b.cardExp += tx.amount;
      else b.cardCred += tx.amount;
    } else if (tx.type === 'income') {
      b.income += tx.amount;
    } else {
      b.accountExp += tx.amount;
    }

    if (tx.type === 'expense' && fixedSet.has(tx.category.toLowerCase().trim())) {
      b.fixedExp += tx.amount;
    }
  }

  const bradBal = latestByAcc.get('bradesco')?.balance ?? 0;
  const santBal = latestByAcc.get('santander_account')?.balance ?? 0;
  const totalCashBal = Array.from(latestByAcc.values()).reduce((acc, item) => acc + item.balance, 0);

  const ordered = Array.from(buckets.values()).sort((a, b) => b.serial - a.serial);

  // Até 6 meses mais recentes com gastos positivos para Padrão de Vida Real
  const expenseMonths = ordered
    .map((b) => round2(b.accountExp + Math.max(0, b.cardExp - b.cardCred)))
    .filter((v) => v > 0)
    .slice(0, 6);
  const avgExpense6m =
    expenseMonths.length > 0
      ? round2(expenseMonths.reduce((acc, v) => acc + v, 0) / expenseMonths.length)
      : 0;

  // Até 3 meses mais recentes com custo fixo positivo para modo Essencial
  const fixedMonths = ordered
    .map((b) => round2(b.fixedExp))
    .filter((v) => v > 0)
    .slice(0, 3);
  const avgFixedCost3m =
    fixedMonths.length > 0
      ? round2(fixedMonths.reduce((acc, v) => acc + v, 0) / fixedMonths.length)
      : 0;

  // Até 3 meses mais recentes com receita ativa (apoio para pré-preencher FIRE)
  const incomeMonths = ordered
    .map((b) => round2(b.income))
    .filter((v) => v > 0)
    .slice(0, 3);
  const avgIncome3m =
    incomeMonths.length > 0
      ? round2(incomeMonths.reduce((acc, v) => acc + v, 0) / incomeMonths.length)
      : 0;

  const bradescoBalance = round2(bradBal);
  const santanderBalance = round2(santBal);
  const cashBalance = round2(totalCashBal);
  const liquidD0 = round2(Math.max(0, portfolioLiquidD0));
  const realBalance = round2(cashBalance + liquidD0);
  const accountBalances: RunwayAccountBalance[] = getBalanceAccounts(accounts).map((acc) => ({
    accountId: acc.id,
    name: acc.name,
    balance: round2(latestByAcc.get(acc.id)?.balance ?? 0),
  }));
  const monthlyBurn = mode === 'lifestyle' ? avgExpense6m : avgFixedCost3m;
  const monthsCovered = monthlyBurn > 0 ? round2(Math.max(0, realBalance) / monthlyBurn) : 0;

  let status: RunwayStatus = 'critical';
  let statusLabel = 'Crítico (< 3m)';
  if (monthsCovered >= 12) {
    status = 'excellent';
    statusLabel = 'Excelente (12m+)';
  } else if (monthsCovered >= 6) {
    status = 'healthy';
    statusLabel = 'Saudável (6m+)';
  } else if (monthsCovered >= 3) {
    status = 'attention';
    statusLabel = 'Em construção';
  }

  return {
    mode,
    cashBalance,
    portfolioLiquidD0: liquidD0,
    realBalance,
    bradescoBalance,
    santanderBalance,
    accountBalances,
    avgExpense6m,
    avgFixedCost3m,
    avgIncome3m,
    monthlyBurn,
    monthsCovered,
    status,
    statusLabel,
    barPct: Math.min(100, Math.round((monthsCovered / 12) * 100)),
    expenseMonthsUsed: expenseMonths.length,
    fixedMonthsUsed: fixedMonths.length,
  };
}

/**
 * Resolve o modo de alocação de uma meta garantindo retrocompatibilidade com metas antigas.
 */
export function resolveGoalAllocationMode(goal: FinancialGoal): GoalAllocationMode {
  if (
    goal.allocationMode === 'manual' ||
    goal.allocationMode === 'account' ||
    goal.allocationMode === 'runway_surplus' ||
    goal.allocationMode === 'portfolio_bucket'
  ) {
    return goal.allocationMode;
  }
  return goal.trackRealBalance ? 'runway_surplus' : 'manual';
}

/**
 * Distribui o patrimônio real entre Reserva de Emergência protegida e metas sem dupla contagem.
 * - `manual`: usa `goal.currentAmount`.
 * - `account`: usa o saldo da conta vinculada (rateando proporcionalmente se >1 meta usar a mesma conta).
 * - `runway_surplus`: usa o excedente acima do piso do Runway (rateando se >1 meta usar esse modo).
 * - `portfolio_bucket`: usa o balde correspondente da Carteira (sem descontar do caixa bancário).
 */
export function computeWealthAllocationSummary(params: {
  goals: FinancialGoal[];
  runway: RunwayStats;
  runwayTargetMonths?: number;
  portfolioBucketTotals?: Record<PortfolioBucketId, number>;
}): WealthAllocationSummary {
  const { goals, runway, portfolioBucketTotals } = params;
  const rawMonths = params.runwayTargetMonths ?? 6;
  const runwayTargetMonths = Math.min(12, Math.max(3, Math.round(rawMonths)));

  const realBalance = round2(Math.max(0, runway.realBalance));
  const runwayFloorAmount = round2(Math.max(0, runway.monthlyBurn) * runwayTargetMonths);
  const runwayProtected = round2(Math.min(realBalance, runwayFloorAmount));
  const surplusAboveRunway = round2(Math.max(0, realBalance - runwayFloorAmount));

  const activeGoals = goals.filter((g) => !g.deletedAt);
  const modeByGoalId: Record<string, GoalAllocationMode> = {};
  const effectiveCurrentByGoalId: Record<string, number> = {};
  const warnings: string[] = [];

  const surplusGoals: FinancialGoal[] = [];
  const accountGroups = new Map<string, FinancialGoal[]>();
  const bucketGroups = new Map<PortfolioBucketId, FinancialGoal[]>();

  for (const goal of activeGoals) {
    const mode = resolveGoalAllocationMode(goal);
    modeByGoalId[goal.id] = mode;

    if (mode === 'manual') {
      effectiveCurrentByGoalId[goal.id] = round2(Math.max(0, goal.currentAmount));
    } else if (mode === 'runway_surplus') {
      surplusGoals.push(goal);
    } else if (mode === 'portfolio_bucket') {
      const bucket: PortfolioBucketId = goal.linkedBucket ?? 'housing';
      const list = bucketGroups.get(bucket);
      if (list) list.push(goal);
      else bucketGroups.set(bucket, [goal]);
    } else if (mode === 'account') {
      const accId = goal.linkedAccountId ?? '';
      if (!accId) {
        effectiveCurrentByGoalId[goal.id] = round2(Math.max(0, goal.currentAmount));
      } else {
        const list = accountGroups.get(accId);
        if (list) list.push(goal);
        else accountGroups.set(accId, [goal]);
      }
    }
  }

  // Rateia excedente acima do Runway se houver mais de 1 meta usando o mesmo balde
  if (surplusGoals.length > 0) {
    const totalWeight = surplusGoals.reduce((acc, g) => acc + Math.max(1, g.targetAmount), 0);
    if (surplusGoals.length > 1) {
      warnings.push(
        `${surplusGoals.length} metas usam "Excedente do Runway": o saldo livre acima do piso foi dividido proporcionalmente para evitar dupla contagem.`,
      );
    }
    for (const goal of surplusGoals) {
      const share = Math.max(1, goal.targetAmount) / totalWeight;
      effectiveCurrentByGoalId[goal.id] = round2(surplusAboveRunway * share);
    }
  }

  // Rateia saldo de conta específica se houver mais de 1 meta vinculada à mesma conta
  for (const [accId, group] of accountGroups.entries()) {
    const accEntry = runway.accountBalances.find((a) => a.accountId === accId);
    const accBalance = round2(Math.max(0, accEntry?.balance ?? 0));
    const accName = accEntry?.name ?? accId;

    if (group.length > 1) {
      warnings.push(
        `${group.length} metas estão vinculadas à conta "${accName}": o saldo foi dividido proporcionalmente para evitar dupla contagem.`,
      );
    }
    const totalWeight = group.reduce((acc, g) => acc + Math.max(1, g.targetAmount), 0);
    for (const goal of group) {
      const share = Math.max(1, goal.targetAmount) / totalWeight;
      effectiveCurrentByGoalId[goal.id] = round2(accBalance * share);
    }
  }

  // Rateia saldo do balde da Carteira se houver mais de 1 meta vinculada ao mesmo balde
  const bucketLabels: Record<PortfolioBucketId, string> = {
    reserve: 'Reserva de Emergência',
    housing: 'Médio Prazo · Casa Própria',
    long_term: 'Longo Prazo · FIRE',
  };
  let totalAllocatedFromPortfolio = 0;
  for (const [bucket, group] of bucketGroups.entries()) {
    const bucketBal = round2(Math.max(0, portfolioBucketTotals?.[bucket] ?? 0));
    if (group.length > 1) {
      warnings.push(
        `${group.length} metas usam o balde "${bucketLabels[bucket]}" da Carteira: o valor foi dividido proporcionalmente para evitar dupla contagem.`,
      );
    }
    const totalWeight = group.reduce((acc, g) => acc + Math.max(1, g.targetAmount), 0);
    for (const goal of group) {
      const share = Math.max(1, goal.targetAmount) / totalWeight;
      const val = round2(bucketBal * share);
      effectiveCurrentByGoalId[goal.id] = val;
      totalAllocatedFromPortfolio += val;
    }
  }

  const totalAllocatedFromPortfolioR = round2(totalAllocatedFromPortfolio);
  const totalAllocatedFromCash = round2(
    activeGoals.reduce((acc, g) => {
      if (modeByGoalId[g.id] === 'portfolio_bucket') return acc;
      return acc + (effectiveCurrentByGoalId[g.id] ?? 0);
    }, 0),
  );
  const totalAllocatedToGoals = round2(totalAllocatedFromCash + totalAllocatedFromPortfolioR);

  // Metas vinculadas a baldes da Carteira (não-D+0) não geram falso excesso sobre o caixa
  const totalCommitted = round2(runwayProtected + totalAllocatedFromCash);
  const overAllocatedAmount = round2(Math.max(0, totalCommitted - realBalance));
  const unallocatedFreeCash = round2(Math.max(0, realBalance - totalCommitted));

  if (overAllocatedAmount > 0) {
    warnings.push(
      `A soma entre Reserva Protegida e Metas em caixa ultrapassa seu Saldo Real disponível em R$ ${overAllocatedAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}. Revise os valores manuais ou contas vinculadas.`,
    );
  }

  return {
    runwayTargetMonths,
    runwayFloorAmount,
    runwayProtected,
    surplusAboveRunway,
    totalAllocatedFromCash,
    totalAllocatedFromPortfolio: totalAllocatedFromPortfolioR,
    totalAllocatedToGoals,
    unallocatedFreeCash,
    overAllocatedAmount,
    effectiveCurrentByGoalId,
    modeByGoalId,
    warnings,
  };
}

/**
 * Projeta progresso, prazo e rendimento composto mensal para um objetivo financeiro.
 */
export function computeGoalProjection(
  goal: FinancialGoal,
  realBalance: number,
  nowDate: Date = new Date(),
  effectiveCurrentOverride?: number,
): GoalProjection {
  const effectiveCurrent =
    effectiveCurrentOverride !== undefined
      ? round2(Math.max(0, effectiveCurrentOverride))
      : goal.trackRealBalance
        ? round2(Math.max(0, realBalance))
        : round2(Math.max(0, goal.currentAmount));

  const target = Math.max(0, goal.targetAmount);
  const remaining = round2(Math.max(0, target - effectiveCurrent));
  const progressPct = target > 0 ? round2(Math.min(100, (effectiveCurrent / target) * 100)) : 0;
  const isCompleted = target > 0 && effectiveCurrent >= target;

  const monthlyContribution = Math.max(0, goal.monthlyContribution ?? 0);
  const annualYieldPct = Math.max(0, goal.annualYieldPct ?? 0);
  const monthlyRate = annualYieldPct > 0 ? Math.pow(1 + annualYieldPct / 100, 1 / 12) - 1 : 0;

  let monthsLeft: number | null = isCompleted ? 0 : null;
  let estimatedCompletionLabel: string | null = isCompleted ? 'Concluída' : null;
  let estimatedYieldEarned = 0;

  if (!isCompleted && (monthlyContribution > 0 || (effectiveCurrent > 0 && monthlyRate > 0))) {
    let bal = effectiveCurrent;
    let totalYield = 0;
    const maxMonths = 600;

    for (let m = 1; m <= maxMonths; m += 1) {
      const interest = bal * monthlyRate;
      bal += interest + monthlyContribution;
      totalYield += interest;
      if (bal >= target) {
        monthsLeft = m;
        estimatedYieldEarned = round2(totalYield);
        const doneDate = new Date(nowDate.getFullYear(), nowDate.getMonth() + m, 1);
        estimatedCompletionLabel = formatMonthYearShort(doneDate);
        break;
      }
    }
  }

  let requiredMonthlyForDate: number | null = null;
  let monthsUntilTargetDate: number | null = null;

  if (goal.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(goal.targetDate)) {
    const [ty, tm] = goal.targetDate.split('-').map(Number);
    const diffMonths = (ty - nowDate.getFullYear()) * 12 + (tm - 1 - nowDate.getMonth());
    monthsUntilTargetDate = Math.max(0, diffMonths);

    if (!isCompleted && diffMonths > 0) {
      if (monthlyRate > 0) {
        const growth = Math.pow(1 + monthlyRate, diffMonths);
        const fvCurrent = effectiveCurrent * growth;
        const needed = (target - fvCurrent) / ((growth - 1) / monthlyRate);
        requiredMonthlyForDate = round2(Math.max(0, needed));
      } else {
        requiredMonthlyForDate = round2(remaining / diffMonths);
      }
    } else if (isCompleted) {
      requiredMonthlyForDate = 0;
    }
  }

  return {
    effectiveCurrent,
    remaining,
    progressPct,
    isCompleted,
    monthsLeft,
    estimatedCompletionLabel,
    estimatedYieldEarned,
    requiredMonthlyForDate,
    monthsUntilTargetDate,
  };
}

/**
 * Simulador de custos e planejamento para viagens (3 refeições/dia por pessoa + margem).
 */
export function computeTravelSimulation(input: TravelSimInput): TravelSimResult {
  const days = Math.max(0, Math.floor(input.days));
  const people = Math.max(1, Math.floor(input.people));
  const stay = Math.max(0, input.stay);
  const foodPerMeal = Math.max(0, input.foodPerMeal);
  const transportPerDay = Math.max(0, input.transportPerDay);
  const cleaningAndFees = Math.max(0, input.cleaningAndFees);
  const tolls = Math.max(0, input.tolls);
  const extras = Math.max(0, input.extras);
  const safetyMarginPct = Math.max(0, Math.min(100, input.safetyMarginPct));

  const foodTotal = round2(foodPerMeal * 3 * days * people);
  const transportTotal = round2(transportPerDay * days);
  const subtotal = round2(stay + foodTotal + transportTotal + cleaningAndFees + tolls + extras);
  const marginAmount = round2(subtotal * (safetyMarginPct / 100));
  const total = round2(subtotal + marginAmount);

  let monthsNeeded: number | null = null;
  let monthlyNeeded: number | null = null;

  if (input.monthlyContribution > 0 && total > 0) {
    monthsNeeded = Math.ceil(total / input.monthlyContribution);
  }
  if (input.targetMonths > 0 && total > 0) {
    monthlyNeeded = round2(total / Math.max(1, Math.floor(input.targetMonths)));
  }

  return {
    foodTotal,
    transportTotal,
    subtotal,
    marginAmount,
    total,
    monthsNeeded,
    monthlyNeeded,
  };
}

/**
 * Calculadora de Independência Financeira (FIRE) com taxa de retirada segura (regra 4% padrão)
 * e juros compostos reais (% a.a. acima da inflação).
 */
export function computeFireSimulation(
  input: FireSimInput,
  currentYear: number = new Date().getFullYear(),
): FireSimResult {
  const monthlyExpenses = Math.max(0, input.monthlyExpenses);
  const currentInvested = Math.max(0, input.currentInvested);
  const monthlyContribution = Math.max(0, input.monthlyContribution);
  const swr = Math.max(0.5, Math.min(12, input.safeWithdrawalRatePct));
  const realAnnualReturn = Math.max(0, Math.min(30, input.realAnnualReturnPct));

  const fireTarget = round2((monthlyExpenses * 12) / (swr / 100));
  const passiveIncomeToday = round2((currentInvested * (swr / 100)) / 12);
  const progressPct =
    fireTarget > 0 ? round2(Math.min(100, (currentInvested / fireTarget) * 100)) : 0;
  const isAchieved = fireTarget > 0 && currentInvested >= fireTarget;

  if (isAchieved) {
    return {
      fireTarget,
      progressPct: 100,
      passiveIncomeToday,
      isAchieved: true,
      monthsToFire: 0,
      yearsToFire: 0,
      remainingYears: 0,
      remainingMonths: 0,
      projectedYear: currentYear,
    };
  }

  const monthlyRate = realAnnualReturn > 0 ? Math.pow(1 + realAnnualReturn / 100, 1 / 12) - 1 : 0;
  let monthsToFire: number | null = null;

  if (fireTarget > 0 && (monthlyContribution > 0 || (currentInvested > 0 && monthlyRate > 0))) {
    let bal = currentInvested;
    for (let m = 1; m <= 600; m += 1) {
      bal = bal * (1 + monthlyRate) + monthlyContribution;
      if (bal >= fireTarget) {
        monthsToFire = m;
        break;
      }
    }
  }

  return {
    fireTarget,
    progressPct,
    passiveIncomeToday,
    isAchieved: false,
    monthsToFire,
    yearsToFire: monthsToFire !== null ? round2(monthsToFire / 12) : null,
    remainingYears: monthsToFire !== null ? Math.floor(monthsToFire / 12) : 0,
    remainingMonths: monthsToFire !== null ? monthsToFire % 12 : 0,
    projectedYear: monthsToFire !== null ? currentYear + Math.ceil(monthsToFire / 12) : null,
  };
}
