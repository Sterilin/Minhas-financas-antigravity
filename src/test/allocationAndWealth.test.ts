import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/config/appConfig';
import {
  computeCategoryBudgetsStatus,
  computeContributionCapacity,
  computePeriodAllocation,
  estimateMonthsSavedOnGoal,
  suggestCategoryBudgets,
} from '@/services/analytics/allocationStats';
import { computeComparison } from '@/services/analytics/compareStats';
import { computeFiscalMonthXray } from '@/services/analytics/dataXrayStats';
import {
  computeRunwayStats,
  computeWealthAllocationSummary,
  resolveGoalAllocationMode,
} from '@/services/analytics/goalStats';
import {
  applyBackupToState,
  buildSafeBackupExport,
  validateAndParseBackupJson,
} from '@/services/backup/backupService';
import { applyCategorization } from '@/services/categorizer/categorizer';
import { DEFAULT_CATEGORY_RULES } from '@/services/categorizer/defaultRules';
import type { FinancialGoal, RawParsedTransaction, UserSettings } from '@/types/schemas';

function makeRaw(overrides: Partial<RawParsedTransaction>): RawParsedTransaction {
  return {
    id: overrides.id ?? `tx_${Math.random().toString(36).slice(2, 8)}`,
    date: overrides.date ?? '2026-10-20',
    billingMonth: overrides.billingMonth ?? '2026-10',
    description: overrides.description ?? 'TESTE',
    amount: overrides.amount ?? 100,
    type: overrides.type ?? 'expense',
    source: overrides.source ?? 'bradesco',
    ...overrides,
  };
}

describe('v0.8.0 — Alocação Mensal, Poupança Privada & Zero Dupla Contagem', () => {
  it('separa Invest Fácil (ignorado) de Aportes e Resgates intencionais e respeita override manual none', () => {
    const raws: RawParsedTransaction[] = [
      makeRaw({ id: 'sal', description: 'SALARIO EMPRESA', amount: 10000, type: 'income', balanceAfter: 60000 }),
      makeRaw({ id: 'ap1', description: 'PIX CORRETORA TESOURO SELIC', amount: 2000, type: 'expense' }),
      makeRaw({ id: 'res1', description: 'RESGATE CDB LIQUIDEZ', amount: 500, type: 'income' }),
      makeRaw({ id: 'sw_out', description: 'APL.INVEST FACIL', amount: 400, type: 'expense' }),
      makeRaw({ id: 'sw_in', description: 'RESGATE INV FAC', amount: 400, type: 'income' }),
      makeRaw({ id: 'man_none', description: 'TESOURO LOJA SOUVENIR', amount: 120, type: 'expense' }),
    ];

    const txs = applyCategorization(raws, DEFAULT_SETTINGS, DEFAULT_CATEGORY_RULES, {
      man_none: { investmentFlow: 'none', isIgnored: false, updatedAt: '2026-10-21T00:00:00Z' },
    });

    const byId = Object.fromEntries(txs.map((t) => [t.id, t]));
    expect(byId.ap1.investmentFlow).toBe('contribution');
    expect(byId.ap1.isIgnored).toBe(true);
    expect(byId.res1.investmentFlow).toBe('redemption');
    expect(byId.res1.isIgnored).toBe(true);
    expect(byId.sw_out.investmentFlow).toBeUndefined();
    expect(byId.sw_out.isIgnored).toBe(true);
    expect(byId.sw_in.investmentFlow).toBeUndefined();
    expect(byId.sw_in.isIgnored).toBe(true);
    expect(byId.man_none.investmentFlow).toBeUndefined();
    expect(byId.man_none.isIgnored).toBe(false);
  });

  it('calcula Regra 50/20/30 com barra empilhada (Aporte Real + Sobra em Conta) e Raio-X separado', () => {
    const raws: RawParsedTransaction[] = [
      makeRaw({ id: 'sal', description: 'SALARIO EMPRESA', amount: 10000, type: 'income', date: '2026-10-08' }),
      makeRaw({ id: 'rent', description: 'ALUGUEL APTO', amount: 3000, type: 'expense', legacyCategory: 'Aluguel', date: '2026-10-09' }),
      makeRaw({ id: 'mkt', description: 'SUPERMERCADO CENTRAL', amount: 1500, type: 'expense', legacyCategory: 'Mercado', date: '2026-10-10' }),
      makeRaw({ id: 'fun', description: 'RESTAURANTE EXEMPLO', amount: 2000, type: 'expense', legacyCategory: 'Restaurante', date: '2026-10-11' }),
      makeRaw({ id: 'ap1', description: 'PIX CORRETORA TESOURO SELIC', amount: 2000, type: 'expense', date: '2026-10-12' }),
      makeRaw({ id: 'res1', description: 'RESGATE CDB LIQUIDEZ', amount: 500, type: 'income', date: '2026-10-13' }),
      makeRaw({ id: 'sw1', description: 'APL.INVEST FACIL', amount: 300, type: 'expense', date: '2026-10-14' }),
    ];

    const txs = applyCategorization(raws, DEFAULT_SETTINGS, DEFAULT_CATEGORY_RULES, {});
    const alloc = computePeriodAllocation(txs, DEFAULT_SETTINGS, 2026, 9);

    expect(alloc.income).toBe(10000);
    expect(alloc.essentialsAmount).toBe(4500);
    expect(alloc.lifestyleAmount).toBe(2000);
    expect(alloc.totalExpenses).toBe(6500);
    expect(alloc.grossContribution).toBe(2000);
    expect(alloc.redemption).toBe(500);
    expect(alloc.netContribution).toBe(1500);
    expect(alloc.effectiveInvested).toBe(1500);
    expect(alloc.accountingSavings).toBe(3500);
    expect(alloc.idleCashSavings).toBe(2000);
    expect(alloc.essentialsPct).toBe(45);
    expect(alloc.lifestylePct).toBe(20);
    expect(alloc.investedPct).toBe(15);
    expect(alloc.idleSavingsPct).toBe(20);
    expect(alloc.totalSavingsPct).toBe(35);

    const xray = computeFiscalMonthXray({ transactions: txs, settings: DEFAULT_SETTINGS, year: 2026, month: 9 });
    expect(xray.investmentContributions).toHaveLength(1);
    expect(xray.investmentRedemptions).toHaveLength(1);
    expect(xray.netContribution).toBe(1500);
    expect(xray.ignoredOrQuarantined).toHaveLength(1); // apenas Invest Fácil
  });

  it('sugere tetos com -10% nas variáveis e estima meses economizados na meta', () => {
    const raws: RawParsedTransaction[] = [
      makeRaw({ id: 'm1_mkt', description: 'MERCADO', amount: 1000, legacyCategory: 'Mercado', date: '2026-08-20', billingMonth: '2026-08' }),
      makeRaw({ id: 'm2_mkt', description: 'MERCADO', amount: 1000, legacyCategory: 'Mercado', date: '2026-09-20', billingMonth: '2026-09' }),
      makeRaw({ id: 'm3_mkt', description: 'MERCADO', amount: 1000, legacyCategory: 'Mercado', date: '2026-10-20', billingMonth: '2026-10' }),
      makeRaw({ id: 'm1_laz', description: 'LAZER', amount: 1000, legacyCategory: 'Lazer', date: '2026-08-20', billingMonth: '2026-08' }),
      makeRaw({ id: 'm2_laz', description: 'LAZER', amount: 1000, legacyCategory: 'Lazer', date: '2026-09-20', billingMonth: '2026-09' }),
      makeRaw({ id: 'm3_laz', description: 'LAZER', amount: 1000, legacyCategory: 'Lazer', date: '2026-10-20', billingMonth: '2026-10' }),
    ];
    const txs = applyCategorization(raws, DEFAULT_SETTINGS, DEFAULT_CATEGORY_RULES, {});
    const suggested = suggestCategoryBudgets(txs, DEFAULT_SETTINGS, 2026, 9, 10);

    // Mercado é essencial (sem desconto); Lazer é variável (-10%)
    expect(suggested.Mercado).toBe(1000);
    expect(suggested.Lazer).toBe(900);

    const settingsWithBudgets: UserSettings = {
      ...DEFAULT_SETTINGS,
      categoryBudgets: { Lazer: 600 },
    };
    const houseGoal: FinancialGoal = {
      id: 'house',
      title: 'Casa Própria',
      targetAmount: 100000,
      currentAmount: 10000,
      monthlyContribution: 2000,
      annualYieldPct: 10,
      priority: 'alta',
    };

    const monthsSaved = estimateMonthsSavedOnGoal(houseGoal, 10000, 400, new Date(2026, 9, 1));
    expect(monthsSaved).toBeGreaterThan(0);

    const summary = computeCategoryBudgetsStatus({
      transactions: txs,
      settings: settingsWithBudgets,
      year: 2026,
      month: 9,
      referenceGoal: houseGoal,
      referenceGoalCurrent: 10000,
      nowDate: new Date(2026, 9, 1),
    });
    expect(summary.totalOverAmount).toBe(400);
    expect(summary.totalMonthsSavedIfOnLimits).toBe(monthsSaved);
    expect(summary.items[0].category).toBe('Lazer');
    expect(summary.items[0].status).toBe('over');
  });

  it('projeta Capacidade Real de Aporte em horizonte dinâmico até quitar todas as parcelas', () => {
    const raws: RawParsedTransaction[] = [
      makeRaw({ id: 'sal', description: 'SALARIO', amount: 8000, type: 'income', date: '2026-10-20', billingMonth: '2026-10' }),
      makeRaw({ id: 'exp', description: 'MERCADO', amount: 4000, type: 'expense', date: '2026-10-21', billingMonth: '2026-10' }),
      makeRaw({
        id: 'p1',
        description: 'NOTEBOOK 01/04',
        amount: 500,
        type: 'expense',
        source: 'santander_card',
        date: '2026-10-05',
        billingMonth: '2026-10',
        installment: { current: 1, total: 4 },
      }),
    ];
    const txs = applyCategorization(raws, DEFAULT_SETTINGS, DEFAULT_CATEGORY_RULES, {});
    const goals: FinancialGoal[] = [
      { id: 'g1', title: 'Entrada Casa', targetAmount: 80000, currentAmount: 0, monthlyContribution: 3600, priority: 'alta' },
    ];

    const cap = computeContributionCapacity({
      transactions: txs,
      settings: DEFAULT_SETTINGS,
      goals,
      accounts: DEFAULT_SETTINGS.accounts,
    });

    expect(cap.currentInstallmentsCommitted).toBe(500);
    expect(cap.totalFutureRelease).toBe(500);
    expect(cap.timeline[cap.timeline.length - 1].committedInstallments).toBe(0);
    expect(cap.timeline[cap.timeline.length - 1].projectedCapacity).toBe(cap.baseMonthlySurplus + 500);
  });

  it('evita dupla contagem em Patrimônio & Metas nos 3 modos e migra trackRealBalance legado', () => {
    const raws: RawParsedTransaction[] = [
      makeRaw({ id: 'b1', source: 'bradesco', amount: 5000, type: 'income', balanceAfter: 40000, date: '2026-10-20' }),
      makeRaw({ id: 's1', source: 'santander_account', amount: 3000, type: 'expense', balanceAfter: 20000, date: '2026-10-20' }),
    ];
    const txs = applyCategorization(raws, DEFAULT_SETTINGS, DEFAULT_CATEGORY_RULES, {});
    const runway = computeRunwayStats(txs, DEFAULT_SETTINGS, 'lifestyle');
    // Saldo real = 60.000; gasto mensal = 3.000; piso 6m = 18.000; excedente = 42.000
    expect(runway.realBalance).toBe(60000);

    const legacyGoal: FinancialGoal = {
      id: 'leg',
      title: 'Meta Antiga',
      targetAmount: 100000,
      currentAmount: 0,
      trackRealBalance: true,
      priority: 'alta',
    };
    expect(resolveGoalAllocationMode(legacyGoal)).toBe('runway_surplus');

    const goals: FinancialGoal[] = [
      legacyGoal,
      { id: 'surp2', title: 'Excedente 2', targetAmount: 100000, currentAmount: 0, allocationMode: 'runway_surplus', priority: 'media' },
      { id: 'acc1', title: 'Conta Sant', targetAmount: 50000, currentAmount: 0, allocationMode: 'account', linkedAccountId: 'santander_account', priority: 'media' },
      { id: 'man1', title: 'Viagem', targetAmount: 10000, currentAmount: 5000, allocationMode: 'manual', priority: 'baixa' },
    ];

    const summary = computeWealthAllocationSummary({ goals, runway, runwayTargetMonths: 6 });
    expect(summary.runwayProtected).toBe(18000);
    expect(summary.surplusAboveRunway).toBe(42000);
    // Excedente 42.000 dividido igualmente entre as 2 metas de mesmo peso (sem duplicar!)
    expect(summary.effectiveCurrentByGoalId.leg).toBe(21000);
    expect(summary.effectiveCurrentByGoalId.surp2).toBe(21000);
    expect(summary.effectiveCurrentByGoalId.acc1).toBe(20000);
    expect(summary.effectiveCurrentByGoalId.man1).toBe(5000);
    // 18k + 42k + 20k + 5k = 85k > 60k -> alerta de excesso alocado!
    expect(summary.overAllocatedAmount).toBe(25000);
    expect(summary.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('expõe contributionDelta no Comparativo e preserva campos v0.8.0 no Backup JSON seguro', () => {
    const raws: RawParsedTransaction[] = [
      makeRaw({ id: 'sa', description: 'SALARIO', amount: 6000, type: 'income', date: '2026-10-10', billingMonth: '2026-10' }),
      makeRaw({ id: 'aa', description: 'PIX CORRETORA TESOURO SELIC', amount: 1200, type: 'expense', date: '2026-10-11', billingMonth: '2026-10' }),
      makeRaw({ id: 'sb', description: 'SALARIO', amount: 6000, type: 'income', date: '2026-09-10', billingMonth: '2026-09' }),
      makeRaw({ id: 'ab', description: 'PIX CORRETORA TESOURO SELIC', amount: 600, type: 'expense', date: '2026-09-11', billingMonth: '2026-09' }),
    ];
    const txs = applyCategorization(raws, DEFAULT_SETTINGS, DEFAULT_CATEGORY_RULES, {});
    const cmp = computeComparison({
      transactions: txs,
      granularity: 'monthly',
      sourceFilter: 'all',
      periodA: { year: 2026, index: 9 },
      periodB: { year: 2026, index: 8 },
    });

    expect(cmp.metrics).toHaveLength(3);
    expect(cmp.contributionDelta.valueA).toBe(1200);
    expect(cmp.contributionDelta.valueB).toBe(600);
    expect(cmp.contributionDelta.delta).toBe(600);
    expect(cmp.periodA.realContributionRatePct).toBe(20);

    const exported = buildSafeBackupExport({
      settings: {
        ...DEFAULT_SETTINGS,
        allocationRule: { essentialsPct: 45, lifestylePct: 20, savingsPct: 35 },
        categoryBudgets: { Lazer: 500 },
        runwayTargetMonths: 9,
      },
      categoryRules: DEFAULT_CATEGORY_RULES,
      manualOverrides: {
        tx1: { investmentFlow: 'contribution', updatedAt: '2026-10-21T00:00:00Z' },
      },
      goals: [
        {
          id: 'g1',
          title: 'Casa Própria',
          targetAmount: 200000,
          currentAmount: 0,
          allocationMode: 'account',
          linkedAccountId: 'santander_account',
          priority: 'alta',
        },
      ],
    });

    const parsed = validateAndParseBackupJson(JSON.stringify(exported));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.preview.payload.settings.allocationRule?.savingsPct).toBe(35);
      expect(parsed.preview.payload.settings.categoryBudgets?.Lazer).toBe(500);
      expect(parsed.preview.payload.settings.runwayTargetMonths).toBe(9);
      expect(parsed.preview.payload.manualOverrides.tx1.investmentFlow).toBe('contribution');
      expect(parsed.preview.payload.goals[0].allocationMode).toBe('account');
      expect(parsed.preview.payload.goals[0].linkedAccountId).toBe('santander_account');

      const merged = applyBackupToState(
        { settings: DEFAULT_SETTINGS, categoryRules: [], manualOverrides: {}, goals: [] },
        parsed.preview.payload,
        'merge',
      );
      expect(merged.settings.allowedEmail).toBe(DEFAULT_SETTINGS.allowedEmail);
      expect(merged.settings.categoryBudgets?.Lazer).toBe(500);
      expect(merged.settings.runwayTargetMonths).toBe(9);
    }
  });
});
