import type { RawParsedTransaction, TransactionInstallment } from '@/types/schemas';
import {
  buildDeterministicTxId,
  formatBillingMonth,
  formatIsoDate,
  groupItemsIntoLines,
  isBrlAmountToken,
  normalizeSpaces,
  parseBrlNumber,
  round2,
  stripDiacritics,
} from './pdfUtils';
import type { ParsedPdfResult, PdfPageData, PdfTextItem } from './types';

interface CardSummary {
  dueYear: number;
  dueMonth0: number;
  expectedExpensesBr?: number;
  expectedExpensesFx?: number;
  expectedCredits?: number;
  expectedBalance?: number;
}

/**
 * Divide a página A4 de 2 colunas do Cartão Santander.
 * No layout real (595pt), a coluna esquerda termina perto de x=265 e a direita começa em x=296.
 */
function splitCardColumns(page: PdfPageData): [PdfTextItem[], PdfTextItem[]] {
  const splitX = page.width * 0.48;
  return [
    page.items.filter((it) => it.x < splitX),
    page.items.filter((it) => it.x >= splitX),
  ];
}

function extractCardSummary(pages: PdfPageData[]): CardSummary {
  let dueYear = new Date().getFullYear();
  let dueMonth0 = new Date().getMonth();
  let expectedExpensesBr: number | undefined;
  let expectedExpensesFx: number | undefined;
  let expectedCredits: number | undefined;
  let expectedBalance: number | undefined;

  const fullText = pages.map((p) => p.items.map((i) => i.str).join(' ')).join(' ');
  const dueMatch = fullText.match(/Vencimento\s+(\d{2})\/(\d{2})\/(\d{4})/i);
  if (dueMatch) {
    dueMonth0 = Number(dueMatch[2]) - 1;
    dueYear = Number(dueMatch[3]);
  }

  for (const page of pages) {
    const columns = splitCardColumns(page);
    for (const colItems of columns) {
      const lines = groupItemsIntoLines(colItems, 2.8);
      let inResumo = false;
      for (const line of lines) {
        const norm = stripDiacritics(line.text).toLowerCase();
        if (norm.includes('resumo da fatura')) {
          inResumo = true;
          continue;
        }
        if (!inResumo) continue;
        if (norm.includes('saldo total consolidado') || norm.includes('juros e custo efetivo')) {
          inResumo = false;
          continue;
        }

        const amounts = line.items.filter((it) => isBrlAmountToken(it.str));
        if (amounts.length === 0) continue;
        const valBrl = parseBrlNumber(amounts[0].str);
        if (norm.includes('total despesas/debitos no brasil')) {
          expectedExpensesBr = Math.abs(valBrl);
        } else if (norm.includes('total despesas/debitos no exterior')) {
          expectedExpensesFx = Math.abs(valBrl);
        } else if (norm.includes('total de creditos')) {
          expectedCredits = Math.abs(valBrl);
        } else if (norm.includes('saldo desta fatura')) {
          expectedBalance = valBrl;
          inResumo = false;
        }
      }
    }
  }

  return {
    dueYear,
    dueMonth0,
    expectedExpensesBr,
    expectedExpensesFx,
    expectedCredits,
    expectedBalance,
  };
}

function parseColumnTransactions(
  colItems: PdfTextItem[],
  summary: CardSummary,
  state: {
    activeSection: 'none' | 'payments' | 'installments' | 'expenses';
    cardLast4?: string;
    inDetail: boolean;
  },
  output: Array<{
    dateIso: string;
    description: string;
    amount: number;
    type: 'income' | 'expense';
    installment?: TransactionInstallment;
    cardLast4?: string;
    isPaymentSection: boolean;
  }>,
) {
  const lines = groupItemsIntoLines(colItems, 2.8);

  for (const line of lines) {
    const norm = stripDiacritics(line.text).toLowerCase();

    if (norm.includes('detalhamento da fatura')) {
      state.inDetail = true;
      continue;
    }

    if (!state.inDetail) continue;

    if (
      norm.includes('resumo da fatura') ||
      norm.includes('saldo total consolidado') ||
      norm.includes('juros e custo efetivo') ||
      norm.includes('central de atendimento') ||
      norm.includes('explore descontos de ate') ||
      norm.includes('declaracao anual de quitacao')
    ) {
      state.activeSection = 'none';
      if (norm.includes('resumo da fatura')) {
        break;
      }
      continue;
    }

    // Detecta troca de cartão (ex.: "5428 XXXX XXXX 4953")
    const cardMatch = line.text.match(/XXXX\s+XXXX\s+(\d{4})/i);
    if (cardMatch) {
      state.cardLast4 = cardMatch[1];
      state.activeSection = 'none';
      continue;
    }

    if (norm.startsWith('pagamento e demais creditos')) {
      state.activeSection = 'payments';
      continue;
    }
    if (norm === 'parcelamentos' || norm.startsWith('parcelamentos ')) {
      state.activeSection = 'installments';
      continue;
    }
    if (norm === 'despesas' || norm.startsWith('despesas no exterior') || norm.startsWith('despesas ')) {
      state.activeSection = 'expenses';
      continue;
    }
    if (
      norm.startsWith('valor total') ||
      (norm.includes('compra') && norm.includes('data') && norm.includes('parcela'))
    ) {
      continue;
    }

    if (state.activeSection === 'none') continue;

    // Procura a data DD/MM tanto isolada quanto colada no início da descrição (ex.: "17/12 APPLE COM/BILL")
    const dateItem = line.items.find((it) => /^\d{2}\/\d{2}(?:\s+|$)/.test(it.str));
    if (!dateItem) continue;

    const dateMatch = dateItem.str.match(/^(\d{2})\/(\d{2})(?:\s+(.*))?$/);
    if (!dateMatch) continue;

    const day = Number(dateMatch[1]);
    const month1 = Number(dateMatch[2]);
    if (day < 1 || day > 31 || month1 < 1 || month1 > 12) continue;

    const leadingDesc = (dateMatch[3] ?? '').trim();

    const moneyItems = line.items.filter(
      (it) => it !== dateItem && isBrlAmountToken(it.str) && it.x > dateItem.x + 20,
    );
    if (moneyItems.length === 0) continue;

    // Primeiro valor monetário é sempre R$ (segundo, quando existe em compras internacionais, é US$).
    const brlItem = moneyItems[0];
    const rawVal = parseBrlNumber(brlItem.str);
    if (!Number.isFinite(rawVal) || rawVal === 0) continue;

    // Procura parcela `02/03` como token separado ou no final do texto descritivo antes de R$
    let installment: TransactionInstallment | undefined;
    const installmentItem = line.items.find(
      (it) =>
        it !== dateItem &&
        !moneyItems.includes(it) &&
        /^\d{2}\/\d{2}$/.test(it.str) &&
        it.x > dateItem.x + 10 &&
        it.x < brlItem.x,
    );
    if (installmentItem) {
      const [cur, tot] = installmentItem.str.split('/').map(Number);
      if (cur >= 1 && tot >= cur) {
        installment = { current: cur, total: tot };
      }
    }

    const middleTokens = line.items
      .filter(
        (it) =>
          it !== dateItem &&
          it !== installmentItem &&
          !moneyItems.includes(it) &&
          it.x > dateItem.x &&
          it.x < brlItem.x,
      )
      .map((it) => it.str);

    let description = normalizeSpaces([leadingDesc, ...middleTokens].filter(Boolean).join(' '));

    // Caso a parcela tenha vindo colada na descrição (fallback)
    if (!installment) {
      const tailInst = description.match(/^(.*?)\s+(\d{2})\/(\d{2})$/);
      if (tailInst) {
        const cur = Number(tailInst[2]);
        const tot = Number(tailInst[3]);
        if (cur >= 1 && tot >= cur && tot <= 48) {
          installment = { current: cur, total: tot };
          description = tailInst[1].trim();
        }
      }
    }

    if (!description) {
      description = 'Compra Cartão Santander';
    }

    const txMonth0 = month1 - 1;
    // Virada de ano: compra de dez/2025 aparece na fatura com vencimento jan/2026
    const txYear = txMonth0 > summary.dueMonth0 + 1 ? summary.dueYear - 1 : summary.dueYear;
    const dateIso = formatIsoDate(txYear, txMonth0, day);

    const type: 'income' | 'expense' = rawVal < 0 ? 'income' : 'expense';

    const descNorm = stripDiacritics(description).toLowerCase();
    const isInvoicePayment =
      state.activeSection === 'payments' &&
      (descNorm.includes('pagamento de fatura') || descNorm.includes('pagto fatura'));

    output.push({
      dateIso,
      description,
      amount: round2(Math.abs(rawVal)),
      type,
      installment,
      cardLast4: state.cardLast4,
      isPaymentSection: isInvoicePayment,
    });
  }
}

export function parseSantanderCardPages(pages: PdfPageData[]): ParsedPdfResult {
  const warnings: string[] = [];
  const summary = extractCardSummary(pages);
  const billingMonth = formatBillingMonth(summary.dueYear, summary.dueMonth0);

  const state: {
    activeSection: 'none' | 'payments' | 'installments' | 'expenses';
    cardLast4?: string;
    inDetail: boolean;
  } = {
    activeSection: 'none',
    inDetail: false,
  };

  const rawRows: Array<{
    dateIso: string;
    description: string;
    amount: number;
    type: 'income' | 'expense';
    installment?: TransactionInstallment;
    cardLast4?: string;
    isPaymentSection: boolean;
  }> = [];

  for (const page of pages) {
    const pageText = stripDiacritics(page.items.map((i) => i.str).join(' ')).toLowerCase();
    if (!state.inDetail && !pageText.includes('detalhamento da fatura')) {
      continue;
    }

    const [leftItems, rightItems] = splitCardColumns(page);
    parseColumnTransactions(leftItems, summary, state, rawRows);
    parseColumnTransactions(rightItems, summary, state, rawRows);
  }

  const occurrenceMap = new Map<string, number>();
  const transactions: RawParsedTransaction[] = rawRows.map((row) => {
    const occKey = `${row.dateIso}|${row.description.toLowerCase()}|${row.amount.toFixed(2)}|${row.type}`;
    const occurrenceIndex = occurrenceMap.get(occKey) ?? 0;
    occurrenceMap.set(occKey, occurrenceIndex + 1);

    return {
      id: buildDeterministicTxId(
        'santander_card',
        row.dateIso,
        row.description,
        row.amount,
        row.type,
        occurrenceIndex,
      ),
      date: row.dateIso,
      billingMonth,
      description: row.description,
      amount: row.amount,
      type: row.type,
      source: 'santander_card',
      installment: row.installment,
      cardLast4: row.cardLast4,
      occurrenceIndex,
    };
  });

  const parsedExpenses = round2(
    transactions.filter((t) => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0),
  );
  const parsedCreditsAll = round2(
    transactions.filter((t) => t.type === 'income').reduce((acc, t) => acc + t.amount, 0),
  );
  const parsedNonPaymentCredits = round2(
    rawRows
      .filter((r) => r.type === 'income' && !r.isPaymentSection)
      .reduce((acc, r) => acc + r.amount, 0),
  );

  const expectedExpensesTotal =
    summary.expectedExpensesBr !== undefined
      ? round2(summary.expectedExpensesBr + (summary.expectedExpensesFx ?? 0))
      : undefined;

  const expectedTotal =
    expectedExpensesTotal !== undefined
      ? round2(expectedExpensesTotal - (summary.expectedCredits ?? 0))
      : summary.expectedBalance;

  const parsedNetTotal = round2(parsedExpenses - parsedNonPaymentCredits);

  const expenseMatched =
    expectedExpensesTotal === undefined ||
    Math.abs(parsedExpenses - expectedExpensesTotal) <= 0.02;
  const netMatched =
    summary.expectedBalance === undefined ||
    Math.abs(parsedNetTotal - summary.expectedBalance) <= 0.02 ||
    expenseMatched;

  if (!expenseMatched && expectedExpensesTotal !== undefined) {
    warnings.push(
      `Despesas divergentes: lido ${parsedExpenses.toFixed(2)} vs PDF ${expectedExpensesTotal.toFixed(2)}`,
    );
  }

  return {
    source: 'santander_card',
    referenceYear: summary.dueYear,
    referenceMonth: summary.dueMonth0,
    billingMonth,
    closingBalance: summary.expectedBalance ?? parsedNetTotal,
    transactions,
    checksum: {
      matched: expenseMatched && netMatched,
      expectedTotal: expectedTotal ?? summary.expectedBalance,
      parsedTotal: parsedExpenses,
      expectedDebits: expectedExpensesTotal,
      parsedDebits: parsedExpenses,
      expectedCredits: summary.expectedCredits,
      parsedCredits: parsedCreditsAll,
      expectedBalance: summary.expectedBalance,
      parsedBalance: parsedNetTotal,
      notes:
        warnings.length > 0
          ? warnings.join(' · ')
          : 'Total de despesas conferido com o Resumo da Fatura.',
    },
    warnings,
  };
}
