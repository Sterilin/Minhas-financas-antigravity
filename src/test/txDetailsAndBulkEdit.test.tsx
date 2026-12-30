import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CURRENT_PARSER_VERSION,
  DEFAULT_CATEGORY_DEFINITIONS,
  DEFAULT_CATEGORY_GROUPS,
  DEFAULT_SETTINGS,
} from '@/config/appConfig';
import {
  applyCategorization,
  buildLearnedMerchantMap,
  extractCounterparty,
  matchesNoAutoLearn,
} from '@/services/categorizer/categorizer';
import { parsePdfPages, type PdfPageData } from '@/services/pdf';
import { buildCachedFileRecord } from '@/services/sync/syncOrchestrator';
import type {
  CategoryRule,
  ManualTransactionOverride,
  RawParsedTransaction,
  Transaction,
  UserSettings,
} from '@/types/schemas';

const mockSettingsState = {
  settings: { ...DEFAULT_SETTINGS, noAutoLearnPatterns: [] as string[] } as UserSettings,
  addIgnorePattern: vi.fn(),
  removeIgnorePattern: vi.fn(),
  addNoAutoLearnPattern: vi.fn(),
  removeNoAutoLearnPattern: vi.fn(),
};

const mockFinanceState = {
  transactions: [] as Transaction[],
  categoryRules: [
    {
      id: 'rule-sample-uber',
      pattern: 'uber',
      matchType: 'contains',
      category: 'Transporte',
      priority: 90,
      enabled: true,
    },
  ] as CategoryRule[],
  manualOverrides: {} as Record<string, ManualTransactionOverride>,
  addCategoryRule: vi.fn(),
  setTransactionCategory: vi.fn(),
  setTransactionIgnored: vi.fn(),
  bulkSetTransactionCategory: vi.fn(),
  bulkSetTransactionIgnored: vi.fn(),
  restoreManualOverridesSnapshot: vi.fn(),
  setTransactionInvestmentFlow: vi.fn(),
};

vi.mock('@/state/SettingsContext', () => ({
  useSettings: () => ({
    settings: mockSettingsState.settings,
    resolvedTheme: 'light' as const,
    addIgnorePattern: mockSettingsState.addIgnorePattern,
    removeIgnorePattern: mockSettingsState.removeIgnorePattern,
    addNoAutoLearnPattern: mockSettingsState.addNoAutoLearnPattern,
    removeNoAutoLearnPattern: mockSettingsState.removeNoAutoLearnPattern,
  }),
}));

vi.mock('@/state/FinanceDataContext', () => ({
  useFinanceData: () => mockFinanceState,
}));

import { AccountTablesTab } from '@/features/data/AccountTablesTab';

describe('v0.13.0 — documentNumber, parserVersion, extractCounterparty & noAutoLearn', () => {
  it('extrai documentNumber (Docto.) nos PDFs Bradesco e Santander Conta mantendo checksum válido', () => {
    const bradPage: PdfPageData = {
      pageNumber: 1,
      width: 595,
      height: 842,
      items: [
        { str: 'Bradesco Celular', x: 180, y: 790, width: 100, height: 12 },
        { str: 'Movimentação entre: 01/04/2026 e 30/04/2026', x: 40, y: 740, width: 220, height: 10 },
        { str: 'Data', x: 40, y: 700, width: 24, height: 10 },
        { str: 'Histórico', x: 110, y: 700, width: 45, height: 10 },
        { str: 'Docto.', x: 300, y: 700, width: 32, height: 10 },
        { str: 'Crédito (R$)', x: 380, y: 700, width: 55, height: 10 },
        { str: 'Débito (R$)', x: 450, y: 700, width: 50, height: 10 },
        { str: 'Saldo (R$)', x: 515, y: 700, width: 50, height: 10 },
        { str: '31/03/2026', x: 40, y: 650, width: 48, height: 9 },
        { str: 'COD. LANC. 0', x: 110, y: 650, width: 70, height: 9 },
        { str: '0,00', x: 410, y: 650, width: 20, height: 9 },
        { str: '1.000,00', x: 525, y: 650, width: 35, height: 9 },
        { str: '05/04/2026', x: 40, y: 620, width: 48, height: 9 },
        { str: 'PIX ENVIADO', x: 110, y: 624, width: 65, height: 9 },
        { str: '0857388', x: 303, y: 620, width: 35, height: 9 },
        { str: '250,00', x: 468, y: 620, width: 28, height: 9 },
        { str: '750,00', x: 530, y: 620, width: 30, height: 9 },
        { str: 'DES: FORNECEDOR EXEMPLO 05/04', x: 110, y: 615, width: 130, height: 9 },
        { str: 'Total', x: 40, y: 580, width: 24, height: 9 },
        { str: '250,00', x: 468, y: 580, width: 28, height: 9 },
        { str: '750,00', x: 530, y: 580, width: 30, height: 9 },
      ],
    };

    const bradParsed = parsePdfPages([bradPage], 'bradesco');
    expect(bradParsed.transactions).toHaveLength(1);
    expect(bradParsed.transactions[0].documentNumber).toBe('0857388');
    expect(bradParsed.checksum.matched).toBe(true);

    const santPage: PdfPageData = {
      pageNumber: 1,
      width: 595,
      height: 842,
      items: [
        { str: 'EXTRATO CONSOLIDADO INTELIGENTE', x: 380, y: 800, width: 160, height: 10 },
        { str: 'Resumo - maio/2026', x: 40, y: 760, width: 110, height: 10 },
        { str: 'Saldo de Conta Corrente em 30/04', x: 40, y: 740, width: 150, height: 9 },
        { str: '500,00', x: 410, y: 740, width: 30, height: 9 },
        { str: 'Total de Créditos', x: 40, y: 724, width: 80, height: 9 },
        { str: '0,00', x: 410, y: 724, width: 20, height: 9 },
        { str: 'Total de Débitos', x: 40, y: 708, width: 80, height: 9 },
        { str: '120,00', x: 410, y: 708, width: 30, height: 9 },
        { str: 'Saldo de Conta Corrente em 31/05', x: 40, y: 692, width: 150, height: 9 },
        { str: '380,00', x: 410, y: 692, width: 30, height: 9 },
        { str: 'Data', x: 40, y: 642, width: 24, height: 9 },
        { str: 'Descrição', x: 75, y: 642, width: 45, height: 9 },
        { str: 'Nº Documento', x: 310, y: 642, width: 60, height: 9 },
        { str: 'Movimento (R$)', x: 405, y: 642, width: 65, height: 9 },
        { str: 'Saldo (R$)', x: 505, y: 642, width: 50, height: 9 },
        { str: 'SALDO EM 30/04', x: 75, y: 624, width: 80, height: 9 },
        { str: '500,00', x: 525, y: 624, width: 30, height: 9 },
        { str: '04/05', x: 40, y: 606, width: 24, height: 9 },
        { str: 'PIX ENVIADO LOJA EXEMPLO', x: 75, y: 606, width: 120, height: 9 },
        { str: 'DOC-9988', x: 315, y: 606, width: 40, height: 9 },
        { str: '120,00-', x: 435, y: 606, width: 35, height: 9 },
        { str: '380,00', x: 525, y: 606, width: 30, height: 9 },
        { str: 'SALDO EM 31/05', x: 75, y: 588, width: 80, height: 9 },
        { str: '380,00', x: 525, y: 588, width: 30, height: 9 },
      ],
    };

    const santParsed = parsePdfPages([santPage], 'santander_account');
    expect(santParsed.transactions).toHaveLength(1);
    expect(santParsed.transactions[0].documentNumber).toBe('DOC-9988');
    expect(santParsed.checksum.matched).toBe(true);

    const cached = buildCachedFileRecord(
      {
        fileId: 'f1',
        fileName: 'extrato.pdf',
        folderId: 'folder1',
        source: 'bradesco',
        origin: 'pdf',
        modifiedTime: '2026-04-30T10:00:00Z',
      },
      bradParsed,
    );
    expect(cached.parserVersion).toBe(CURRENT_PARSER_VERSION);

    const legacyCached = buildCachedFileRecord(
      {
        fileId: 'f2',
        fileName: 'legacy',
        folderId: 'folder2',
        source: 'bradesco',
        origin: 'legacy_sheet',
        modifiedTime: '2026-04-30T10:00:00Z',
      },
      bradParsed,
    );
    expect(legacyCached.parserVersion).toBeUndefined();
  });

  it('extractCounterparty destaca destinatário, remetente e estabelecimento', () => {
    expect(
      extractCounterparty({
        description: 'PIX ENVIADO DES: CONTATO EXEMPLO 21/09',
        type: 'expense',
        paymentMethod: 'pix',
        source: 'bradesco',
      }),
    ).toEqual({ label: 'Enviado para', name: 'CONTATO EXEMPLO' });

    expect(
      extractCounterparty({
        description: 'PIX RECEBIDO REM: CLIENTE EXEMPLO 10/08',
        type: 'income',
        paymentMethod: 'pix',
        source: 'bradesco',
      }),
    ).toEqual({ label: 'Recebido de', name: 'CLIENTE EXEMPLO' });

    expect(
      extractCounterparty({
        description: 'PIX ENVIADO Loja Modelo Ltda',
        type: 'expense',
        paymentMethod: 'pix',
        source: 'santander_account',
      }),
    ).toEqual({ label: 'Enviado para', name: 'Loja Modelo Ltda' });

    expect(
      extractCounterparty({
        description: 'IFD*RESTAURANTE EXEMPLO',
        type: 'expense',
        paymentMethod: 'card',
        source: 'santander_card',
      }),
    ).toEqual({ label: 'Estabelecimento', name: 'RESTAURANTE EXEMPLO' });
  });

  it('bloqueia propagação de aprendizado automático para nomes em noAutoLearnPatterns', () => {
    const raws: RawParsedTransaction[] = [
      { id: 'm1', date: '2026-05-10', description: 'PIX ENVIADO CONTATO MULTICATEGORIA', amount: 60, type: 'expense', source: 'santander_account' },
      { id: 'm2', date: '2026-08-10', description: 'PIX ENVIADO CONTATO MULTICATEGORIA', amount: 300, type: 'expense', source: 'santander_account' },
      { id: 'k1', date: '2026-05-11', description: 'PADARIA DO BAIRRO EXEMPLO', amount: 25, type: 'expense', source: 'santander_card' },
      { id: 'k2', date: '2026-08-11', description: 'PADARIA DO BAIRRO EXEMPLO', amount: 32, type: 'expense', source: 'santander_card' },
    ];
    const overrides: Record<string, ManualTransactionOverride> = {
      m1: { category: 'Lazer', updatedAt: '2026-08-12T10:00:00Z' },
      k1: { category: 'Mercado', updatedAt: '2026-08-12T10:00:00Z' },
    };
    const settings: UserSettings = {
      ...DEFAULT_SETTINGS,
      noAutoLearnPatterns: ['contato multicategoria'],
    };

    expect(matchesNoAutoLearn('PIX ENVIADO CONTATO MULTICATEGORIA', settings.noAutoLearnPatterns)).toBe(true);
    const learnedMap = buildLearnedMerchantMap(raws, overrides, settings.noAutoLearnPatterns);
    expect(learnedMap.has('contato multicategoria')).toBe(false);
    expect(learnedMap.get('padaria do bairro exemplo')).toBe('Mercado');

    const txs = applyCategorization(raws, settings, [], overrides);
    const byId = new Map(txs.map((t) => [t.id, t]));
    expect(byId.get('m1')?.category).toBe('Lazer');
    expect(byId.get('m1')?.categorySource).toBe('manual');
    expect(byId.get('m2')?.category).toBe('Sem Categoria');
    expect(byId.get('m2')?.categorySource).toBe('fallback');
    expect(byId.get('k2')?.category).toBe('Mercado');
    expect(byId.get('k2')?.categorySource).toBe('learned');
  });
});

describe('AccountTablesTab — Modal de Detalhes e Edição em Lote', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSettingsState.settings = {
      ...DEFAULT_SETTINGS,
      categoryGroups: DEFAULT_CATEGORY_GROUPS,
      categoryDefinitions: DEFAULT_CATEGORY_DEFINITIONS,
      noAutoLearnPatterns: [],
    };
    mockFinanceState.manualOverrides = {};
    mockFinanceState.transactions = [
      {
        id: 't1',
        date: '2026-09-21',
        fiscalYear: 2026,
        fiscalMonth: 8,
        description: 'PIX ENVIADO DES: CONTATO EXEMPLO 21/09',
        documentNumber: '1234567',
        amount: 300,
        balanceAfter: 1500,
        type: 'expense',
        source: 'bradesco',
        accountId: 'bradesco',
        category: 'Sem Categoria',
        categorySource: 'fallback',
        paymentMethod: 'pix',
        origin: 'pdf',
        sourceFileName: 'Banco-Brad-set-26.pdf',
        isIgnored: false,
      },
      {
        id: 't2',
        date: '2026-09-18',
        fiscalYear: 2026,
        fiscalMonth: 8,
        description: 'UBER *TRIP EXEMPLO',
        amount: 32.5,
        type: 'expense',
        source: 'santander_card',
        accountId: 'santander_card',
        category: 'Transporte',
        categorySource: 'rule',
        paymentMethod: 'card',
        origin: 'pdf',
        sourceFileName: 'Cartao-sant-set-26.pdf',
        isIgnored: false,
      },
      {
        id: 't3',
        date: '2026-09-15',
        fiscalYear: 2026,
        fiscalMonth: 8,
        description: 'CAFE EXEMPLO LTDA',
        amount: 18,
        type: 'expense',
        source: 'santander_card',
        accountId: 'santander_card',
        category: 'Sem Categoria',
        categorySource: 'fallback',
        paymentMethod: 'card',
        origin: 'pdf',
        sourceFileName: 'Cartao-sant-set-26.pdf',
        isIgnored: false,
      },
    ];
  });

  it('abre o modal ao clicar na linha com destinatário, documento e regra, e permite editar categoria', () => {
    render(<AccountTablesTab />);

    fireEvent.click(screen.getByText('PIX ENVIADO DES: CONTATO EXEMPLO 21/09'));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Enviado para')).toBeInTheDocument();
    expect(within(dialog).getByText('CONTATO EXEMPLO')).toBeInTheDocument();
    expect(within(dialog).getByText('1234567')).toBeInTheDocument();
    expect(within(dialog).getByText('Banco-Brad-set-26.pdf')).toBeInTheDocument();

    const modalSelect = within(dialog).getByRole('combobox', {
      name: 'Categoria de PIX ENVIADO DES: CONTATO EXEMPLO 21/09',
    });
    fireEvent.click(modalSelect);
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Lazer' }));
    expect(mockFinanceState.setTransactionCategory).toHaveBeenCalledWith('t1', 'Lazer');

    // Fecha e testa exibição da regra que classificou t2
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar detalhes da transação' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('UBER *TRIP EXEMPLO'));
    expect(within(screen.getByRole('dialog')).getByText('Regra automática: "uber"')).toBeInTheDocument();
  });

  it('suporta Shift+clique, barra flutuante em lote, limpeza da seleção e Desfazer', () => {
    let applyImpl: (ids: string[], cat: string) => void = () => {};
    let restoreImpl: (snap: Record<string, ManualTransactionOverride | undefined>) => void = () => {};
    const bulkSpy = vi.fn((ids: string[], cat: string) => applyImpl(ids, cat));
    const restoreSpy = vi.fn((snap: Record<string, ManualTransactionOverride | undefined>) => restoreImpl(snap));
    mockFinanceState.bulkSetTransactionCategory = bulkSpy;
    mockFinanceState.restoreManualOverridesSnapshot = restoreSpy;

    function StatefulWrapper() {
      const [overrides, setOverrides] = useState<Record<string, ManualTransactionOverride>>({});
      mockFinanceState.manualOverrides = overrides;
      applyImpl = (ids: string[], cat: string) => {
        setOverrides((prev) => {
          const next = { ...prev };
          for (const id of ids) next[id] = { ...next[id], category: cat, updatedAt: '2026-12-29T10:00:00Z' };
          return next;
        });
      };
      restoreImpl = (snap: Record<string, ManualTransactionOverride | undefined>) => {
        setOverrides((prev) => {
          const next = { ...prev };
          for (const [k, v] of Object.entries(snap)) {
            if (v === undefined) delete next[k];
            else next[k] = v;
          }
          return next;
        });
      };
      return <AccountTablesTab />;
    }

    render(<StatefulWrapper />);

    const cb1 = screen.getByRole('checkbox', { name: 'Selecionar PIX ENVIADO DES: CONTATO EXEMPLO 21/09' });
    const cb3 = screen.getByRole('checkbox', { name: 'Selecionar CAFE EXEMPLO LTDA' });

    fireEvent.click(cb1);
    fireEvent.click(cb3, { shiftKey: true });

    const toolbar = screen.getByRole('toolbar', { name: 'Ações em lote para transações selecionadas' });
    expect(within(toolbar).getByText('3 selecionadas')).toBeInTheDocument();

    fireEvent.click(within(toolbar).getByRole('combobox', { name: 'Categoria para aplicar em lote' }));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Lazer' }));
    fireEvent.click(within(toolbar).getByRole('button', { name: 'Aplicar categoria' }));

    expect(bulkSpy).toHaveBeenCalledWith(['t1', 't2', 't3'], 'Lazer');
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(screen.getByText('3 transação(ões) atualizada(s) para "Lazer".')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(restoreSpy).toHaveBeenCalledWith({
      t1: undefined,
      t2: undefined,
      t3: undefined,
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('desabilita Memorizar regra em Sem Categoria e permite Sempre ignorar este padrão em transação ignorada', () => {
    mockFinanceState.transactions = [
      {
        ...mockFinanceState.transactions[0],
        id: 't-ign',
        description: 'PIX ENVIADO DES: TRANSFERENCIA REPETIDA EXEMPLO 10/09',
        category: 'Sem Categoria',
        categorySource: 'fallback',
        isIgnored: true,
      },
    ];

    render(<AccountTablesTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Ignorados' }));
    fireEvent.click(
      screen.getByText('PIX ENVIADO DES: TRANSFERENCIA REPETIDA EXEMPLO 10/09'),
    );

    const dialog = screen.getByRole('dialog');
    const ruleBtn = within(dialog).getByRole('button', { name: 'Memorizar regra' });
    expect(ruleBtn).toBeDisabled();

    const alwaysIgnoreBtn = within(dialog).getByRole('button', {
      name: 'Sempre ignorar este padrão',
    });
    fireEvent.click(alwaysIgnoreBtn);
    expect(mockSettingsState.addIgnorePattern).toHaveBeenCalledWith(
      'transferencia repetida exemplo',
    );
  });
});
