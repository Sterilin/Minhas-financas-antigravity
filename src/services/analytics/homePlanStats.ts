import { MONTHS_SHORT_PT } from '@/config/appConfig';
import { computeRunwayStats } from '@/services/analytics/goalStats';
import { computeInstallmentsSummary } from '@/services/analytics/installmentStats';
import { round2 } from '@/services/pdf/pdfUtils';
import type {
  ExtraAmortizationMode,
  FinancingSystem,
  HomePurchaseMode,
  HomeScenario,
  PortfolioState,
  Transaction,
  UserSettings,
} from '@/types/schemas';

export type HomePhaseId = 'down_payment' | 'closing_costs' | 'post_reserve' | 'renovation';

export interface RealHomeBaseline {
  avgIncome3m: number;
  avgRent3m: number;
  activeCardInstallmentsMonthly: number;
  avgMonthlyBurn: number;
  suggestedContribution: number;
  ipcaAnnualPct: number;
  cdiAnnualPct: number;
}

export interface HomePhaseItem {
  id: HomePhaseId;
  order: number;
  title: string;
  subtitle: string;
  targetAmount: number;
  fgtsApplied: number;
  portfolioApplied: number;
  coveredAmount: number;
  remainingAmount: number;
  progressPct: number;
  isComplete: boolean;
}

export interface HomePhasesProgress {
  phases: HomePhaseItem[];
  totalTargetToday: number;
  totalCoveredToday: number;
  totalRemainingToday: number;
  overallProgressPct: number;
  fgtsUsedToday: number;
  housingBucketUsed: number;
  housingBucketSurplus: number;
  inccConstructionAdjustment: number;
  monthsToComplete: number | null;
  projectedCompletionLabel: string | null;
  projectedTargetAtCompletion: number;
}

export interface FinancingYearlyPoint {
  year: number;
  label: string;
  balance: number;
  installment: number;
  cumulativeInterest: number;
  cumulativePaid: number;
}

export interface FinancingScheduleResult {
  system: FinancingSystem;
  principal: number;
  firstInstallment: number;
  lastInstallment: number;
  maxInstallment: number;
  avgInstallment: number;
  totalPaid: number;
  totalInterest: number;
  totalFees: number;
  actualMonths: number;
  monthsSaved: number;
  interestSaved: number;
  yearlyPoints: FinancingYearlyPoint[];
}

export type IncomeRuleStatus = 'safe' | 'warning' | 'danger';

export interface FinancingComparison {
  principal: number;
  effectiveIncome: number;
  activeCardInstallmentsMonthly: number;
  sacBase: FinancingScheduleResult;
  priceBase: FinancingScheduleResult;
  sacWithExtra: FinancingScheduleResult;
  priceWithExtra: FinancingScheduleResult;
  selectedBase: FinancingScheduleResult;
  selectedWithExtra: FinancingScheduleResult;
  financingOnlyPct: number;
  combinedPct: number;
  incomeRuleStatus: IncomeRuleStatus;
  incomeRuleMessage: string;
}

export type RentVsBuyHorizon = 5 | 10 | 20 | 30;
export type HomeStrategyId = 'buy_now' | 'rent_invest' | 'wait_bigger_down';

export interface RentVsBuyYearPoint {
  year: number;
  label: string;
  buyNow: number;
  rentInvest: number;
  waitBiggerDown: number;
}

export interface RentVsBuyComparison {
  horizonYears: RentVsBuyHorizon;
  initialCashCapital: number;
  yearlySeries: RentVsBuyYearPoint[];
  finalSummary: {
    buyNow: number;
    rentInvest: number;
    waitBiggerDown: number;
    bestStrategy: HomeStrategyId;
  };
  breakevenYearBuyVsRent: number | null;
  waitInterestSaved: number;
  waitDownPaymentPct: number;
}

function annualToMonthlyRate(annualPct: number): number {
  const safe = Math.max(-0.5, annualPct / 100);
  return Math.pow(1 + safe, 1 / 12) - 1;
}

function formatMonthYearOffset(monthsAhead: number, nowDate: Date = new Date()): string {
  const target = new Date(nowDate.getFullYear(), nowDate.getMonth() + monthsAhead, 1);
  return `${MONTHS_SHORT_PT[target.getMonth()]}/${String(target.getFullYear()).slice(-2)}`;
}

/**
 * Extrai indicadores reais dos extratos e da carteira para pré-preencher o planejamento
 * sem exigir digitação repetida e sem expor nenhum dado pessoal no código.
 */
export function extractRealHomeBaseline(
  transactions: Transaction[],
  settings: UserSettings,
  portfolio: PortfolioState,
): RealHomeBaseline {
  const runway = computeRunwayStats(transactions, settings, 'lifestyle', 0);
  const inst = computeInstallmentsSummary(transactions, settings.accounts);

  // Média dos últimos até 3 meses fiscais com pagamento de aluguel
  const rentByMonth = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.isIgnored || tx.quarantined || tx.type !== 'expense') continue;
    const isRent =
      tx.category.trim().toLowerCase() === 'aluguel' || /aluguel/i.test(tx.description);
    if (!isRent) continue;
    const key = `${tx.fiscalYear}-${String(tx.fiscalMonth + 1).padStart(2, '0')}`;
    rentByMonth.set(key, (rentByMonth.get(key) ?? 0) + tx.amount);
  }
  const rentValues = Array.from(rentByMonth.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 3)
    .map(([, val]) => val);
  const avgRent3m =
    rentValues.length > 0
      ? round2(rentValues.reduce((acc, v) => acc + v, 0) / rentValues.length)
      : 2000;

  const avgIncome3m = runway.avgIncome3m > 0 ? round2(runway.avgIncome3m) : 8000;
  const avgMonthlyBurn = runway.avgExpense6m > 0 ? round2(runway.avgExpense6m) : 4500;
  const suggestedContribution = round2(Math.max(500, avgIncome3m - avgMonthlyBurn));

  return {
    avgIncome3m,
    avgRent3m,
    activeCardInstallmentsMonthly: round2(inst.nextMonthCommitted),
    avgMonthlyBurn,
    suggestedContribution,
    ipcaAnnualPct:
      Number.isFinite(portfolio.benchmarks.ipcaAnnualPct) && portfolio.benchmarks.ipcaAnnualPct >= 0
        ? round2(portfolio.benchmarks.ipcaAnnualPct)
        : 4.5,
    cdiAnnualPct:
      Number.isFinite(portfolio.benchmarks.cdiAnnualPct) && portfolio.benchmarks.cdiAnnualPct > 0
        ? round2(portfolio.benchmarks.cdiAnnualPct)
        : 10.9,
  };
}

export function createDefaultHomeScenario(
  baseline: RealHomeBaseline,
  mode: HomePurchaseMode = 'ready',
  existingCount = 0,
): HomeScenario {
  const now = new Date().toISOString();
  const id = `home_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const isOffPlan = mode === 'off_plan';
  const netYieldEstimate = round2(Math.max(6, baseline.cdiAnnualPct * 0.85));

  return {
    id,
    name:
      existingCount === 0
        ? isOffPlan
          ? 'Imóvel na Planta'
          : 'Imóvel Pronto'
        : isOffPlan
          ? `Imóvel na Planta ${existingCount + 1}`
          : `Cenário ${existingCount + 1}`,
    mode,
    propertyPrice: isOffPlan ? 520000 : 480000,
    downPaymentPct: 20,
    closingCostsPct: 4.5,
    renovationBudget: isOffPlan ? 45000 : 30000,
    postPurchaseReserveMonths: 3,
    useFgtsInDownPayment: true,
    fgtsBalance: 0,
    fgtsMonthlyDeposit: round2(baseline.avgIncome3m * 0.08),
    useFgtsEvery24Months: true,
    priceIndexAnnualPct: isOffPlan ? 6.5 : baseline.ipcaAnnualPct,
    constructionMonths: isOffPlan ? 24 : 0,
    monthlyContribution: baseline.suggestedContribution,
    investmentYieldAnnualPct: netYieldEstimate,
    financingTermMonths: 360,
    interestRateAnnualPct: 10.5,
    trAnnualPct: 1.5,
    monthlyInsuranceAndFees: 160,
    extraMonthlyAmortization: 0,
    extraAmortizationMode: 'reduce_term',
    preferredSystem: 'sac',
    currentRentMonthly: baseline.avgRent3m,
    rentIndexAnnualPct: baseline.ipcaAnnualPct,
    propertyAppreciationAnnualPct: round2(Math.max(3, baseline.ipcaAnnualPct + 1)),
    ownerExtraCostsMonthly: 450,
    waitYears: 2,
    notes: '',
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Calcula o progresso da Meta Composta em 4 fases em cascata (zero dupla contagem contra o Runway).
 * FGTS abate primeiro a Entrada; depois o balde 'housing' da Carteira preenche:
 * 1) Entrada restante → 2) ITBI/Escritura/Registro → 3) Reserva Pós-Compra → 4) Reforma/Mobília.
 */
export function computeHomePhasesProgress(
  scenario: HomeScenario,
  housingBucketBalance: number,
  monthlyBurn: number,
  nowDate: Date = new Date(),
): HomePhasesProgress {
  const safePrice = Math.max(1, scenario.propertyPrice);
  const safeBucket = Math.max(0, housingBucketBalance);
  const safeFgts = Math.max(0, scenario.fgtsBalance);
  const baseReserveMonthly = Math.max(monthlyBurn, 2500);

  const downTarget = round2((safePrice * Math.max(0, Math.min(100, scenario.downPaymentPct))) / 100);
  const closingTarget = round2(
    (safePrice * Math.max(0, Math.min(30, scenario.closingCostsPct))) / 100,
  );
  const reserveTarget = round2(Math.max(0, scenario.postPurchaseReserveMonths) * baseReserveMonthly);
  const renovationTarget = round2(Math.max(0, scenario.renovationBudget));

  // Para imóvel na planta, estima correção INCC durante a obra sobre o saldo pós-entrada
  const financedBase = Math.max(0, safePrice - downTarget);
  const inccMonthly = annualToMonthlyRate(scenario.priceIndexAnnualPct);
  const inccConstructionAdjustment =
    scenario.mode === 'off_plan' && scenario.constructionMonths > 0
      ? round2(
          financedBase * (Math.pow(1 + Math.max(0, inccMonthly), scenario.constructionMonths) - 1),
        )
      : 0;

  // Passo 1: FGTS abate primeiro a Entrada (quando ativado)
  const fgtsUsedToday = scenario.useFgtsInDownPayment
    ? round2(Math.min(safeFgts, downTarget))
    : 0;

  // Passo 2: Balde 'housing' distribui em cascata nas 4 fases
  let remainingBucket = safeBucket;

  const alloc = (target: number, fgtsOnPhase: number) => {
    const need = Math.max(0, round2(target - fgtsOnPhase));
    const fromBucket = round2(Math.min(remainingBucket, need));
    remainingBucket = round2(Math.max(0, remainingBucket - fromBucket));
    const covered = round2(Math.min(target, fgtsOnPhase + fromBucket));
    const remaining = round2(Math.max(0, target - covered));
    const progressPct = target > 0 ? round2(Math.min(100, (covered / target) * 100)) : 100;
    return { fromBucket, covered, remaining, progressPct, isComplete: remaining <= 0.01 };
  };

  const p1 = alloc(downTarget, fgtsUsedToday);
  const p2 = alloc(closingTarget, 0);
  const p3 = alloc(reserveTarget, 0);
  const p4 = alloc(renovationTarget, 0);

  const phases: HomePhaseItem[] = [
    {
      id: 'down_payment',
      order: 1,
      title: '1. Entrada do Imóvel',
      subtitle: `${scenario.downPaymentPct.toFixed(1)}% do valor${scenario.useFgtsInDownPayment ? ' (FGTS abate primeiro)' : ''}`,
      targetAmount: downTarget,
      fgtsApplied: fgtsUsedToday,
      portfolioApplied: p1.fromBucket,
      coveredAmount: p1.covered,
      remainingAmount: p1.remaining,
      progressPct: p1.progressPct,
      isComplete: p1.isComplete,
    },
    {
      id: 'closing_costs',
      order: 2,
      title: '2. ITBI, Escritura & Registro',
      subtitle: `${scenario.closingCostsPct.toFixed(1)}% para documentação e cartório`,
      targetAmount: closingTarget,
      fgtsApplied: 0,
      portfolioApplied: p2.fromBucket,
      coveredAmount: p2.covered,
      remainingAmount: p2.remaining,
      progressPct: p2.progressPct,
      isComplete: p2.isComplete,
    },
    {
      id: 'post_reserve',
      order: 3,
      title: '3. Reserva Pós-Compra',
      subtitle: `${scenario.postPurchaseReserveMonths} meses extras (sem tocar no Runway)`,
      targetAmount: reserveTarget,
      fgtsApplied: 0,
      portfolioApplied: p3.fromBucket,
      coveredAmount: p3.covered,
      remainingAmount: p3.remaining,
      progressPct: p3.progressPct,
      isComplete: p3.isComplete,
    },
    {
      id: 'renovation',
      order: 4,
      title: '4. Reforma & Mobília',
      subtitle: 'Mudança, planejados e imprevistos iniciais',
      targetAmount: renovationTarget,
      fgtsApplied: 0,
      portfolioApplied: p4.fromBucket,
      coveredAmount: p4.covered,
      remainingAmount: p4.remaining,
      progressPct: p4.progressPct,
      isComplete: p4.isComplete,
    },
  ];

  const totalTargetToday = round2(downTarget + closingTarget + reserveTarget + renovationTarget);
  const totalCoveredToday = round2(p1.covered + p2.covered + p3.covered + p4.covered);
  const totalRemainingToday = round2(Math.max(0, totalTargetToday - totalCoveredToday));
  const overallProgressPct =
    totalTargetToday > 0 ? round2(Math.min(100, (totalCoveredToday / totalTargetToday) * 100)) : 100;

  // Projeção mês a mês com correção do alvo (IPCA ou INCC) + rendimento da carteira + FGTS
  let monthsToComplete: number | null = 0;
  let projectedTargetAtCompletion = totalTargetToday;

  if (totalRemainingToday > 0.01) {
    monthsToComplete = null;
    const yieldMonthly = annualToMonthlyRate(scenario.investmentYieldAnnualPct);
    const indexMonthly = annualToMonthlyRate(scenario.priceIndexAnnualPct);
    const fgtsMonthlyRate = annualToMonthlyRate(3.0 + Math.max(0, scenario.trAnnualPct));

    let simPortfolio = safeBucket;
    let simFgts = scenario.useFgtsInDownPayment ? safeFgts : 0;
    let simDownTarget = downTarget;
    let simTotalTarget = totalTargetToday;

    for (let m = 1; m <= 360; m += 1) {
      simPortfolio = simPortfolio * (1 + Math.max(0, yieldMonthly)) + Math.max(0, scenario.monthlyContribution);
      if (scenario.useFgtsInDownPayment) {
        simFgts = simFgts * (1 + fgtsMonthlyRate) + Math.max(0, scenario.fgtsMonthlyDeposit);
      }
      simDownTarget *= 1 + Math.max(-0.02, indexMonthly);
      simTotalTarget *= 1 + Math.max(-0.02, indexMonthly);

      const fgtsUsable = scenario.useFgtsInDownPayment ? Math.min(simFgts, simDownTarget) : 0;
      if (simPortfolio + fgtsUsable >= simTotalTarget) {
        monthsToComplete = m;
        projectedTargetAtCompletion = round2(simTotalTarget);
        break;
      }
    }
    if (monthsToComplete === null) {
      projectedTargetAtCompletion = round2(simTotalTarget);
    }
  }

  return {
    phases,
    totalTargetToday,
    totalCoveredToday,
    totalRemainingToday,
    overallProgressPct,
    fgtsUsedToday,
    housingBucketUsed: round2(safeBucket - remainingBucket),
    housingBucketSurplus: round2(remainingBucket),
    inccConstructionAdjustment,
    monthsToComplete,
    projectedCompletionLabel:
      monthsToComplete === null
        ? null
        : monthsToComplete === 0
          ? 'Meta atingida'
          : formatMonthYearOffset(monthsToComplete, nowDate),
    projectedTargetAtCompletion,
  };
}

export interface FinancingSimInput {
  principal: number;
  termMonths: number;
  interestRateAnnualPct: number;
  trAnnualPct: number;
  monthlyInsuranceAndFees: number;
  system: FinancingSystem;
  extraMonthlyAmortization: number;
  extraAmortizationMode: ExtraAmortizationMode;
  fgtsInitialRemaining: number;
  fgtsMonthlyDeposit: number;
  useFgtsEvery24Months: boolean;
}

/**
 * Simulador mês a mês de financiamento imobiliário (SAC e PRICE) com TR, seguros/taxas,
 * amortização extraordinária mensal e uso bienal do FGTS (Reduzir Prazo vs Reduzir Parcela).
 */
export function simulateFinancingSchedule(input: FinancingSimInput): FinancingScheduleResult {
  const principal = round2(Math.max(0, input.principal));
  const termMonths = Math.max(12, Math.min(420, Math.round(input.termMonths)));
  const r = annualToMonthlyRate(Math.max(0, input.interestRateAnnualPct));
  const trMonthly = annualToMonthlyRate(Math.max(0, input.trAnnualPct));
  const fgtsMonthlyRate = annualToMonthlyRate(3.0 + Math.max(0, input.trAnnualPct));
  const fees = Math.max(0, input.monthlyInsuranceAndFees);

  if (principal <= 0) {
    return {
      system: input.system,
      principal: 0,
      firstInstallment: 0,
      lastInstallment: 0,
      maxInstallment: 0,
      avgInstallment: 0,
      totalPaid: 0,
      totalInterest: 0,
      totalFees: 0,
      actualMonths: 0,
      monthsSaved: 0,
      interestSaved: 0,
      yearlyPoints: [],
    };
  }

  let balance = principal;
  let fgtsPool = Math.max(0, input.fgtsInitialRemaining);
  let remainingTerm = termMonths;

  let totalPaid = 0;
  let totalInterest = 0;
  let totalFees = 0;
  let firstInstallment = 0;
  let lastInstallment = 0;
  let maxInstallment = 0;
  let actualMonths = 0;
  const yearlyPoints: FinancingYearlyPoint[] = [];

  const pricePmt = (bal: number, n: number) => {
    if (n <= 0) return bal;
    if (r <= 1e-9) return bal / n;
    return (bal * r) / (1 - Math.pow(1 + r, -n));
  };

  let currentPricePmt = input.system === 'price' ? pricePmt(balance, remainingTerm) : 0;

  for (let m = 1; m <= termMonths; m += 1) {
    if (balance <= 0.01) break;
    actualMonths = m;

    // Correção TR mensal sobre o saldo devedor
    if (trMonthly > 0) {
      balance *= 1 + trMonthly;
    }

    // Saldo de FGTS acumula mensalmente (3% a.a. + TR)
    fgtsPool = fgtsPool * (1 + fgtsMonthlyRate) + Math.max(0, input.fgtsMonthlyDeposit);

    const interest = balance * r;
    let baseAmort = 0;
    if (input.system === 'sac') {
      baseAmort =
        input.extraAmortizationMode === 'reduce_installment'
          ? balance / Math.max(1, termMonths - m + 1)
          : balance / Math.max(1, remainingTerm);
    } else {
      if (trMonthly > 0) {
        currentPricePmt = pricePmt(balance, Math.max(1, termMonths - m + 1));
      }
      baseAmort = Math.max(0, currentPricePmt - interest);
    }

    baseAmort = Math.min(balance, baseAmort);
    const installment = baseAmort + interest + fees;
    if (m === 1) firstInstallment = installment;
    lastInstallment = installment;
    if (installment > maxInstallment) maxInstallment = installment;

    balance -= baseAmort;
    totalInterest += interest;
    totalFees += fees;
    totalPaid += installment;

    // Amortizações extraordinárias (mensal + FGTS a cada 24 meses)
    let extra = Math.max(0, input.extraMonthlyAmortization);
    if (input.useFgtsEvery24Months && m % 24 === 0 && fgtsPool > 0 && balance > 0.01) {
      const fgtsApply = Math.min(fgtsPool, balance);
      fgtsPool -= fgtsApply;
      extra += fgtsApply;
    }

    if (extra > 0 && balance > 0.01) {
      const applied = Math.min(balance, extra);
      balance -= applied;
      totalPaid += applied;
      if (input.extraAmortizationMode === 'reduce_installment') {
        if (input.system === 'price') {
          currentPricePmt = pricePmt(balance, Math.max(1, termMonths - m));
        }
      } else {
        // Reduzir prazo: mantém ritmo original aproximado encurtando remainingTerm
        if (input.system === 'sac') {
          const origAmort = principal / termMonths;
          remainingTerm = Math.max(1, Math.ceil(balance / Math.max(1, origAmort)));
        }
      }
    } else if (input.system === 'sac') {
      remainingTerm = Math.max(1, remainingTerm - 1);
    }

    if (m % 12 === 0 || balance <= 0.01) {
      const yr = Math.ceil(m / 12);
      const existingIdx = yearlyPoints.findIndex((pt) => pt.year === yr);
      const point: FinancingYearlyPoint = {
        year: yr,
        label: `Ano ${yr}`,
        balance: round2(Math.max(0, balance)),
        installment: round2(installment),
        cumulativeInterest: round2(totalInterest),
        cumulativePaid: round2(totalPaid),
      };
      if (existingIdx >= 0) yearlyPoints[existingIdx] = point;
      else yearlyPoints.push(point);
    }
  }

  return {
    system: input.system,
    principal,
    firstInstallment: round2(firstInstallment),
    lastInstallment: round2(lastInstallment),
    maxInstallment: round2(maxInstallment),
    avgInstallment: actualMonths > 0 ? round2(totalPaid / actualMonths) : 0,
    totalPaid: round2(totalPaid),
    totalInterest: round2(totalInterest),
    totalFees: round2(totalFees),
    actualMonths,
    monthsSaved: 0,
    interestSaved: 0,
    yearlyPoints,
  };
}

export function computeFinancingComparison(
  scenario: HomeScenario,
  phases: HomePhasesProgress,
  baseline: RealHomeBaseline,
): FinancingComparison {
  const downTarget = phases.phases[0]?.targetAmount ?? 0;
  const principal = round2(
    Math.max(0, scenario.propertyPrice - downTarget) + phases.inccConstructionAdjustment,
  );
  const fgtsLeftover = Math.max(0, scenario.fgtsBalance - phases.fgtsUsedToday);

  const commonBase = {
    principal,
    termMonths: scenario.financingTermMonths,
    interestRateAnnualPct: scenario.interestRateAnnualPct,
    trAnnualPct: scenario.trAnnualPct,
    monthlyInsuranceAndFees: scenario.monthlyInsuranceAndFees,
    fgtsInitialRemaining: 0,
    fgtsMonthlyDeposit: 0,
    extraMonthlyAmortization: 0,
    extraAmortizationMode: scenario.extraAmortizationMode,
    useFgtsEvery24Months: false,
  };

  const sacBase = simulateFinancingSchedule({ ...commonBase, system: 'sac' });
  const priceBase = simulateFinancingSchedule({ ...commonBase, system: 'price' });

  const sacExtraRaw = simulateFinancingSchedule({
    ...commonBase,
    system: 'sac',
    extraMonthlyAmortization: scenario.extraMonthlyAmortization,
    fgtsInitialRemaining: fgtsLeftover,
    fgtsMonthlyDeposit: scenario.fgtsMonthlyDeposit,
    useFgtsEvery24Months: scenario.useFgtsEvery24Months,
  });
  const priceExtraRaw = simulateFinancingSchedule({
    ...commonBase,
    system: 'price',
    extraMonthlyAmortization: scenario.extraMonthlyAmortization,
    fgtsInitialRemaining: fgtsLeftover,
    fgtsMonthlyDeposit: scenario.fgtsMonthlyDeposit,
    useFgtsEvery24Months: scenario.useFgtsEvery24Months,
  });

  const sacWithExtra: FinancingScheduleResult = {
    ...sacExtraRaw,
    monthsSaved: Math.max(0, sacBase.actualMonths - sacExtraRaw.actualMonths),
    interestSaved: round2(Math.max(0, sacBase.totalInterest - sacExtraRaw.totalInterest)),
  };
  const priceWithExtra: FinancingScheduleResult = {
    ...priceExtraRaw,
    monthsSaved: Math.max(0, priceBase.actualMonths - priceExtraRaw.actualMonths),
    interestSaved: round2(Math.max(0, priceBase.totalInterest - priceExtraRaw.totalInterest)),
  };

  const selectedBase = scenario.preferredSystem === 'price' ? priceBase : sacBase;
  const selectedWithExtra = scenario.preferredSystem === 'price' ? priceWithExtra : sacWithExtra;

  const effectiveIncome = Math.max(
    1,
    scenario.monthlyIncomeOverride && scenario.monthlyIncomeOverride > 0
      ? scenario.monthlyIncomeOverride
      : baseline.avgIncome3m,
  );

  const financingOnlyPct = round2((selectedBase.firstInstallment / effectiveIncome) * 100);
  const combinedPct = round2(
    ((selectedBase.firstInstallment + baseline.activeCardInstallmentsMonthly) / effectiveIncome) *
      100,
  );

  let incomeRuleStatus: IncomeRuleStatus = 'safe';
  let incomeRuleMessage =
    'Dentro da margem saudável: 1ª parcela + parcelas ativas do cartão abaixo de 30% da renda.';
  if (financingOnlyPct > 30) {
    incomeRuleStatus = 'danger';
    incomeRuleMessage =
      'Acima do teto bancário (30%): apenas a 1ª parcela já supera 30% da renda informada. Aumente a entrada ou prazo.';
  } else if (combinedPct > 30) {
    incomeRuleStatus = 'warning';
    incomeRuleMessage =
      'Atenção: a 1ª parcela cabe em 30%, mas somada às parcelas ativas do cartão ultrapassa 30% da renda.';
  }

  return {
    principal,
    effectiveIncome: round2(effectiveIncome),
    activeCardInstallmentsMonthly: baseline.activeCardInstallmentsMonthly,
    sacBase,
    priceBase,
    sacWithExtra,
    priceWithExtra,
    selectedBase,
    selectedWithExtra,
    financingOnlyPct,
    combinedPct,
    incomeRuleStatus,
    incomeRuleMessage,
  };
}

/**
 * Compara 3 estratégias patrimoniais mês a mês com o mesmo capital inicial e orçamento mensal:
 * 1) Comprar Financiado agora
 * 2) Alugar + Investir a diferença
 * 3) Esperar `waitYears` juntando entrada maior antes de financiar
 */
export function computeRentVsBuyComparison(
  scenario: HomeScenario,
  phases: HomePhasesProgress,
  financing: FinancingComparison,
  horizonYears: RentVsBuyHorizon,
): RentVsBuyComparison {
  const totalMonths = horizonYears * 12;
  const rYield = annualToMonthlyRate(Math.max(0, scenario.investmentYieldAnnualPct));
  const rProp = annualToMonthlyRate(scenario.propertyAppreciationAnnualPct);
  const rRent = annualToMonthlyRate(scenario.rentIndexAnnualPct);
  const rTr = annualToMonthlyRate(Math.max(0, scenario.trAnnualPct));
  const rFgts = annualToMonthlyRate(3.0 + Math.max(0, scenario.trAnnualPct));
  const rFin = annualToMonthlyRate(Math.max(0, scenario.interestRateAnnualPct));
  const fees = Math.max(0, scenario.monthlyInsuranceAndFees);

  const downToday = phases.phases[0]?.targetAmount ?? 0;
  const closingToday = phases.phases[1]?.targetAmount ?? 0;
  const initialCashRequired = Math.max(0, downToday - phases.fgtsUsedToday) + closingToday;
  const initialCashCapital = round2(Math.max(initialCashRequired, scenario.propertyPrice * 0.1));
  const fgtsStart = Math.max(0, scenario.fgtsBalance);

  // Orçamento mensal comum de moradia + formação de patrimônio
  const firstBuyerOutflow = financing.selectedBase.firstInstallment + scenario.ownerExtraCostsMonthly;
  const baseMonthlyBudget = Math.max(firstBuyerOutflow, scenario.currentRentMonthly);

  // Estratégia 1: Comprar Agora
  let buyPropValue = scenario.propertyPrice;
  let buyDebt = financing.principal;
  let buySideInvest = Math.max(0, initialCashCapital - initialCashRequired);
  let buyFgts = Math.max(0, fgtsStart - phases.fgtsUsedToday);
  let buyRemTerm = scenario.financingTermMonths;
  let buyPricePmt =
    scenario.preferredSystem === 'price' && buyRemTerm > 0 && rFin > 1e-9
      ? (buyDebt * rFin) / (1 - Math.pow(1 + rFin, -buyRemTerm))
      : buyRemTerm > 0
        ? buyDebt / buyRemTerm
        : 0;

  // Estratégia 2: Alugar + Investir
  let rentInvest = initialCashCapital;
  let rentFgts = fgtsStart;
  let currentRent = Math.max(0, scenario.currentRentMonthly);

  // Estratégia 3: Esperar `waitYears` juntando entrada maior
  const waitMonths = Math.min(totalMonths, Math.max(12, Math.round(scenario.waitYears) * 12));
  let waitBought = false;
  let waitCash = initialCashCapital;
  let waitFgts = fgtsStart;
  let waitPropValue = scenario.propertyPrice;
  let waitDebt = 0;
  let waitRemTerm = scenario.financingTermMonths;
  let waitPricePmt = 0;
  let waitDownPaymentPct = scenario.downPaymentPct;
  let waitTotalInterest = 0;

  const yearlySeries: RentVsBuyYearPoint[] = [];
  let breakevenYearBuyVsRent: number | null = null;

  for (let m = 1; m <= totalMonths; m += 1) {
    // 1) Compra Agora
    buyPropValue *= 1 + rProp;
    buyFgts = buyFgts * (1 + rFgts) + Math.max(0, scenario.fgtsMonthlyDeposit);
    let buyerMonthlyOut = scenario.ownerExtraCostsMonthly;
    if (buyDebt > 0.01) {
      buyDebt *= 1 + rTr;
      const interest = buyDebt * rFin;
      let amort = 0;
      if (scenario.preferredSystem === 'sac') {
        amort = buyDebt / Math.max(1, buyRemTerm);
        buyRemTerm = Math.max(1, buyRemTerm - 1);
      } else {
        if (rTr > 0) {
          buyPricePmt =
            rFin > 1e-9
              ? (buyDebt * rFin) / (1 - Math.pow(1 + rFin, -Math.max(1, buyRemTerm)))
              : buyDebt / Math.max(1, buyRemTerm);
        }
        amort = Math.max(0, buyPricePmt - interest);
        buyRemTerm = Math.max(1, buyRemTerm - 1);
      }
      amort = Math.min(buyDebt, amort);
      buyDebt = Math.max(0, buyDebt - amort);
      buyerMonthlyOut += amort + interest + fees;
    }
    buySideInvest = buySideInvest * (1 + rYield) + (baseMonthlyBudget - buyerMonthlyOut);

    // 2) Alugar + Investir
    rentFgts = rentFgts * (1 + rFgts) + Math.max(0, scenario.fgtsMonthlyDeposit);
    rentInvest = rentInvest * (1 + rYield) + (baseMonthlyBudget - currentRent);

    // 3) Esperar + Entrada Maior
    waitPropValue *= 1 + rProp;
    if (!waitBought) {
      waitFgts = waitFgts * (1 + rFgts) + Math.max(0, scenario.fgtsMonthlyDeposit);
      waitCash = waitCash * (1 + rYield) + (baseMonthlyBudget - currentRent);
      if (m === waitMonths) {
        waitBought = true;
        const waitClosing = waitPropValue * (scenario.closingCostsPct / 100);
        const cashForDown = Math.max(0, waitCash - waitClosing);
        const maxDown = waitPropValue * 0.9;
        const fgtsAppliedWait = scenario.useFgtsInDownPayment
          ? Math.min(waitFgts, maxDown)
          : 0;
        const totalDown = Math.min(maxDown, cashForDown + fgtsAppliedWait);
        const cashUsedInDown = Math.max(0, totalDown - fgtsAppliedWait);
        waitCash = Math.max(0, waitCash - waitClosing - cashUsedInDown);
        waitFgts = Math.max(0, waitFgts - fgtsAppliedWait);
        waitDebt = Math.max(0, waitPropValue - totalDown);
        waitDownPaymentPct = round2(waitPropValue > 0 ? (totalDown / waitPropValue) * 100 : 0);
        waitRemTerm = scenario.financingTermMonths;
        waitPricePmt =
          scenario.preferredSystem === 'price' && waitRemTerm > 0 && rFin > 1e-9
            ? (waitDebt * rFin) / (1 - Math.pow(1 + rFin, -waitRemTerm))
            : waitRemTerm > 0
              ? waitDebt / waitRemTerm
              : 0;
      }
    } else {
      waitFgts = waitFgts * (1 + rFgts) + Math.max(0, scenario.fgtsMonthlyDeposit);
      let waitOut = scenario.ownerExtraCostsMonthly;
      if (waitDebt > 0.01) {
        waitDebt *= 1 + rTr;
        const interest = waitDebt * rFin;
        waitTotalInterest += interest;
        let amort = 0;
        if (scenario.preferredSystem === 'sac') {
          amort = waitDebt / Math.max(1, waitRemTerm);
          waitRemTerm = Math.max(1, waitRemTerm - 1);
        } else {
          if (rTr > 0) {
            waitPricePmt =
              rFin > 1e-9
                ? (waitDebt * rFin) / (1 - Math.pow(1 + rFin, -Math.max(1, waitRemTerm)))
                : waitDebt / Math.max(1, waitRemTerm);
          }
          amort = Math.max(0, waitPricePmt - interest);
          waitRemTerm = Math.max(1, waitRemTerm - 1);
        }
        amort = Math.min(waitDebt, amort);
        waitDebt = Math.max(0, waitDebt - amort);
        waitOut += amort + interest + fees;
      }
      waitCash = waitCash * (1 + rYield) + (baseMonthlyBudget - waitOut);
    }

    // Reajuste anual do aluguel
    if (m % 12 === 0) {
      currentRent *= Math.pow(1 + rRent, 12);
      const yr = m / 12;
      const buyNw = round2(buyPropValue - buyDebt + buySideInvest + buyFgts);
      const rentNw = round2(rentInvest + rentFgts);
      const waitNw = round2(
        waitBought ? waitPropValue - waitDebt + waitCash + waitFgts : waitCash + waitFgts,
      );
      if (breakevenYearBuyVsRent === null && buyNw >= rentNw) {
        breakevenYearBuyVsRent = yr;
      }
      yearlySeries.push({
        year: yr,
        label: `Ano ${yr}`,
        buyNow: buyNw,
        rentInvest: rentNw,
        waitBiggerDown: waitNw,
      });
    }
  }

  const last = yearlySeries[yearlySeries.length - 1] ?? {
    buyNow: 0,
    rentInvest: 0,
    waitBiggerDown: 0,
  };
  let bestStrategy: HomeStrategyId = 'buy_now';
  if (last.rentInvest >= last.buyNow && last.rentInvest >= last.waitBiggerDown) {
    bestStrategy = 'rent_invest';
  } else if (last.waitBiggerDown >= last.buyNow && last.waitBiggerDown >= last.rentInvest) {
    bestStrategy = 'wait_bigger_down';
  }

  // Compara juros pagos até o horizonte (Compra Agora vs Esperar)
  const buyInterestHorizon = financing.selectedBase.yearlyPoints.find(
    (p) => p.year === Math.min(horizonYears, Math.ceil(financing.selectedBase.actualMonths / 12)),
  )?.cumulativeInterest ?? financing.selectedBase.totalInterest;

  return {
    horizonYears,
    initialCashCapital,
    yearlySeries,
    finalSummary: {
      buyNow: last.buyNow,
      rentInvest: last.rentInvest,
      waitBiggerDown: last.waitBiggerDown,
      bestStrategy,
    },
    breakevenYearBuyVsRent,
    waitInterestSaved: round2(Math.max(0, buyInterestHorizon - waitTotalInterest)),
    waitDownPaymentPct,
  };
}
