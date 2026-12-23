import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/config/appConfig';
import {
  applyCategorization,
  matchesOwnNameTransfer,
  shouldIgnoreTransaction,
} from '@/services/categorizer/categorizer';
import { DEFAULT_CATEGORY_RULES } from '@/services/categorizer/defaultRules';
import type { RawParsedTransaction } from '@/types/schemas';

describe('Categorizador Automático & Privacidade Dinâmica', () => {
  it('ignora Pix entre contas do próprio titular usando o nome do usuário logado', () => {
    expect(
      matchesOwnNameTransfer('PIX ENVIADO DES: ANA CLARA SOUZA 19/05', 'Ana Clara Souza'),
    ).toBe(true);
    expect(
      matchesOwnNameTransfer('PIX ENVIADO DES: MERCADO CENTRAL', 'Ana Clara Souza'),
    ).toBe(false);
    expect(
      shouldIgnoreTransaction(
        'PAGAMENTO DE FATURA-INTERNET',
        DEFAULT_SETTINGS.ignorePatterns,
        'Ana Clara Souza',
      ),
    ).toBe(true);
  });

  it('aplica prioridade de regras e preserva ajustes manuais acima das regras', () => {
    const raw: RawParsedTransaction[] = [
      {
        id: 'tx-1',
        date: '2026-05-10',
        billingMonth: '2026-05',
        description: 'UBER *TRIP HELP U',
        amount: 25.5,
        type: 'expense',
        source: 'santander_card',
      },
      {
        id: 'tx-2',
        date: '2026-05-11',
        billingMonth: '2026-05',
        description: 'ESTABELECIMENTO EXEMPLO',
        amount: 50,
        type: 'expense',
        source: 'santander_card',
      },
    ];

    const result = applyCategorization(
      raw,
      DEFAULT_SETTINGS,
      DEFAULT_CATEGORY_RULES,
      {
        'tx-2': { category: 'Lazer', isIgnored: false, updatedAt: '2026-05-12T10:00:00Z' },
      },
      'Ana Clara Souza',
    );

    const uber = result.find((t) => t.id === 'tx-1');
    const manual = result.find((t) => t.id === 'tx-2');

    expect(uber?.category).toBe('Transporte');
    expect(uber?.categorySource).toBe('rule');
    expect(manual?.category).toBe('Lazer');
    expect(manual?.categorySource).toBe('manual');
  });
});
