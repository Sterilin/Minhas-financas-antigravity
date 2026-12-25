import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  extractDriveFolderId,
  mergeAccounts,
  resolveTransactionAccountId,
  sanitizeAccount,
  sanitizeCardLast4,
} from '@/services/accounts/accountRegistry';
import { computeDashboardStats } from '@/services/analytics/dashboardStats';
import { computeFiscalMonthXray } from '@/services/analytics/dataXrayStats';
import { computeRunwayStats } from '@/services/analytics/goalStats';
import { computeInstallmentsSummary } from '@/services/analytics/installmentStats';
import { computeReportSummary, buildAllYearsFilter } from '@/services/analytics/reportStats';
import { compareOfficialBalances } from '@/services/audit/auditRules';
import {
  applyBackupToState,
  buildSafeBackupExport,
  validateAndParseBackupJson,
} from '@/services/backup/backupService';
import { parseCsvText, parseOfxText } from '@/services/importers/ofxCsvParser';
import type {
  CachedParsedFile,
  FinancialAccount,
  Transaction,
  UserSettings,
} from '@/types/schemas';

const NUBANK_CARD: FinancialAccount = {
  id: 'acc_nubank_card',
  name: 'Cartão Nubank',
  institution: 'Nubank',
  kind: 'credit_card',
  parser: 'ofx_csv_generic',
  includeInRealBalance: false,
  cardLast4: '9911',
  archived: false,
  colorToken: 'warning',
};

const ITAU_INVEST: FinancialAccount = {
  id: 'acc_itau_inv',
  name: 'Itaú Reserva',
  institution: 'Itaú',
  kind: 'investment',
  parser: 'ofx_csv_generic',
  includeInRealBalance: true,
  archived: false,
  colorToken: 'warning',
};

const SANT_CARD_2: FinancialAccount = {
  id: 'acc_sant_card_2',
  name: 'Cartão Santander Extra',
  institution: 'Santander',
  kind: 'credit_card',
  parser: 'santander_card_pdf',
  includeInRealBalance: false,
  cardLast4: '8120',
  archived: false,
  colorToken: 'neutral',
};

describe('accountRegistry (Contas & Cartões)', () => {
  it('extrai ID de pasta do Drive a partir de link completo ou ID puro', () => {
    expect(
      extractDriveFolderId('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUv?usp=sharing'),
    ).toBe('1AbCdEfGhIjKlMnOpQrStUv');
    expect(extractDriveFolderId('https://drive.google.com/open?id=1ZzYyXxWwVvUuTtSs')).toBe(
      '1ZzYyXxWwVvUuTtSs',
    );
    expect(extractDriveFolderId('1hjBt6u1lI8TiZzrzW0xyk4c0baBriYVo')).toBe(
      '1hjBt6u1lI8TiZzrzW0xyk4c0baBriYVo',
    );
    expect(extractDriveFolderId('inválido!')).toBe('');
  });

  it('rejeita estritamente números completos de cartão e CVV em sanitizeCardLast4', () => {
    expect(sanitizeCardLast4('4953')).toBe('4953');
    expect(sanitizeCardLast4(' 8120 ')).toBe('8120');
    expect(sanitizeCardLast4('4111222233334953')).toBeUndefined();
    expect(sanitizeCardLast4('123')).toBeUndefined();
    expect(sanitizeCardLast4('12ab')).toBeUndefined();

    const clean = sanitizeAccount({
      id: 'c1',
      name: 'Teste',
      institution: 'Banco',
      kind: 'credit_card',
      parser: 'ofx_csv_generic',
      includeInRealBalance: true, // cartão nunca entra no saldo real
      cardLast4: '4111222233334953',
      archived: false,
    });
    expect(clean?.includeInRealBalance).toBe(false);
    expect(clean?.cardLast4).toBeUndefined();
  });

  it('separa múltiplos cartões da mesma pasta/PDF pelos 4 últimos dígitos', () => {
    const settings: UserSettings = {
      ...DEFAULT_SETTINGS,
      accounts: [...ensureAccountsFromSettings(DEFAULT_SETTINGS), SANT_CARD_2],
    };
    const accounts = ensureAccountsFromSettings(settings);

    const id1 = resolveTransactionAccountId(
      { source: 'santander_card', accountId: 'santander_card', cardLast4: '8120' },
      accounts,
    );
    const id2 = resolveTransactionAccountId(
      { source: 'santander_card', accountId: 'santander_card', cardLast4: '4953' },
      accounts,
    );
    expect(id1).toBe('acc_sant_card_2');
    expect(id2).toBe('santander_card');
  });

  it('mescla contas concorrentes de dois dispositivos mantendo o updatedAt mais recente', () => {
    const local = [
      { ...ITAU_INVEST, name: 'Itaú Antigo', updatedAt: '2026-12-20T10:00:00Z' },
    ];
    const remote = [
      { ...ITAU_INVEST, name: 'Itaú Novo', updatedAt: '2026-12-22T10:00:00Z' },
      { ...NUBANK_CARD, updatedAt: '2026-12-21T10:00:00Z' },
    ];
    const merged = mergeAccounts(local, remote);
    expect(merged).toHaveLength(2);
    expect(merged.find((a) => a.id === 'acc_itau_inv')?.name).toBe('Itaú Novo');
    expect(merged.find((a) => a.id === 'acc_nubank_card')?.name).toBe('Cartão Nubank');
  });
});

describe('ofxCsvParser (Bancos Novos)', () => {
  it('lê OFX 1.x SGML com saldo final LEDGERBAL', () => {
    const sampleOfx = `
OFXHEADER:100
<OFX>
  <BANKMSGSRSV1><STMTTRNRS><STMTRS>
    <BANKTRANLIST>
      <STMTTRN>
        <TRNTYPE>CREDIT
        <DTPOSTED>20261001120000
        <TRNAMT>5000.00
        <MEMO>RENDIMENTO MENSAL
      </STMTTRN>
      <STMTTRN>
        <TRNTYPE>DEBIT
        <DTPOSTED>20261012120000
        <TRNAMT>-150.50
        <MEMO>SUPERMERCADO XYZ
      </STMTTRN>
    </BANKTRANLIST>
    <LEDGERBAL><BALAMT>24849.50</BALAMT></LEDGERBAL>
  </STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

    const parsed = parseOfxText(sampleOfx, ITAU_INVEST);
    expect(parsed.source).toBe('generic_account');
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.closingBalance).toBe(24849.5);
    expect(parsed.transactions[0].type).toBe('income');
    expect(parsed.transactions[1].type).toBe('expense');
    expect(parsed.transactions[1].accountId).toBe('acc_itau_inv');
    expect(parsed.transactions[1].origin).toBe('ofx');
  });

  it('lê CSV brasileiro (;) com BOM e CSV de cartão estilo Nubank (positivos = gasto)', () => {
    const accountCsv = '\uFEFFData;Descrição;Valor;Saldo\n10/10/2026;Depósito;1.200,50;5.000,00\n12/10/2026;Conta Luz;-180,25;4.819,75';
    const parsedAcc = parseCsvText(accountCsv, ITAU_INVEST);
    expect(parsedAcc.transactions).toHaveLength(2);
    expect(parsedAcc.transactions[0].type).toBe('income');
    expect(parsedAcc.transactions[0].amount).toBe(1200.5);
    expect(parsedAcc.transactions[1].type).toBe('expense');
    expect(parsedAcc.closingBalance).toBe(4819.75);

    const cardCsv = 'date,title,amount\n2026-10-05,Restaurante Central,120.40\n2026-10-08,Loja Tech 02/10,300.00\n2026-10-09,Estorno Loja,-50.00';
    const parsedCard = parseCsvText(cardCsv, NUBANK_CARD);
    expect(parsedCard.source).toBe('generic_card');
    expect(parsedCard.transactions).toHaveLength(3);
    expect(parsedCard.transactions[0].type).toBe('expense');
    expect(parsedCard.transactions[1].installment).toEqual({ current: 2, total: 10 });
    expect(parsedCard.transactions[1].cardLast4).toBe('9911');
    expect(parsedCard.transactions[2].type).toBe('income');
  });
});

describe('backupService (Exportação/Importação JSON Segura)', () => {
  it('exporta sem allowedEmail, sem tokens/segredos e sem transações brutas', () => {
    const exported = buildSafeBackupExport({
      settings: {
        ...DEFAULT_SETTINGS,
        allowedEmail: 'dono@exemplo.com',
        accounts: [...ensureAccountsFromSettings(DEFAULT_SETTINGS), NUBANK_CARD],
      },
      categoryRules: [
        { id: 'r1', pattern: 'uber', matchType: 'contains', category: 'Transporte', priority: 90, enabled: true },
      ],
      manualOverrides: {
        tx1: { category: 'Lazer', updatedAt: '2026-12-20T10:00:00Z' },
      },
      goals: [
        { id: 'g1', title: 'Reserva', targetAmount: 10000, currentAmount: 2000, priority: 'alta' },
      ],
    });

    const json = JSON.stringify(exported);
    expect(json).not.toContain('allowedEmail');
    expect(json).not.toContain('dono@exemplo.com');
    expect(json).not.toContain('transactions');
    expect(exported.settings.accounts.some((a) => a.id === 'acc_nubank_card')).toBe(true);
  });

  it('valida, descarta chaves sensíveis/extratos e nunca sobrescreve allowedEmail local', () => {
    const malicious = JSON.stringify({
      schemaVersion: '1.0.0',
      appVersion: '0.7.0',
      accessToken: 'SHOULD_BE_STRIPPED',
      transactions: [{ id: 'fake', amount: 999 }],
      settings: {
        allowedEmail: 'invasor@evil.com',
        fiscalStartDay: 18,
        accounts: [
          {
            ...NUBANK_CARD,
            cpf: '00000000000',
            cardLast4: '4111222233339911',
          },
        ],
      },
      categoryRules: [],
      manualOverrides: {},
      goals: [],
    });

    const parsed = validateAndParseBackupJson(malicious);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.preview.warnings.length).toBeGreaterThanOrEqual(2);
    const nubankSanitized = parsed.preview.payload.settings.accounts.find(
      (a) => a.id === 'acc_nubank_card',
    );
    expect(nubankSanitized?.cardLast4).toBeUndefined();

    const currentSettings: UserSettings = {
      ...DEFAULT_SETTINGS,
      allowedEmail: 'titular@exemplo.com',
    };
    const merged = applyBackupToState(
      { settings: currentSettings, categoryRules: [], manualOverrides: {}, goals: [] },
      parsed.preview.payload,
      'replace',
    );
    expect(merged.settings.allowedEmail).toBe('titular@exemplo.com');
    expect(merged.settings.fiscalStartDay).toBe(18);
  });
});

describe('Integração Multi-Contas (Resumo, Relatórios, Runway, Parcelas, Raio-X e Auditoria)', () => {
  it('soma saldo de 3ª conta de investimento e filtra parcelas por cartão', () => {
    const settings: UserSettings = {
      ...DEFAULT_SETTINGS,
      accounts: [
        ...ensureAccountsFromSettings(DEFAULT_SETTINGS),
        ITAU_INVEST,
        SANT_CARD_2,
      ],
    };
    const accounts = ensureAccountsFromSettings(settings);

    const txs: Transaction[] = [
      {
        id: 't_brad',
        date: '2026-10-10',
        fiscalYear: 2026,
        fiscalMonth: 9,
        description: 'Salário',
        amount: 4000,
        balanceAfter: 10000,
        type: 'income',
        source: 'bradesco',
        accountId: 'bradesco',
        category: 'Salário',
        categorySource: 'rule',
        isIgnored: false,
      },
      {
        id: 't_sant',
        date: '2026-10-11',
        fiscalYear: 2026,
        fiscalMonth: 9,
        description: 'Aluguel',
        amount: 1000,
        balanceAfter: 2000,
        type: 'expense',
        source: 'santander_account',
        accountId: 'santander_account',
        category: 'Aluguel',
        categorySource: 'rule',
        isIgnored: false,
      },
      {
        id: 't_itau',
        date: '2026-10-12',
        fiscalYear: 2026,
        fiscalMonth: 9,
        description: 'Aporte Reserva',
        amount: 500,
        balanceAfter: 8000,
        type: 'income',
        source: 'generic_account',
        accountId: 'acc_itau_inv',
        category: 'Investimento',
        categorySource: 'manual',
        isIgnored: false,
      },
      {
        id: 't_card1',
        date: '2026-10-05',
        billingMonth: '2026-10',
        fiscalYear: 2026,
        fiscalMonth: 9,
        description: 'Notebook',
        amount: 300,
        type: 'expense',
        source: 'santander_card',
        accountId: 'santander_card',
        category: 'Lojas',
        categorySource: 'rule',
        isIgnored: false,
        installment: { current: 2, total: 10 },
      },
      {
        id: 't_card2',
        date: '2026-10-06',
        billingMonth: '2026-10',
        fiscalYear: 2026,
        fiscalMonth: 9,
        description: 'Viagem',
        amount: 200,
        type: 'expense',
        source: 'santander_card',
        accountId: 'acc_sant_card_2',
        cardLast4: '8120',
        category: 'Lazer',
        categorySource: 'rule',
        isIgnored: false,
        installment: { current: 1, total: 5 },
      },
      {
        id: 't_ign',
        date: '2026-10-07',
        fiscalYear: 2026,
        fiscalMonth: 9,
        description: 'Pagamento fatura',
        amount: 500,
        type: 'expense',
        source: 'bradesco',
        accountId: 'bradesco',
        category: 'Transferência',
        categorySource: 'rule',
        isIgnored: true,
      },
    ];

    const dash = computeDashboardStats({
      transactions: txs,
      settings,
      year: 2026,
      month: 9,
      scope: 'all',
    });
    expect(dash.realBalance).toBe(20000); // 10000 + 2000 + 8000
    expect(dash.accountBalances).toHaveLength(3);
    expect(dash.cardInvoiceTotal).toBe(500);
    expect(dash.cardInvoices).toHaveLength(2);

    const report = computeReportSummary(txs, buildAllYearsFilter([2026]), accounts);
    expect(report.endingBalance).toBe(20000);
    expect(report.endingBalancesByAccount).toHaveLength(3);

    const runway = computeRunwayStats(txs, settings, 'lifestyle');
    expect(runway.realBalance).toBe(20000);

    const instAll = computeInstallmentsSummary(txs, accounts, 'all');
    expect(instAll.availableCards).toHaveLength(2);
    expect(instAll.activeCount).toBe(2);

    const instCard2 = computeInstallmentsSummary(txs, accounts, 'acc_sant_card_2');
    expect(instCard2.activeCount).toBe(1);
    expect(instCard2.activePlans[0].merchant).toBe('Viagem');

    const xray = computeFiscalMonthXray({ transactions: txs, settings, year: 2026, month: 9 });
    expect(xray.realBalance).toBe(20000);
    expect(xray.totalIncome).toBe(4500);
    expect(xray.totalExpenses).toBe(1500);
    expect(xray.ignoredOrQuarantined).toHaveLength(1);

    const files: CachedParsedFile[] = [
      {
        fileId: 'f_itau',
        fileName: 'itau.ofx',
        folderId: 'd',
        source: 'generic_account',
        accountId: 'acc_itau_inv',
        origin: 'ofx',
        modifiedTime: '2026-10-30T00:00:00Z',
        referenceYear: 2026,
        referenceMonth: 9,
        billingMonth: '2026-10',
        closingBalance: 8000,
        checksum: { matched: true, parsedCredits: 500, parsedDebits: 0 },
        transactions: [],
        parsedAt: '2026-10-30T00:00:00Z',
      },
    ];
    const auditRows = compareOfficialBalances(files, accounts);
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0].accountName).toBe('Itaú Reserva');
  });
});
