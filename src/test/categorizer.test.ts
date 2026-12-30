import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/config/appConfig';
import {
  applyCategorization,
  buildLearnedMerchantMap,
  extractCounterparty,
  extractLearnableRules,
  extractMerchantSignature,
  findMatchingRule,
  matchesGenericNonLearnable,
  matchesOwnNameTransfer,
  shouldIgnoreTransaction,
} from '@/services/categorizer/categorizer';
import { DEFAULT_CATEGORY_RULES } from '@/services/categorizer/defaultRules';
import type { CategoryRule, ManualTransactionOverride, RawParsedTransaction } from '@/types/schemas';

describe('Categorizador Automático & Privacidade Dinâmica', () => {
  it('ignora Pix entre contas do próprio titular usando o nome do usuário logado', () => {
    expect(
      matchesOwnNameTransfer('PIX ENVIADO DES: ANA CLARA SOUZA 19/05', 'Ana Clara Souza'),
    ).toBe(true);
    expect(
      matchesOwnNameTransfer('PIX ENVIADO DES: ANA MARIA CLARA SOUZA 19/05', 'Ana Souza'),
    ).toBe(true);
    expect(
      matchesOwnNameTransfer('PIX ENVIADO DES: ANA CLARA OLIVEIRA 19/05', 'Ana Souza'),
    ).toBe(false);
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

  it('evita falsos positivos de palavras curtas (bar/tim), prioriza mercadolivre e ignora mesmatit', () => {
    const raw: RawParsedTransaction[] = [
      { id: 'c1', date: '2026-06-01', description: 'SUKIYA BARRA FUNDA', amount: 42, type: 'expense', source: 'santander_card' },
      { id: 'c2', date: '2026-06-02', description: 'BARE AUTO POSTO', amount: 120, type: 'expense', source: 'santander_card' },
      { id: 'c3', date: '2026-06-03', description: 'PIX ENVIADO FULANO BARBOSA', amount: 30, type: 'expense', source: 'santander_account' },
      { id: 'c4', date: '2026-06-04', description: 'EVENTIM COM BR', amount: 300, type: 'expense', source: 'santander_card' },
      { id: 'c5', date: '2026-06-05', description: 'MERCADOLIVRE*MERCADOLI', amount: 89, type: 'expense', source: 'santander_card' },
      { id: 'c6', date: '2026-06-06', description: 'PIX ENVIADO OUTRA INST-MESMATIT', amount: 150, type: 'expense', source: 'santander_account' },
    ];

    const result = applyCategorization(raw, DEFAULT_SETTINGS, DEFAULT_CATEGORY_RULES, {}, 'Ana Clara Souza');
    const byId = new Map(result.map((t) => [t.id, t]));

    expect(byId.get('c1')?.category).toBe('Restaurante');
    expect(byId.get('c2')?.category).toBe('Transporte');
    expect(byId.get('c3')?.category).toBe('Sem Categoria');
    expect(byId.get('c4')?.category).toBe('Ingresso');
    expect(byId.get('c5')?.category).toBe('Lojas');
    expect(byId.get('c6')?.isIgnored).toBe(true);
  });

  it('limpa prefixos bancários, datas, horários e CNPJs em extractMerchantSignature e extractCounterparty', () => {
    expect(extractMerchantSignature('Pix Qrcode Din Des: Loja Exemplo Eventos 30/04')).toBe('loja exemplo eventos');
    expect(extractMerchantSignature('Transfe Pix Des: Contato Modelo Ltda 16/05')).toBe('contato modelo ltda');
    expect(extractMerchantSignature('PIX ENVIADO DES: FORNECEDOR TESTE 23/05')).toBe('fornecedor teste');
    expect(extractMerchantSignature('PIX ENVIADO OUTRA INST-DIF TIT Nome Sobrenome Exemplo')).toBe('nome sobrenome exemplo');
    expect(extractMerchantSignature('COMPRA CARTAO MAESTRO 17/04 MERCADINHO EXEMPLO')).toBe('mercadinho exemplo');
    expect(extractMerchantSignature('COMPRA CARTAO DEB MC 04/08 PAG. Oficina Exemplo')).toBe('oficina exemplo');
    expect(extractMerchantSignature('TRANSF VALOR P/ CONTA DIF TITULAR PARA: 12.345.678/0001-99')).toBe('');
    expect(extractMerchantSignature('COMPRA CARTAO DEB MC 24/09 17:01')).toBe('');
    expect(extractMerchantSignature('SAQUE BANCO 24HS 07/08 11:17')).toBe('');
    expect(
      extractCounterparty({
        description: 'TRANSF VALOR P/CONTA DIF TITULAR FORNECEDOR EXEMPLO',
        type: 'expense',
        paymentMethod: 'ted_doc',
        source: 'santander_account',
      }),
    ).toEqual({ label: 'Destinatário', name: 'FORNECEDOR EXEMPLO' });
  });

  it('ignora regras apontando para Sem Categoria, bloqueia intermediários e isola receitas do aprendizado', () => {
    const rules: CategoryRule[] = [
      { id: 'bad', pattern: 'padaria', matchType: 'contains', category: 'Sem Categoria', priority: 100, enabled: true },
      { id: 'good', pattern: 'padaria', matchType: 'contains', category: 'Mercado', priority: 50, enabled: true },
    ];
    expect(findMatchingRule('PADARIA MODELO', rules)?.id).toBe('good');

    const raws: RawParsedTransaction[] = [
      { id: 'g1', date: '2026-01-10', description: 'PIX ENVIADO Pix Marketplace', amount: 44, type: 'expense', source: 'santander_account' },
      { id: 'g2', date: '2026-02-10', description: 'PIX ENVIADO Pix Marketplace', amount: 22, type: 'expense', source: 'santander_account' },
      { id: 'p1', date: '2026-01-11', description: 'PIX ENVIADO PAGSEGURO TECNOLOGIA LTDA', amount: 80, type: 'expense', source: 'santander_account' },
      { id: 'p2', date: '2026-02-11', description: 'PIX ENVIADO PAY2ALL INSTITUICAO DE PA', amount: 15, type: 'expense', source: 'santander_account' },
      { id: 'pl1', date: '2026-01-12', description: 'PIX ENVIADO PAGALEVE TECNOLOGIA FINAN', amount: 50, type: 'expense', source: 'santander_account' },
      { id: 'pl2', date: '2026-02-12', description: 'PIX ENVIADO PAGALEVE TECNOLOGIA FINAN', amount: 50, type: 'expense', source: 'santander_account' },
      { id: 's1', date: '2026-01-13', description: 'SAQUE TERMINAL EXEMPLO', amount: 50, type: 'expense', source: 'santander_account' },
      { id: 's2', date: '2026-02-13', description: 'SAQUE TERMINAL EXEMPLO', amount: 50, type: 'expense', source: 'santander_account' },
      { id: 'e1', date: '2026-01-14', description: 'PIX ENVIADO CONTATO AMIGO EXEMPLO', amount: 30, type: 'expense', source: 'santander_account' },
      { id: 'r1', date: '2026-02-14', description: 'PIX RECEBIDO CONTATO AMIGO EXEMPLO', amount: 30, type: 'income', source: 'santander_account' },
    ];
    const overrides: Record<string, ManualTransactionOverride> = {
      g1: { category: 'Eletrônicos', updatedAt: '2026-02-15T10:00:00Z' },
      p1: { category: 'Eletrônicos', updatedAt: '2026-02-15T10:00:00Z' },
      pl1: { category: 'Streaming', updatedAt: '2026-02-15T10:00:00Z' },
      s1: { category: 'Lazer', updatedAt: '2026-02-15T10:00:00Z' },
      e1: { category: 'Lazer', updatedAt: '2026-02-15T10:00:00Z' },
    };

    expect(matchesGenericNonLearnable('PIX ENVIADO Pix Marketplace')).toBe(true);
    expect(matchesGenericNonLearnable('PIX ENVIADO PAGSEGURO TECNOLOGIA LTDA')).toBe(true);
    expect(matchesGenericNonLearnable('PIX ENVIADO PAY2ALL INSTITUICAO DE PA')).toBe(true);
    expect(matchesGenericNonLearnable('PIX ENVIADO PAGALEVE TECNOLOGIA FINAN')).toBe(true);
    expect(matchesGenericNonLearnable('SAQUE TERMINAL EXEMPLO')).toBe(true);

    const learnedMap = buildLearnedMerchantMap(raws, overrides);
    expect(learnedMap.has('pix marketplace')).toBe(false);
    expect(learnedMap.has('pagseguro tecnologia ltda')).toBe(false);
    expect(learnedMap.has('pagaleve tecnologia finan')).toBe(false);

    const learnable = extractLearnableRules(raws, [], overrides);
    expect(learnable.some((c) => c.pattern.includes('pagaleve'))).toBe(false);

    const result = applyCategorization(raws, DEFAULT_SETTINGS, [], overrides);
    const byId = new Map(result.map((t) => [t.id, t]));
    expect(byId.get('g2')?.category).toBe('Sem Categoria');
    expect(byId.get('pl2')?.category).toBe('Sem Categoria');
    expect(byId.get('s2')?.category).toBe('Sem Categoria');
    expect(byId.get('r1')?.category).toBe('Receita');
    expect(byId.get('r1')?.categorySource).toBe('fallback');
  });

  it('aplica as novas regras genéricas de v0.13.1 sem falso positivo em sobrenomes (inti vs quintino)', () => {
    const raw: RawParsedTransaction[] = [
      { id: 'n1', date: '2026-07-01', description: 'REMUNERACAO CONTAMAX CDB DI', amount: 12, type: 'income', source: 'santander_account' },
      { id: 'n2', date: '2026-07-02', description: 'RENT.INY.FACIL', amount: 0.4, type: 'income', source: 'bradesco' },
      { id: 'n3', date: '2026-07-03', description: '99 99 POP', amount: 19, type: 'expense', source: 'santander_card' },
      { id: 'n4', date: '2026-07-04', description: 'AUTOBAN', amount: 12.8, type: 'expense', source: 'santander_card' },
      { id: 'n5', date: '2026-07-05', description: 'GOL LINHAS AEREAS', amount: 350, type: 'expense', source: 'santander_card' },
      { id: 'n6', date: '2026-07-06', description: 'TICKETMAIS', amount: 55, type: 'expense', source: 'santander_card' },
      { id: 'n7', date: '2026-07-07', description: 'PIX ENVIADO INTI EVENTOS', amount: 180, type: 'expense', source: 'santander_account' },
      { id: 'n8', date: '2026-07-08', description: 'PIX ENVIADO FULANA QUINTINO', amount: 45, type: 'expense', source: 'santander_account' },
      { id: 'n9', date: '2026-07-09', description: 'TABACARIA EXEMPLO', amount: 30, type: 'expense', source: 'santander_card' },
    ];

    const result = applyCategorization(raw, DEFAULT_SETTINGS, DEFAULT_CATEGORY_RULES, {});
    const byId = new Map(result.map((t) => [t.id, t]));

    expect(byId.get('n1')?.category).toBe('Investimento');
    expect(byId.get('n2')?.category).toBe('Investimento');
    expect(byId.get('n3')?.category).toBe('Transporte');
    expect(byId.get('n4')?.category).toBe('Sem Parar');
    expect(byId.get('n5')?.category).toBe('Lazer');
    expect(byId.get('n6')?.category).toBe('Ingresso');
    expect(byId.get('n7')?.category).toBe('Ingresso');
    expect(byId.get('n8')?.category).toBe('Sem Categoria');
    expect(byId.get('n9')?.category).toBe('Lazer');
  });
});
