import { describe, expect, it } from 'vitest';
import {
  buildAllYearsFilter,
  buildLast12MonthsFilter,
  buildProjectionTimeline,
  computeReportSummary,
  getAvailableYears,
} from '@/services/analytics/reportStats';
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

describe('reportStats', () => {
  const txs: Transaction[] = [
    // Nov/2025 (Q4 2025)
    makeTx({
      id: 'nov25_inc',
      date: '2025-11-28',
      fiscalYear: 2025,
      fiscalMonth: 10,
      type: 'income',
      source: 'bradesco',
      amount: 5000,
      balanceAfter: 10000,
      origin: 'legacy_sheet',
    }),
    makeTx({
      id: 'nov25_sant',
      date: '2025-11-15',
      fiscalYear: 2025,
      fiscalMonth: 10,
      type: 'expense',
      source: 'santander_account',
      amount: 1000,
      balanceAfter: 2000,
      origin: 'legacy_sheet',
    }),
    // Dez/2025 (Q4 2025) — Bradesco sem movimentação (testa carry-forward!)
    makeTx({
      id: 'dec25_card',
      date: '2025-12-10',
      fiscalYear: 2025,
      fiscalMonth: 11,
      type: 'expense',
      source: 'santander_card',
      amount: 800,
      origin: 'legacy_sheet',
    }),
    // Jan/2026 (Q1 2026)
    makeTx({
      id: 'jan26_inc',
      date: '2026-01-28',
      fiscalYear: 2026,
      fiscalMonth: 0,
      type: 'income',
      source: 'bradesco',
      amount: 6000,
      balanceAfter: 14000,
    }),
    makeTx({
      id: 'jan26_card_exp',
      date: '2026-01-08',
      fiscalYear: 2026,
      fiscalMonth: 0,
      type: 'expense',
      source: 'santander_card',
      amount: 1000,
    }),
    makeTx({
      id: 'jan26_card_ref',
      date: '2026-01-12',
      fiscalYear: 2026,
      fiscalMonth: 0,
      type: 'income',
      source: 'santander_card',
      amount: 200,
    }),
    makeTx({
      id: 'jan26_ignored',
      date: '2026-01-15',
      fiscalYear: 2026,
      fiscalMonth: 0,
      type: 'expense',
      source: 'bradesco',
      amount: 9999,
      isIgnored: true,
    }),
    // Out/2026 (Q4 2026)
    makeTx({
      id: 'oct26_inc',
      date: '2026-10-28',
      fiscalYear: 2026,
      fiscalMonth: 9,
      type: 'income',
      source: 'bradesco',
      amount: 5500,
      balanceAfter: 18000,
    }),
    makeTx({
      id: 'oct26_exp',
      date: '2026-10-12',
      fiscalYear: 2026,
      fiscalMonth: 9,
      type: 'expense',
      source: 'santander_account',
      amount: 1500,
      balanceAfter: 2500,
    }),
  ];

  it('monta filtro de 12 meses cruzando virada de ano (2025 → 2026)', () => {
    expect(getAvailableYears(txs)).toEqual([2025, 2026]);

    const filter12m = buildLast12MonthsFilter(txs);
    expect(filter12m.granularity).toBe('monthly');
    expect(filter12m.selectedYears).toEqual([2025, 2026]);
    // 12 meses terminando em Out/2026 (m=9) = Nov/25, Dez/25 e Jan..Out/26
    expect(filter12m.selectionsByYear[2025]).toEqual([10, 11]);
    expect(filter12m.selectionsByYear[2026]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('calcula agregação mensal, carry-forward de saldo e fontes (all / account / card)', () => {
    const allFilter = buildAllYearsFilter([2025, 2026], 'monthly', 'all');
    const allSummary = computeReportSummary(txs, allFilter);

    expect(allSummary.points.map((p) => p.key)).toEqual([
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-10',
    ]);
    // Dez/2025 manteve carry-forward: Bradesco 10000 + Santander 2000 = 12000
    expect(allSummary.points[1].balance).toBe(12000);
    // Jan/2026: receita 6000 (estorno não infla!), gasto líquido cartão = 1000 - 200 = 800, ignorado fora
    expect(allSummary.points[2].income).toBe(6000);
    expect(allSummary.points[2].expenses).toBe(800);

    // Totais: Receita = 5000 + 6000 + 5500 = 16500; Gastos = 1000 + 800 + 800 + 1500 = 4100
    expect(allSummary.totalIncome).toBe(16500);
    expect(allSummary.totalExpenses).toBe(4100);
    expect(allSummary.netFlow).toBe(12400);
    expect(allSummary.savingsRate).toBeCloseTo((12400 / 16500) * 100, 1);
    expect(allSummary.endingBalance).toBe(20500); // 18000 + 2500

    // Somente Conta exclui compras do cartão
    const accSummary = computeReportSummary(txs, buildAllYearsFilter([2025, 2026], 'monthly', 'account'));
    expect(accSummary.totalExpenses).toBe(2500); // 1000 + 1500

    // Somente Fatura zera receita e usa fatura líquida (800 + 800 = 1600)
    const cardSummary = computeReportSummary(txs, buildAllYearsFilter([2025, 2026], 'monthly', 'card'));
    expect(cardSummary.totalIncome).toBe(0);
    expect(cardSummary.totalExpenses).toBe(1600);
    expect(cardSummary.points.map((p) => p.key)).toEqual(['2025-12', '2026-01']);
  });

  it('agrega trimestres (Q1..Q4) e gera projeção com ancoragem contínua e virada de ano', () => {
    const qFilter = buildAllYearsFilter([2025, 2026], 'quarterly', 'all');
    const qSummary = computeReportSummary(txs, qFilter);
    expect(qSummary.points.map((p) => p.key)).toEqual(['2025-Q4', '2026-Q1', '2026-Q4']);
    expect(qSummary.points[0].expenses).toBe(1800); // Nov (1000) + Dez (800)

    const projQ = buildProjectionTimeline(qSummary, 'quarterly', 2);
    let anchorIdx = -1;
    for (let i = projQ.historical.length - 1; i >= 0; i -= 1) {
      if (projQ.historical[i] !== null) {
        anchorIdx = i;
        break;
      }
    }
    expect(anchorIdx).toBeGreaterThanOrEqual(0);
    expect(projQ.projected[anchorIdx]).toBe(projQ.historical[anchorIdx]);
    expect(projQ.upper[anchorIdx]).toBe(projQ.historical[anchorIdx]);
    expect(projQ.lower[anchorIdx]).toBe(projQ.historical[anchorIdx]);
    // 2 trimestres após Q4/2026 devem virar para Q1/2027 e Q2/2027
    expect(projQ.labels.slice(-2)).toEqual(['Q1', 'Q2']);
    expect(projQ.years.slice(-2)).toEqual([2027, 2027]);
    expect(projQ.scenarios).toHaveLength(3);
  });
});
