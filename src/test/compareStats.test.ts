import { describe, expect, it } from 'vitest';
import {
  buildInitialCompareSelection,
  computeComparison,
  computeStepDifference,
  formatCompareLabel,
  shiftComparePeriod,
} from '@/services/analytics/compareStats';
import type { Transaction } from '@/types/schemas';

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: `tx_${Math.random().toString(36).slice(2, 9)}`,
    date: '2026-01-10',
    fiscalYear: 2026,
    fiscalMonth: 0,
    description: 'Lançamento Teste',
    amount: 100,
    type: 'expense',
    source: 'bradesco',
    category: 'Outros',
    categorySource: 'rule',
    isIgnored: false,
    origin: 'pdf',
    ...overrides,
  };
}

describe('compareStats', () => {
  const txs: Transaction[] = [
    // Jan/2025 (Q1 2025) — Saldo negativo para testar % seguro!
    makeTx({
      id: 'jan25_inc',
      date: '2025-01-20',
      fiscalYear: 2025,
      fiscalMonth: 0,
      type: 'income',
      source: 'bradesco',
      amount: 2000,
      origin: 'legacy_sheet',
    }),
    makeTx({
      id: 'jan25_exp',
      date: '2025-01-22',
      fiscalYear: 2025,
      fiscalMonth: 0,
      type: 'expense',
      source: 'santander_account',
      category: 'Moradia',
      amount: 3000,
      origin: 'legacy_sheet',
    }),
    // Dez/2025 (Q4 2025)
    makeTx({
      id: 'dec25_inc',
      date: '2025-12-20',
      fiscalYear: 2025,
      fiscalMonth: 11,
      type: 'income',
      source: 'bradesco',
      amount: 5000,
      origin: 'legacy_sheet',
    }),
    makeTx({
      id: 'dec25_card',
      date: '2025-12-10',
      fiscalYear: 2025,
      fiscalMonth: 11,
      type: 'expense',
      source: 'santander_card',
      category: 'Restaurante',
      amount: 900,
      origin: 'legacy_sheet',
    }),
    // Jan/2026 (Q1 2026)
    makeTx({
      id: 'jan26_inc',
      date: '2026-01-20',
      fiscalYear: 2026,
      fiscalMonth: 0,
      type: 'income',
      source: 'bradesco',
      amount: 6000,
    }),
    makeTx({
      id: 'jan26_acc_exp',
      date: '2026-01-22',
      fiscalYear: 2026,
      fiscalMonth: 0,
      type: 'expense',
      source: 'santander_account',
      category: 'Moradia',
      amount: 1200,
    }),
    makeTx({
      id: 'jan26_card_exp',
      date: '2026-01-12',
      fiscalYear: 2026,
      fiscalMonth: 0,
      type: 'expense',
      source: 'santander_card',
      category: 'Restaurante',
      amount: 500,
    }),
    makeTx({
      id: 'jan26_card_refund',
      date: '2026-01-13',
      fiscalYear: 2026,
      fiscalMonth: 0,
      type: 'income',
      source: 'santander_card',
      category: 'Restaurante',
      amount: 100,
    }),
    makeTx({
      id: 'jan26_ignored',
      date: '2026-01-15',
      fiscalYear: 2026,
      fiscalMonth: 0,
      type: 'expense',
      source: 'bradesco',
      amount: 8000,
      isIgnored: true,
    }),
  ];

  it('desloca períodos corretamente na virada de ano (mensal e trimestral)', () => {
    expect(shiftComparePeriod({ year: 2026, index: 0 }, 'monthly', -1)).toEqual({
      year: 2025,
      index: 11,
    });
    expect(shiftComparePeriod({ year: 2026, index: 0 }, 'quarterly', -2)).toEqual({
      year: 2025,
      index: 2,
    });
    expect(computeStepDifference({ year: 2026, index: 0 }, { year: 2025, index: 11 }, 'monthly')).toBe(
      1,
    );
    expect(formatCompareLabel({ year: 2026, index: 0 }, 'monthly')).toBe('Jan/26');
    expect(formatCompareLabel({ year: 2025, index: 3 }, 'quarterly')).toBe('Q4/25');
    expect(formatCompareLabel({ year: 2026, index: 0 }, 'yearly')).toBe('2026');
  });

  it('calcula comparação segura para Saldo B negativo e favorabilidade invertida em Gastos', () => {
    const res = computeComparison({
      transactions: txs,
      granularity: 'monthly',
      sourceFilter: 'all',
      periodA: { year: 2026, index: 0 }, // Jan/26: inc=6000, exp=1200+(500-100)=1600, bal=+4400
      periodB: { year: 2025, index: 0 }, // Jan/25: inc=2000, exp=3000, bal=-1000
    });

    const inc = res.metrics.find((m) => m.id === 'income')!;
    const exp = res.metrics.find((m) => m.id === 'expenses')!;
    const bal = res.metrics.find((m) => m.id === 'balance')!;

    expect(inc.delta).toBe(4000);
    expect(inc.deltaPct).toBe(200);
    expect(inc.isFavorable).toBe(true);

    // Gastos caíram de 3000 para 1600 (-1400) → FAVORÁVEL!
    expect(exp.delta).toBe(-1400);
    expect(exp.isFavorable).toBe(true);

    // Saldo subiu de -1000 para +4400 (+5400 / |-1000| = +540%, sinal positivo!)
    expect(bal.delta).toBe(5400);
    expect(bal.deltaPct).toBe(540);
    expect(bal.isFavorable).toBe(true);

    // Maior diferença absoluta por categoria: Moradia (1200 vs 3000 = -1800) antes de Restaurante (500 vs 0 = +500)
    expect(res.topCategoryDiffs[0].category).toBe('Moradia');
    expect(res.topCategoryDiffs[0].delta).toBe(-1800);
  });

  it('suporta seleção inicial, Trimestral, Anual e filtro Somente Fatura com estorno líquido', () => {
    const initM = buildInitialCompareSelection(txs, 'monthly');
    expect(initM.periodA).toEqual({ year: 2026, index: 0 });
    expect(initM.periodB).toEqual({ year: 2025, index: 0 });
    expect(initM.sliderOffset).toBe(12);

    const cardComp = computeComparison({
      transactions: txs,
      granularity: 'monthly',
      sourceFilter: 'card',
      periodA: { year: 2026, index: 0 }, // fatura líquida 500 - 100 = 400
      periodB: { year: 2025, index: 11 }, // 900
    });
    expect(cardComp.periodA.income).toBe(0);
    expect(cardComp.periodA.expenses).toBe(400);
    expect(cardComp.periodB.expenses).toBe(900);

    const yearlyComp = computeComparison({
      transactions: txs,
      granularity: 'yearly',
      sourceFilter: 'all',
      periodA: { year: 2026, index: 0 },
      periodB: { year: 2025, index: 0 },
    });
    expect(yearlyComp.periodA.income).toBe(6000);
    expect(yearlyComp.periodB.income).toBe(7000); // 2000 + 5000
  });
});
