import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/config/appConfig';
import {
  computeDashboardStats,
  getAvailablePeriods,
  getLatestPeriod,
} from '@/services/analytics/dashboardStats';
import type { Transaction, UserSettings } from '@/types/schemas';

const SETTINGS: UserSettings = {
  ...DEFAULT_SETTINGS,
  fixedCostCategories: ['Moradia', 'Internet', 'Academia'],
};

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: `tx_${Math.random().toString(36).slice(2, 9)}`,
    date: '2026-01-10',
    fiscalYear: 2026,
    fiscalMonth: 0,
    description: 'Lançamento Teste',
    amount: 100,
    type: 'expense',
    source: 'santander_card',
    category: 'Restaurante',
    categorySource: 'rule',
    isIgnored: false,
    origin: 'pdf',
    ...overrides,
  };
}

describe('dashboardStats', () => {
  const sampleTransactions: Transaction[] = [
    // Out/2025 (fiscalMonth = 9)
    makeTx({
      id: 'oct_inc',
      date: '2025-10-05',
      fiscalYear: 2025,
      fiscalMonth: 9,
      type: 'income',
      source: 'santander_account',
      category: 'Salário',
      amount: 10000,
      balanceAfter: 1200,
      origin: 'legacy_sheet',
    }),
    makeTx({
      id: 'oct_fix',
      date: '2025-10-08',
      fiscalYear: 2025,
      fiscalMonth: 9,
      source: 'bradesco',
      category: 'Moradia',
      amount: 2000,
      balanceAfter: 15000,
      origin: 'legacy_sheet',
    }),
    makeTx({
      id: 'oct_card',
      date: '2025-10-12',
      fiscalYear: 2025,
      fiscalMonth: 9,
      source: 'santander_card',
      category: 'Restaurante',
      amount: 400,
      origin: 'legacy_sheet',
    }),

    // Nov/2025 (fiscalMonth = 10)
    makeTx({
      id: 'nov_inc',
      date: '2025-11-05',
      fiscalYear: 2025,
      fiscalMonth: 10,
      type: 'income',
      source: 'santander_account',
      category: 'Salário',
      amount: 10000,
      balanceAfter: 1500,
      origin: 'legacy_sheet',
    }),
    makeTx({
      id: 'nov_fix',
      date: '2025-11-08',
      fiscalYear: 2025,
      fiscalMonth: 10,
      source: 'bradesco',
      category: 'Moradia',
      amount: 2500,
      balanceAfter: 16500,
      origin: 'legacy_sheet',
    }),
    makeTx({
      id: 'nov_card',
      date: '2025-11-15',
      fiscalYear: 2025,
      fiscalMonth: 10,
      source: 'santander_card',
      category: 'Restaurante',
      amount: 600,
      origin: 'legacy_sheet',
    }),

    // Dez/2025 (fiscalMonth = 11)
    makeTx({
      id: 'dec_inc',
      date: '2025-12-05',
      fiscalYear: 2025,
      fiscalMonth: 11,
      type: 'income',
      source: 'santander_account',
      category: 'Salário',
      amount: 10000,
      balanceAfter: 2000,
      origin: 'legacy_sheet',
    }),
    makeTx({
      id: 'dec_fix',
      date: '2025-12-08',
      fiscalYear: 2025,
      fiscalMonth: 11,
      source: 'bradesco',
      category: 'Moradia',
      amount: 3000,
      balanceAfter: 18000,
      origin: 'legacy_sheet',
    }),
    makeTx({
      id: 'dec_card',
      date: '2025-12-10',
      fiscalYear: 2025,
      fiscalMonth: 11,
      source: 'santander_card',
      category: 'Restaurante',
      amount: 500,
      origin: 'legacy_sheet',
    }),

    // Jan/2026 (fiscalMonth = 0)
    makeTx({
      id: 'jan_sant_bal',
      date: '2026-01-12',
      fiscalYear: 2026,
      fiscalMonth: 0,
      type: 'income',
      source: 'santander_account',
      category: 'Salário',
      amount: 11000,
      balanceAfter: 3500,
    }),
    makeTx({
      id: 'jan_brad_bal',
      date: '2026-01-15',
      fiscalYear: 2026,
      fiscalMonth: 0,
      type: 'expense',
      source: 'bradesco',
      category: 'Internet',
      amount: 150,
      balanceAfter: 20000,
    }),
    makeTx({
      id: 'jan_card_rest',
      date: '2026-01-10',
      fiscalYear: 2026,
      fiscalMonth: 0,
      source: 'santander_card',
      category: 'Restaurante',
      amount: 800,
    }),
    makeTx({
      id: 'jan_card_merc',
      date: '2026-01-10',
      fiscalYear: 2026,
      fiscalMonth: 0,
      source: 'santander_card',
      category: 'Mercado',
      amount: 300,
    }),
    makeTx({
      id: 'jan_card_refund',
      date: '2026-01-11',
      fiscalYear: 2026,
      fiscalMonth: 0,
      type: 'income',
      source: 'santander_card',
      category: 'Restaurante',
      amount: 100,
    }),
    makeTx({
      id: 'jan_ignored',
      date: '2026-01-14',
      fiscalYear: 2026,
      fiscalMonth: 0,
      source: 'bradesco',
      category: 'Fatura cartão',
      amount: 1000,
      isIgnored: true,
    }),
  ];

  it('ordena períodos disponíveis e retorna o mês mais recente', () => {
    const periods = getAvailablePeriods(sampleTransactions);
    expect(periods).toEqual([
      { year: 2025, month: 9 },
      { year: 2025, month: 10 },
      { year: 2025, month: 11 },
      { year: 2026, month: 0 },
    ]);
    expect(getLatestPeriod(sampleTransactions)).toEqual({ year: 2026, month: 0 });
  });

  it('calcula Saldo Real, Fatura líquida, Renda Disponível corrigida e 12 meses 2025→2026', () => {
    const stats = computeDashboardStats({
      transactions: sampleTransactions,
      settings: SETTINGS,
      year: 2026,
      month: 0,
      scope: 'card',
    });

    // Saldo Real Jan/2026 = Bradesco 20000 + Santander 3500
    expect(stats.realBalance).toBe(23500);
    expect(stats.bradescoBalance).toBe(20000);
    expect(stats.santanderBalance).toBe(3500);
    expect(stats.balanceAsOfDate).toBe('2026-01-15');

    // Fatura líquida = 800 + 300 - 100 = 1000
    expect(stats.cardInvoiceTotal).toBe(1000);

    // Média 3m anteriores (Out/Nov/Dez 2025): Receita = 10000, Fixo = (2000+2500+3000)/3 = 2500
    expect(stats.predictedIncome).toBe(10000);
    expect(stats.avgFixedCost).toBe(2500);
    // Fórmula corrigida: (10000 - 2500) / 10000 = 75%
    expect(stats.disposableAmount).toBe(7500);
    expect(stats.disposableRate).toBe(75);

    // Raízes do Consumo possui 12 pontos cruzando 2025 -> 2026
    expect(stats.consumptionRoots12m.labels).toHaveLength(12);
    expect(stats.consumptionRoots12m.labels[0]).toBe('Fev/25');
    expect(stats.consumptionRoots12m.labels[11]).toBe('Jan/26');
    expect(stats.consumptionRoots12m.totals[11]).toBe(1100);
  });

  it('calcula Pareto 80/20, Clima Diário dominante e alternância de escopo card vs all', () => {
    const cardStats = computeDashboardStats({
      transactions: sampleTransactions,
      settings: SETTINGS,
      year: 2026,
      month: 0,
      scope: 'card',
    });

    // Restaurante (800) / 1100 = 72.7% (<80%), então entra Mercado (300) também
    expect(cardStats.pareto.items.map((i) => i.category)).toEqual(['Restaurante', 'Mercado']);
    // Média 3m Restaurante = (400 + 600 + 500) / 3 = 500 -> 800 > 500 (isOverLimit)
    expect(cardStats.pareto.items[0].avgLimit3m).toBe(500);
    expect(cardStats.pareto.items[0].isOverLimit).toBe(true);

    // Clima diário dia 10: Restaurante 800 > Mercado 300
    const day10 = cardStats.dailyHeatmap.find((d) => d.day === 10)!;
    expect(day10.total).toBe(1100);
    expect(day10.topCategory).toBe('Restaurante');
    expect(day10.transactions).toHaveLength(2);

    // Escopo 'all' inclui Internet (150) do Bradesco e ignora Fatura cartão (1000)
    const allStats = computeDashboardStats({
      transactions: sampleTransactions,
      settings: SETTINGS,
      year: 2026,
      month: 0,
      scope: 'all',
    });
    expect(allStats.pareto.grandTotal).toBe(1250);
    expect(allStats.consumptionRoots12m.totals[11]).toBe(1250);
  });

  it('usa o saldo conhecido até o mês selecionado ao navegar para o passado', () => {
    const decStats = computeDashboardStats({
      transactions: sampleTransactions,
      settings: SETTINGS,
      year: 2025,
      month: 11,
      scope: 'all',
    });
    expect(decStats.realBalance).toBe(20000); // 18000 Bradesco + 2000 Santander em Dez/2025
  });
});
