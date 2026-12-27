import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOME_PLAN_STATE,
  DEFAULT_PORTFOLIO_STATE,
  DEFAULT_SETTINGS,
} from '@/config/appConfig';
import {
  computeFinancingComparison,
  computeHomePhasesProgress,
  computeRentVsBuyComparison,
  createDefaultHomeScenario,
  extractRealHomeBaseline,
  simulateFinancingSchedule,
} from '@/services/analytics/homePlanStats';
import {
  applyBackupToState,
  buildSafeBackupExport,
  validateAndParseBackupJson,
} from '@/services/backup/backupService';
import { mergeHomePlanStates } from '@/services/sync/syncOrchestrator';
import type { HomePlanState, HomeScenario, Transaction } from '@/types/schemas';

function makeScenario(overrides: Partial<HomeScenario> = {}): HomeScenario {
  return {
    id: 'sc1',
    name: 'Apto Teste',
    mode: 'ready',
    propertyPrice: 500000,
    downPaymentPct: 20, // 100k
    closingCostsPct: 4.5, // 22.5k
    renovationBudget: 30000, // 30k
    postPurchaseReserveMonths: 3, // 3 * 5000 = 15k
    useFgtsInDownPayment: true,
    fgtsBalance: 30000,
    fgtsMonthlyDeposit: 600,
    useFgtsEvery24Months: true,
    priceIndexAnnualPct: 4.5,
    constructionMonths: 0,
    monthlyContribution: 3000,
    investmentYieldAnnualPct: 9.5,
    financingTermMonths: 360,
    interestRateAnnualPct: 10.5,
    trAnnualPct: 1.5,
    monthlyInsuranceAndFees: 160,
    extraMonthlyAmortization: 0,
    extraAmortizationMode: 'reduce_term',
    preferredSystem: 'sac',
    currentRentMonthly: 2200,
    rentIndexAnnualPct: 4.5,
    propertyAppreciationAnnualPct: 5.5,
    ownerExtraCostsMonthly: 450,
    waitYears: 2,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('Home Planning Engine, Financing, Rent vs Buy, Sync & Backup (v0.10.0)', () => {
  it('preenche as 4 fases em cascata (FGTS primeiro na Entrada) e calcula INCC na planta', () => {
    const ready = makeScenario();
    const res = computeHomePhasesProgress(ready, 85000, 5000, new Date('2026-12-01T12:00:00.000Z'));

    // Entrada alvo 100k: FGTS 30k + Balde 70k -> completa! Restam 15k no balde.
    expect(res.phases[0].targetAmount).toBe(100000);
    expect(res.phases[0].fgtsApplied).toBe(30000);
    expect(res.phases[0].portfolioApplied).toBe(70000);
    expect(res.phases[0].isComplete).toBe(true);

    // ITBI alvo 22.5k: recebe os 15k restantes -> faltam 7.5k
    expect(res.phases[1].targetAmount).toBe(22500);
    expect(res.phases[1].portfolioApplied).toBe(15000);
    expect(res.phases[1].remainingAmount).toBe(7500);

    // Reserva pós-compra (15k) e Reforma (30k) ficam em 0 sem dupla contagem
    expect(res.phases[2].targetAmount).toBe(15000);
    expect(res.phases[2].coveredAmount).toBe(0);
    expect(res.phases[3].targetAmount).toBe(30000);
    expect(res.phases[3].coveredAmount).toBe(0);

    expect(res.inccConstructionAdjustment).toBe(0);
    expect(res.monthsToComplete).not.toBeNull();
    expect(res.monthsToComplete!).toBeGreaterThan(0);

    // Imóvel na planta aplica INCC durante os meses de obra
    const offPlan = makeScenario({ mode: 'off_plan', priceIndexAnnualPct: 6.5, constructionMonths: 24 });
    const resOff = computeHomePhasesProgress(offPlan, 85000, 5000);
    expect(resOff.inccConstructionAdjustment).toBeGreaterThan(0);
  });

  it('calcula SAC e PRICE com TR/seguros, amortização extra mensal + FGTS bienal e reduz prazo/juros', () => {
    const sacBase = simulateFinancingSchedule({
      principal: 400000,
      termMonths: 360,
      interestRateAnnualPct: 10.5,
      trAnnualPct: 1.5,
      monthlyInsuranceAndFees: 160,
      system: 'sac',
      extraMonthlyAmortization: 0,
      extraAmortizationMode: 'reduce_term',
      fgtsInitialRemaining: 0,
      fgtsMonthlyDeposit: 0,
      useFgtsEvery24Months: false,
    });

    const priceBase = simulateFinancingSchedule({
      principal: 400000,
      termMonths: 360,
      interestRateAnnualPct: 10.5,
      trAnnualPct: 1.5,
      monthlyInsuranceAndFees: 160,
      system: 'price',
      extraMonthlyAmortization: 0,
      extraAmortizationMode: 'reduce_term',
      fgtsInitialRemaining: 0,
      fgtsMonthlyDeposit: 0,
      useFgtsEvery24Months: false,
    });

    // SAC começa maior que PRICE, termina menor e paga menos juros no total
    expect(sacBase.firstInstallment).toBeGreaterThan(priceBase.firstInstallment);
    expect(sacBase.lastInstallment).toBeLessThan(priceBase.lastInstallment);
    expect(sacBase.totalInterest).toBeLessThan(priceBase.totalInterest);

    const sacExtra = simulateFinancingSchedule({
      principal: 400000,
      termMonths: 360,
      interestRateAnnualPct: 10.5,
      trAnnualPct: 1.5,
      monthlyInsuranceAndFees: 160,
      system: 'sac',
      extraMonthlyAmortization: 600,
      extraAmortizationMode: 'reduce_term',
      fgtsInitialRemaining: 10000,
      fgtsMonthlyDeposit: 600,
      useFgtsEvery24Months: true,
    });

    expect(sacExtra.actualMonths).toBeLessThan(sacBase.actualMonths);
    expect(sacExtra.totalInterest).toBeLessThan(sacBase.totalInterest);

    // Teste extremo: juros 0% não gera NaN
    const zeroRate = simulateFinancingSchedule({
      principal: 120000,
      termMonths: 120,
      interestRateAnnualPct: 0,
      trAnnualPct: 0,
      monthlyInsuranceAndFees: 0,
      system: 'price',
      extraMonthlyAmortization: 0,
      extraAmortizationMode: 'reduce_term',
      fgtsInitialRemaining: 0,
      fgtsMonthlyDeposit: 0,
      useFgtsEvery24Months: false,
    });
    expect(Number.isFinite(zeroRate.firstInstallment)).toBe(true);
    expect(zeroRate.firstInstallment).toBeCloseTo(1000, 1);
  });

  it('sinaliza Regra dos 30% combinando 1ª parcela do financiamento + parcelas ativas do cartão', () => {
    const txs: Transaction[] = [
      {
        id: 'sal1',
        date: '2026-10-10',
        fiscalYear: 2026,
        fiscalMonth: 9,
        description: 'SALARIO',
        amount: 16000,
        type: 'income',
        source: 'bradesco',
        category: 'Salário',
        categorySource: 'rule',
        isIgnored: false,
      },
      {
        id: 'rent1',
        date: '2026-10-12',
        fiscalYear: 2026,
        fiscalMonth: 9,
        description: 'ALUGUEL APTO',
        amount: 2400,
        type: 'expense',
        source: 'santander_account',
        category: 'Aluguel',
        categorySource: 'rule',
        isIgnored: false,
      },
      {
        id: 'card_inst',
        date: '2026-10-05',
        billingMonth: '2026-10',
        fiscalYear: 2026,
        fiscalMonth: 9,
        description: 'COMPRA PARCELADA',
        amount: 1200,
        type: 'expense',
        source: 'santander_card',
        category: 'Lojas',
        categorySource: 'rule',
        installment: { current: 2, total: 6 },
        isIgnored: false,
      },
    ];

    const baseline = extractRealHomeBaseline(txs, DEFAULT_SETTINGS, DEFAULT_PORTFOLIO_STATE);
    expect(baseline.avgRent3m).toBe(2400);
    expect(baseline.activeCardInstallmentsMonthly).toBe(1200);

    const sc = makeScenario({ monthlyIncomeOverride: 16000, propertyPrice: 500000 });
    const ph = computeHomePhasesProgress(sc, 40000, 5000);
    const fin = computeFinancingComparison(sc, ph, baseline);

    // 1ª parcela SAC ~4400 (~27.5% <= 30%), mas + 1200 cartão = ~5600 (~35% > 30%) -> warning!
    expect(fin.financingOnlyPct).toBeLessThanOrEqual(30);
    expect(fin.combinedPct).toBeGreaterThan(30);
    expect(fin.incomeRuleStatus).toBe('warning');

    // Se renda for menor, vira danger (> 30% só parcela)
    const scTight = makeScenario({ monthlyIncomeOverride: 10000, propertyPrice: 500000 });
    const finTight = computeFinancingComparison(scTight, ph, baseline);
    expect(finTight.incomeRuleStatus).toBe('danger');
  });

  it('compara 3 estratégias patrimoniais (Comprar × Alugar + Investir × Esperar) em 10/20/30 anos', () => {
    const sc = makeScenario();
    const ph = computeHomePhasesProgress(sc, 50000, 5000);
    const baseline = {
      avgIncome3m: 14000,
      avgRent3m: 2200,
      activeCardInstallmentsMonthly: 0,
      avgMonthlyBurn: 5000,
      suggestedContribution: 3000,
      ipcaAnnualPct: 4.5,
      cdiAnnualPct: 10.9,
    };
    const fin = computeFinancingComparison(sc, ph, baseline);

    const cmp20 = computeRentVsBuyComparison(sc, ph, fin, 20);
    expect(cmp20.yearlySeries).toHaveLength(20);
    expect(Number.isFinite(cmp20.finalSummary.buyNow)).toBe(true);
    expect(Number.isFinite(cmp20.finalSummary.rentInvest)).toBe(true);
    expect(Number.isFinite(cmp20.finalSummary.waitBiggerDown)).toBe(true);
    expect(['buy_now', 'rent_invest', 'wait_bigger_down']).toContain(
      cmp20.finalSummary.bestStrategy,
    );
    expect(cmp20.waitDownPaymentPct).toBeGreaterThan(sc.downPaymentPct);
  });

  it('mescla cenários (updatedAt, tombstone 90d) e faz roundtrip no Backup JSON seguro', () => {
    const oldDel = new Date(Date.now() - 120 * 86_400_000).toISOString();
    const local: HomePlanState = {
      activeScenarioId: 's1',
      updatedAt: '2026-10-01T10:00:00.000Z',
      scenarios: [
        makeScenario({ id: 's1', propertyPrice: 450000, updatedAt: '2026-10-01T10:00:00.000Z' }),
        makeScenario({ id: 'old', deletedAt: oldDel, updatedAt: oldDel }),
      ],
    };
    const remote: HomePlanState = {
      activeScenarioId: 's2',
      updatedAt: '2026-11-01T10:00:00.000Z',
      scenarios: [
        makeScenario({ id: 's1', propertyPrice: 480000, updatedAt: '2026-11-01T10:00:00.000Z' }),
        makeScenario({ id: 's2', name: 'Casa 600k', propertyPrice: 600000, updatedAt: '2026-11-01T10:00:00.000Z' }),
      ],
    };

    const merged = mergeHomePlanStates(local, remote);
    expect(merged.scenarios.find((s) => s.id === 's1')?.propertyPrice).toBe(480000);
    expect(merged.scenarios.some((s) => s.id === 's2')).toBe(true);
    expect(merged.scenarios.some((s) => s.id === 'old')).toBe(false);
    expect(merged.activeScenarioId).toBe('s2');

    // Backup JSON roundtrip
    const exported = buildSafeBackupExport({
      settings: DEFAULT_SETTINGS,
      categoryRules: [],
      manualOverrides: {},
      goals: [],
      portfolio: DEFAULT_PORTFOLIO_STATE,
      homePlan: merged,
    });
    const parsed = validateAndParseBackupJson(JSON.stringify(exported));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.preview.counts.homeScenarios).toBe(2);

    const appliedReplace = applyBackupToState(
      {
        settings: { ...DEFAULT_SETTINGS, allowedEmail: 'user@example.com' },
        categoryRules: [],
        manualOverrides: {},
        goals: [],
        homePlan: DEFAULT_HOME_PLAN_STATE,
      },
      parsed.preview.payload,
      'replace',
    );
    expect(appliedReplace.settings.allowedEmail).toBe('user@example.com');
    expect(appliedReplace.homePlan.scenarios).toHaveLength(2);

    const appliedMerge = applyBackupToState(
      {
        settings: { ...DEFAULT_SETTINGS, allowedEmail: 'user@example.com' },
        categoryRules: [],
        manualOverrides: {},
        goals: [],
        homePlan: {
          activeScenarioId: 'local_only',
          scenarios: [makeScenario({ id: 'local_only', name: 'Local' })],
        },
      },
      parsed.preview.payload,
      'merge',
    );
    expect(appliedMerge.homePlan.scenarios).toHaveLength(3);

    const created = createDefaultHomeScenario(
      {
        avgIncome3m: 9000,
        avgRent3m: 1800,
        activeCardInstallmentsMonthly: 400,
        avgMonthlyBurn: 4800,
        suggestedContribution: 2500,
        ipcaAnnualPct: 4.5,
        cdiAnnualPct: 10.9,
      },
      'off_plan',
      0,
    );
    expect(created.mode).toBe('off_plan');
    expect(created.constructionMonths).toBe(24);
  });
});
