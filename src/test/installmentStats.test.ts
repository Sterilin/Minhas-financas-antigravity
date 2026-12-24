import { describe, expect, it } from 'vitest';
import { computeInstallmentsSummary } from '@/services/analytics/installmentStats';
import type { Transaction } from '@/types/schemas';

function makeCardTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: `tx_${Math.random().toString(36).slice(2, 9)}`,
    date: '2026-08-05',
    fiscalYear: 2026,
    fiscalMonth: 7,
    billingMonth: '2026-08',
    description: 'LOJA EXEMPLO',
    amount: 100,
    type: 'expense',
    source: 'santander_card',
    category: 'Lojas',
    categorySource: 'rule',
    isIgnored: false,
    origin: 'pdf',
    ...overrides,
  };
}

describe('computeInstallmentsSummary', () => {
  it('agrupa parcelas recorrentes, tolera ±1¢ e mantém compras iguais simultâneas separadas', () => {
    const txs: Transaction[] = [
      // Plano A: Notebook (1/4, 2/4 com ajuste de 1¢) → ativo em 2026-08
      makeCardTx({
        id: 'nb_1',
        billingMonth: '2026-07',
        date: '2026-06-20',
        description: 'LOJA TECH 01/04',
        amount: 250.01,
        installment: { current: 1, total: 4 },
        cardLast4: '4953',
      }),
      makeCardTx({
        id: 'nb_2',
        billingMonth: '2026-08',
        date: '2026-07-20',
        description: 'LOJA TECH 02/04',
        amount: 250.0,
        installment: { current: 2, total: 4 },
        cardLast4: '4953',
      }),
      // Duas compras IDÊNTICAS simultâneas no mesmo mês (não devem se fundir!)
      makeCardTx({
        id: 'dup_a',
        billingMonth: '2026-08',
        date: '2026-07-22',
        description: 'LIVRARIA EXEMPLO',
        amount: 60.0,
        installment: { current: 1, total: 3 },
      }),
      makeCardTx({
        id: 'dup_b',
        billingMonth: '2026-08',
        date: '2026-07-22',
        description: 'LIVRARIA EXEMPLO',
        amount: 60.0,
        installment: { current: 1, total: 3 },
      }),
    ];

    const summary = computeInstallmentsSummary(txs);
    expect(summary.referenceMonth).toBe('2026-08');
    expect(summary.activeCount).toBe(3); // Notebook + 2 livrarias separadas

    const notebook = summary.activePlans.find((p) => p.normalizedMerchant === 'LOJA TECH')!;
    expect(notebook.paidInstallments).toBe(2);
    expect(notebook.remainingInstallments).toBe(2);
    expect(notebook.occurrences).toHaveLength(2);
    expect(notebook.remainingAmount).toBe(500);
    expect(notebook.lastInstallmentMonth).toBe('2026-10');
    expect(notebook.freeUpMonth).toBe('2026-11');
  });

  it('separa compras distintas no mesmo estabelecimento e marca planos expirados como quitados', () => {
    const txs: Transaction[] = [
      // Compra antiga já quitada (1/2 em Jan/2026, termina em Fev/2026, ref é Ago/2026)
      makeCardTx({
        id: 'old_plan',
        billingMonth: '2026-01',
        fiscalYear: 2026,
        fiscalMonth: 0,
        date: '2025-12-20',
        description: 'MAGAZINE EXEMPLO',
        amount: 150,
        installment: { current: 1, total: 2 },
      }),
      // Compra nova ativa no mesmo estabelecimento (1/3 em Ago/2026)
      makeCardTx({
        id: 'new_plan',
        billingMonth: '2026-08',
        date: '2026-07-20',
        description: 'MAGAZINE EXEMPLO',
        amount: 150,
        installment: { current: 1, total: 3 },
      }),
    ];

    const summary = computeInstallmentsSummary(txs);
    expect(summary.activeCount).toBe(1);
    expect(summary.completedCount).toBe(1);
    expect(summary.completedPlans[0].remainingInstallments).toBe(0);
    expect(summary.completedPlans[0].status).toBe('completed');
    expect(summary.activePlans[0].remainingInstallments).toBe(2);
  });

  it('projeta escalonamento mensal futuro e identifica a primeira liberação do orçamento', () => {
    const txs: Transaction[] = [
      // Termina em Ago/2026 (2/2 na fatura atual) → libera R$ 200 em Set/2026!
      makeCardTx({
        id: 'fin_now',
        billingMonth: '2026-08',
        description: 'CALCADO EXEMPLO',
        amount: 200,
        installment: { current: 2, total: 2 },
      }),
      // Termina em Out/2026 (1/3 na fatura atual) → libera R$ 300 em Nov/2026!
      makeCardTx({
        id: 'fin_oct',
        billingMonth: '2026-08',
        description: 'VIAGEM EXEMPLO',
        amount: 300,
        installment: { current: 1, total: 3 },
      }),
    ];

    const summary = computeInstallmentsSummary(txs);
    expect(summary.currentMonthCommitted).toBe(500);
    expect(summary.nextMonthCommitted).toBe(300);
    expect(summary.nextReleaseMonth).toBe('2026-09');
    expect(summary.nextReleaseLabel).toBe('Set/26');
    expect(summary.nextReleaseAmount).toBe(200);
    expect(summary.nextReleaseCount).toBe(1);

    // Timeline em Set/26 (300), Out/26 (300), Nov/26 (0)
    expect(summary.timeline[0].totalAmount).toBe(500);
    expect(summary.timeline[1].totalAmount).toBe(300);
    expect(summary.timeline[2].totalAmount).toBe(300);
    expect(summary.timeline[3].totalAmount).toBe(0);
  });
});
