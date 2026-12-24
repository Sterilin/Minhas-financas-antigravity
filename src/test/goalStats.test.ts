import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/config/appConfig';
import {
  computeFireSimulation,
  computeGoalProjection,
  computeRunwayStats,
  computeTravelSimulation,
} from '@/services/analytics/goalStats';
import { mergeGoals, pruneOldGoalTombstones } from '@/services/sync/syncOrchestrator';
import type { FinancialGoal, Transaction, UserSettings } from '@/types/schemas';

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: overrides.id ?? 'tx_1',
    date: overrides.date ?? '2026-10-10',
    billingMonth: overrides.billingMonth ?? '2026-10',
    fiscalYear: overrides.fiscalYear ?? 2026,
    fiscalMonth: overrides.fiscalMonth ?? 9,
    description: overrides.description ?? 'TESTE',
    amount: overrides.amount ?? 100,
    type: overrides.type ?? 'expense',
    source: overrides.source ?? 'santander_card',
    category: overrides.category ?? 'Mercado',
    categorySource: overrides.categorySource ?? 'rule',
    isIgnored: overrides.isIgnored ?? false,
    ...overrides,
  };
}

const TEST_SETTINGS: UserSettings = {
  ...DEFAULT_SETTINGS,
  fixedCostCategories: ['Aluguel', 'Streaming'],
};

describe('computeRunwayStats', () => {
  it('calcula Runway em modo Padrão de Vida (6m) e Essencial (Custos Fixos 3m)', () => {
    const txs: Transaction[] = [];
    // 6 meses de gastos (Mai→Out/2026): Aluguel 1000 (fixo) + Mercado 1000 (variável) = 2000/mês
    for (let m = 4; m <= 9; m += 1) {
      const mm = String(m + 1).padStart(2, '0');
      txs.push(
        makeTx({
          id: `rent_${m}`,
          source: 'santander_account',
          category: 'Aluguel',
          amount: 1000,
          fiscalMonth: m,
          date: `2026-${mm}-10`,
          billingMonth: `2026-${mm}`,
          balanceAfter: m === 9 ? 4000 : 3000,
        }),
        makeTx({
          id: `mkt_${m}`,
          source: 'santander_card',
          category: 'Mercado',
          amount: 1000,
          fiscalMonth: m,
          date: `2026-${mm}-15`,
          billingMonth: `2026-${mm}`,
        }),
      );
    }
    // Saldo Bradesco: 10000 (total real = 14000)
    txs.push(
      makeTx({
        id: 'brad_bal',
        source: 'bradesco',
        type: 'income',
        category: 'Salário',
        amount: 5000,
        date: '2026-10-20',
        fiscalMonth: 9,
        billingMonth: '2026-10',
        balanceAfter: 10000,
      }),
    );

    const lifestyle = computeRunwayStats(txs, TEST_SETTINGS, 'lifestyle');
    expect(lifestyle.realBalance).toBe(14000);
    expect(lifestyle.avgExpense6m).toBe(2000);
    expect(lifestyle.monthsCovered).toBe(7);
    expect(lifestyle.status).toBe('healthy');
    expect(lifestyle.expenseMonthsUsed).toBe(6);

    const essential = computeRunwayStats(txs, TEST_SETTINGS, 'essential');
    expect(essential.avgFixedCost3m).toBe(1000);
    expect(essential.monthsCovered).toBe(14);
    expect(essential.status).toBe('excellent');
    expect(essential.barPct).toBe(100);
  });

  it('respeita desempate sequence no mesmo dia e ignora quarentena/isIgnored', () => {
    const txs: Transaction[] = [
      // Dois lançamentos no mesmo dia: sequence 2 tem saldo menor e DEVE vencer por ser posterior no extrato
      makeTx({
        id: 'b1',
        source: 'bradesco',
        type: 'income',
        category: 'Salário',
        amount: 2000,
        date: '2026-10-25',
        sequence: 1,
        balanceAfter: 9000,
      }),
      makeTx({
        id: 'b2',
        source: 'bradesco',
        type: 'expense',
        category: 'Moradia',
        amount: 3000,
        date: '2026-10-25',
        sequence: 2,
        balanceAfter: 6000,
      }),
      // Lançamento em quarentena e lançamento ignorado não devem inflar o gasto médio
      makeTx({
        id: 'q1',
        source: 'santander_card',
        category: 'Lojas',
        amount: 46000,
        quarantined: true,
      }),
      makeTx({
        id: 'ig1',
        source: 'santander_account',
        category: 'Transferência',
        amount: 15000,
        isIgnored: true,
      }),
    ];

    const res = computeRunwayStats(txs, TEST_SETTINGS, 'lifestyle');
    expect(res.bradescoBalance).toBe(6000);
    expect(res.avgExpense6m).toBe(3000);
    expect(res.monthsCovered).toBe(2);
    expect(res.status).toBe('critical');
  });
});

describe('computeGoalProjection', () => {
  it('compara projeção linear vs juros compostos e suporta trackRealBalance', () => {
    const now = new Date(2026, 9, 1); // Out/2026
    const linearGoal: FinancialGoal = {
      id: 'g_lin',
      title: 'Viagem',
      targetAmount: 10000,
      currentAmount: 4000,
      monthlyContribution: 1000,
      priority: 'media',
    };
    const linear = computeGoalProjection(linearGoal, 50000, now);
    expect(linear.effectiveCurrent).toBe(4000);
    expect(linear.remaining).toBe(6000);
    expect(linear.progressPct).toBe(40);
    expect(linear.monthsLeft).toBe(6);
    expect(linear.estimatedYieldEarned).toBe(0);

    const compoundGoal: FinancialGoal = {
      ...linearGoal,
      id: 'g_comp',
      targetAmount: 30000,
      currentAmount: 10000,
      monthlyContribution: 1000,
      annualYieldPct: 12,
    };
    const compound = computeGoalProjection(compoundGoal, 50000, now);
    expect(compound.estimatedYieldEarned).toBeGreaterThan(0);
    expect(compound.monthsLeft).not.toBeNull();
    expect(compound.monthsLeft!).toBeLessThan(20);

    const linkedGoal: FinancialGoal = {
      ...linearGoal,
      id: 'g_link',
      currentAmount: 0,
      trackRealBalance: true,
    };
    const linked = computeGoalProjection(linkedGoal, 12500, now);
    expect(linked.effectiveCurrent).toBe(12500);
    expect(linked.isCompleted).toBe(true);
    expect(linked.monthsLeft).toBe(0);
    expect(linked.estimatedCompletionLabel).toBe('Concluída');
  });

  it('calcula aporte mensal necessário para atingir uma data alvo', () => {
    const now = new Date(2026, 0, 1); // Jan/2026
    const goal: FinancialGoal = {
      id: 'g_date',
      title: 'Notebook',
      targetAmount: 6000,
      currentAmount: 0,
      targetDate: '2026-07-15', // 6 meses à frente
      priority: 'baixa',
    };
    const proj = computeGoalProjection(goal, 0, now);
    expect(proj.monthsUntilTargetDate).toBe(6);
    expect(proj.requiredMonthlyForDate).toBe(1000);
  });
});

describe('computeTravelSimulation', () => {
  it('calcula 3 refeições/dia por pessoa, transporte, margem de segurança e ambos os modos', () => {
    const res = computeTravelSimulation({
      days: 4,
      people: 2,
      stay: 1000,
      foodPerMeal: 50, // 50 * 3 * 4 * 2 = 1200
      transportPerDay: 100, // 400
      cleaningAndFees: 200,
      tolls: 100,
      extras: 100,
      safetyMarginPct: 10, // subtotal = 3000, margem = 300, total = 3300
      planMode: 'contribution',
      monthlyContribution: 500,
      targetMonths: 6,
    });

    expect(res.foodTotal).toBe(1200);
    expect(res.transportTotal).toBe(400);
    expect(res.subtotal).toBe(3000);
    expect(res.marginAmount).toBe(300);
    expect(res.total).toBe(3300);
    expect(res.monthsNeeded).toBe(7); // ceil(3300/500)
    expect(res.monthlyNeeded).toBe(550); // 3300/6
  });
});

describe('computeFireSimulation', () => {
  it('calcula meta FIRE pela regra de 4% e tempo composto até a independência', () => {
    const res = computeFireSimulation(
      {
        monthlyExpenses: 4000,
        currentInvested: 120000,
        monthlyContribution: 2500,
        safeWithdrawalRatePct: 4,
        realAnnualReturnPct: 6,
      },
      2026,
    );

    expect(res.fireTarget).toBe(1200000); // 4000 * 12 / 0.04
    expect(res.passiveIncomeToday).toBe(400); // 120000 * 0.04 / 12
    expect(res.progressPct).toBe(10);
    expect(res.isAchieved).toBe(false);
    expect(res.monthsToFire).not.toBeNull();
    expect(res.projectedYear).toBeGreaterThan(2026);

    const achieved = computeFireSimulation(
      {
        monthlyExpenses: 3000,
        currentInvested: 1000000,
        monthlyContribution: 0,
        safeWithdrawalRatePct: 4,
        realAnnualReturnPct: 5,
      },
      2026,
    );
    expect(achieved.isAchieved).toBe(true);
    expect(achieved.monthsToFire).toBe(0);
    expect(achieved.projectedYear).toBe(2026);
  });
});

describe('mergeGoals & pruneOldGoalTombstones', () => {
  it('preserva edições concorrentes PC ↔ celular e propaga exclusões via tombstone deletedAt', () => {
    const local: FinancialGoal[] = [
      {
        id: 'pc_only',
        title: 'Meta PC',
        targetAmount: 5000,
        currentAmount: 1000,
        priority: 'alta',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-20T10:00:00.000Z',
      },
      {
        id: 'shared_edit',
        title: 'Versão Antiga',
        targetAmount: 10000,
        currentAmount: 2000,
        priority: 'media',
        createdAt: '2026-12-01T11:00:00.000Z',
        updatedAt: '2026-12-20T09:00:00.000Z',
      },
      {
        id: 'deleted_on_phone',
        title: 'Apagar no Celular',
        targetAmount: 3000,
        currentAmount: 500,
        priority: 'baixa',
        createdAt: '2026-12-01T12:00:00.000Z',
        updatedAt: '2026-12-20T08:00:00.000Z',
      },
    ];

    const remote: FinancialGoal[] = [
      {
        id: 'phone_only',
        title: 'Meta Celular',
        targetAmount: 8000,
        currentAmount: 500,
        priority: 'media',
        createdAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-21T10:00:00.000Z',
      },
      {
        id: 'shared_edit',
        title: 'Versão Mais Nova',
        targetAmount: 12000,
        currentAmount: 3500,
        priority: 'alta',
        createdAt: '2026-12-01T11:00:00.000Z',
        updatedAt: '2026-12-22T15:00:00.000Z',
      },
      {
        id: 'deleted_on_phone',
        title: 'Apagar no Celular',
        targetAmount: 3000,
        currentAmount: 500,
        priority: 'baixa',
        createdAt: '2026-12-01T12:00:00.000Z',
        updatedAt: '2026-12-23T09:00:00.000Z',
        deletedAt: '2026-12-23T09:00:00.000Z',
      },
    ];

    const merged = mergeGoals(local, remote);
    expect(merged).toHaveLength(4);
    expect(merged.find((g) => g.id === 'pc_only')?.title).toBe('Meta PC');
    expect(merged.find((g) => g.id === 'phone_only')?.title).toBe('Meta Celular');
    expect(merged.find((g) => g.id === 'shared_edit')?.title).toBe('Versão Mais Nova');
    expect(merged.find((g) => g.id === 'deleted_on_phone')?.deletedAt).toBe(
      '2026-12-23T09:00:00.000Z',
    );
  });

  it('remove apenas tombstones antigos com mais de 90 dias', () => {
    const oldDate = new Date(Date.now() - 120 * 86_400_000).toISOString();
    const recentDate = new Date(Date.now() - 10 * 86_400_000).toISOString();
    const list: FinancialGoal[] = [
      { id: 'old_del', title: 'Velha', targetAmount: 100, currentAmount: 0, priority: 'baixa', deletedAt: oldDate },
      { id: 'new_del', title: 'Recente', targetAmount: 100, currentAmount: 0, priority: 'baixa', deletedAt: recentDate },
      { id: 'active', title: 'Ativa', targetAmount: 100, currentAmount: 50, priority: 'alta' },
    ];
    const pruned = pruneOldGoalTombstones(list, 90);
    expect(pruned.map((g) => g.id)).toEqual(['new_del', 'active']);
  });
});
