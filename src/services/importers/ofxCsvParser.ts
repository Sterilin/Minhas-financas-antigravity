import { defaultSourceForAccount } from '@/services/accounts/accountRegistry';
import type { ParsedPdfResult } from '@/services/pdf';
import {
  buildDeterministicTxId,
  formatBillingMonth,
  normalizeSpaces,
  round2,
  stripDiacritics,
} from '@/services/pdf/pdfUtils';
import type {
  FinancialAccount,
  RawParsedTransaction,
  TransactionInstallment,
  TransactionType,
} from '@/types/schemas';

export type StatementFileType = 'pdf' | 'ofx' | 'csv' | 'unknown';

export function detectStatementFileType(
  fileName: string,
  mimeType = '',
): StatementFileType {
  const lowerName = fileName.toLowerCase().trim();
  const lowerMime = mimeType.toLowerCase().trim();

  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) return 'pdf';
  if (lowerName.endsWith('.ofx') || lowerName.endsWith('.qfx') || lowerMime.includes('ofx')) {
    return 'ofx';
  }
  if (lowerName.endsWith('.csv') || lowerMime === 'text/csv' || lowerMime === 'application/csv') {
    return 'csv';
  }
  return 'unknown';
}

function extractInstallment(description: string): TransactionInstallment | undefined {
  const match = description.match(/(?:parc(?:ela)?\.?\s*)?(\d{1,2})\s*\/\s*(\d{1,2})\b/i);
  if (!match) return undefined;
  const current = Number(match[1]);
  const total = Number(match[2]);
  if (total < 2 || total > 60 || current < 1 || current > total) return undefined;
  // Evita confundir datas DD/MM no meio da descrição com parcela (ex.: "10/05")
  if (total === 12 && current > 12) return undefined;
  const hasExplicitKeyword = /parc/i.test(match[0]);
  if (!hasExplicitKeyword && current > 24) return undefined;
  return { current, total };
}

function parseFlexibleNumber(raw: string): number {
  const cleaned = raw
    .replace(/[R$\s\u00a0"]/g, '')
    .trim();
  if (!cleaned) return NaN;

  const isNeg =
    cleaned.startsWith('-') ||
    cleaned.endsWith('-') ||
    (cleaned.startsWith('(') && cleaned.endsWith(')'));
  const body = cleaned.replace(/[()+-]/g, '');
  if (!body) return NaN;

  let normalized = body;
  const lastComma = body.lastIndexOf(',');
  const lastDot = body.lastIndexOf('.');

  if (lastComma > lastDot) {
    // Formato brasileiro: 1.234,56
    normalized = body.replace(/\./g, '').replace(',', '.');
  } else if (lastDot > lastComma && lastComma !== -1) {
    // Formato americano: 1,234.56
    normalized = body.replace(/,/g, '');
  }

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) return NaN;
  return isNeg ? -parsed : parsed;
}

function parseFlexibleDate(raw: string): string | null {
  const clean = raw.replace(/"/g, '').trim();
  if (!clean) return null;

  // ISO YYYY-MM-DD (ou com hora)
  const iso = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }

  // OFX YYYYMMDD...
  const compact = clean.match(/^(\d{4})(\d{2})(\d{2})/);
  if (compact) {
    return `${compact[1]}-${compact[2]}-${compact[3]}`;
  }

  // BR DD/MM/YYYY ou DD/MM/YY
  const br = clean.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (br) {
    const day = br[1].padStart(2, '0');
    const month = br[2].padStart(2, '0');
    let year = Number(br[3]);
    if (year < 100) year += 2000;
    return `${year}-${month}-${day}`;
  }

  return null;
}

function getTagValue(block: string, tagName: string): string | undefined {
  const xmlRegex = new RegExp(`<${tagName}>\\s*([^<]+?)\\s*</${tagName}>`, 'i');
  const xmlMatch = block.match(xmlRegex);
  if (xmlMatch?.[1]) return xmlMatch[1].trim();

  const sgmlRegex = new RegExp(`<${tagName}>([^\\r\\n<]+)`, 'i');
  const sgmlMatch = block.match(sgmlRegex);
  if (sgmlMatch?.[1]) return sgmlMatch[1].trim();

  return undefined;
}

function buildResultFromTxs(
  account: FinancialAccount,
  txs: RawParsedTransaction[],
  origin: 'ofx' | 'csv',
  closingBalance?: number,
): ParsedPdfResult {
  const source = defaultSourceForAccount(account);
  if (txs.length === 0) {
    const now = new Date();
    return {
      source,
      referenceYear: now.getFullYear(),
      referenceMonth: now.getMonth(),
      billingMonth: formatBillingMonth(now.getFullYear(), now.getMonth()),
      closingBalance,
      checksum: {
        matched: false,
        parsedCredits: 0,
        parsedDebits: 0,
        notes: `Nenhuma transação encontrada no arquivo ${origin.toUpperCase()}.`,
      },
      transactions: [],
      warnings: [],
    };
  }

  const sortedByDate = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  const lastTx = sortedByDate[sortedByDate.length - 1];
  const [ry, rm] = lastTx.date.split('-').map(Number);
  const referenceYear = ry;
  const referenceMonth = rm - 1;
  const billingMonth = formatBillingMonth(referenceYear, referenceMonth);

  // Atribui saldo final no último lançamento de conta corrente/investimento se houver
  if (
    closingBalance !== undefined &&
    account.kind !== 'credit_card' &&
    lastTx.balanceAfter === undefined
  ) {
    lastTx.balanceAfter = round2(closingBalance);
  }

  const parsedCredits = round2(
    txs.filter((t) => t.type === 'income').reduce((acc, t) => acc + t.amount, 0),
  );
  const parsedDebits = round2(
    txs.filter((t) => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0),
  );

  return {
    source,
    referenceYear,
    referenceMonth,
    billingMonth,
    closingBalance: closingBalance !== undefined ? round2(closingBalance) : undefined,
    checksum: {
      matched: true,
      parsedCredits,
      parsedDebits,
      parsedBalance: closingBalance !== undefined ? round2(closingBalance) : undefined,
      parsedTotal: account.kind === 'credit_card' ? round2(Math.max(0, parsedDebits - parsedCredits)) : undefined,
      notes: `Importado via ${origin.toUpperCase()} (${txs.length} registros).`,
    },
    transactions: txs.map((tx) => ({
      ...tx,
      billingMonth: tx.billingMonth ?? billingMonth,
    })),
    warnings: [],
  };
}

/**
 * Leitor genérico OFX (SGML 1.x e XML 2.x) compatível com Nubank, Itaú, Inter,
 * C6, BTG, Banco do Brasil, Caixa e outros bancos.
 */
export function parseOfxText(rawText: string, account: FinancialAccount): ParsedPdfResult {
  const source = defaultSourceForAccount(account);
  const isCard = account.kind === 'credit_card';

  const cleanText = rawText.replace(/^\uFEFF/, '');
  const ledgerMatch = cleanText.match(/<LEDGERBAL>[\s\S]*?<BALAMT>([^\r\n<]+)/i);
  const closingBalanceRaw = ledgerMatch?.[1] ? parseFlexibleNumber(ledgerMatch[1]) : NaN;
  const closingBalance = Number.isFinite(closingBalanceRaw) ? round2(closingBalanceRaw) : undefined;

  const blocks = cleanText.match(/<STMTTRN>[\s\S]*?(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|$)/gi) ?? [];
  const occCounter = new Map<string, number>();
  const txs: RawParsedTransaction[] = [];

  blocks.forEach((block, idx) => {
    const dtRaw = getTagValue(block, 'DTPOSTED');
    const amtRaw = getTagValue(block, 'TRNAMT');
    if (!dtRaw || !amtRaw) return;

    const dateIso = parseFlexibleDate(dtRaw);
    const numAmt = parseFlexibleNumber(amtRaw);
    if (!dateIso || !Number.isFinite(numAmt) || numAmt === 0) return;

    const memo = getTagValue(block, 'MEMO') ?? '';
    const name = getTagValue(block, 'NAME') ?? '';
    const description = normalizeSpaces(memo || name || 'Lançamento OFX');
    const trnType = (getTagValue(block, 'TRNTYPE') ?? '').toUpperCase();

    const type: TransactionType =
      numAmt > 0 || trnType === 'CREDIT' || trnType === 'DEP' ? 'income' : 'expense';
    const amount = round2(Math.abs(numAmt));
    const dupKey = `${dateIso}|${description}|${amount}|${type}`;
    const occurrenceIndex = occCounter.get(dupKey) ?? 0;
    occCounter.set(dupKey, occurrenceIndex + 1);

    const tx: RawParsedTransaction = {
      id: buildDeterministicTxId(account.id, dateIso, description, amount, type, occurrenceIndex),
      date: dateIso,
      description,
      amount,
      type,
      source,
      accountId: account.id,
      origin: 'ofx',
      occurrenceIndex,
      sequence: idx + 1,
      cardLast4: isCard ? account.cardLast4 : undefined,
      installment: isCard ? extractInstallment(description) : undefined,
    };

    txs.push(tx);
  });

  return buildResultFromTxs(account, txs, 'ofx', closingBalance);
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function normHeader(h: string): string {
  return stripDiacritics(h)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Leitor genérico CSV (UTF-8 com ou sem BOM, `;` ou `,`, cabeçalhos PT-BR/EN)
 * com suporte a faturas de cartão estilo Nubank/Inter (valores positivos = gasto).
 */
export function parseCsvText(rawText: string, account: FinancialAccount): ParsedPdfResult {
  const source = defaultSourceForAccount(account);
  const isCard = account.kind === 'credit_card';

  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return buildResultFromTxs(account, [], 'csv');
  }

  const headerLine = lines[0];
  const semiCount = (headerLine.match(/;/g) ?? []).length;
  const commaCount = (headerLine.match(/,/g) ?? []).length;
  const delimiter = semiCount >= commaCount ? ';' : ',';

  const headers = splitCsvLine(headerLine, delimiter).map(normHeader);
  const findCol = (candidates: string[]): number =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const dateCol = findCol(['data lancamento', 'data da compra', 'data', 'date', 'dt']);
  const descCol = findCol([
    'descricao',
    'historico',
    'estabelecimento',
    'lancamento',
    'title',
    'titulo',
    'memo',
  ]);
  const amountCol = findCol(['valor', 'amount', 'value']);
  const creditCol = findCol(['credito', 'entrada', 'credit']);
  const debitCol = findCol(['debito', 'saida', 'debit']);
  const balanceCol = findCol(['saldo', 'balance']);
  const instCol = findCol(['parcela', 'installment']);

  if (dateCol === -1 || descCol === -1 || (amountCol === -1 && creditCol === -1 && debitCol === -1)) {
    throw new Error(
      'Cabeçalho CSV não reconhecido. Inclua ao menos colunas de Data, Descrição e Valor.',
    );
  }

  interface ParsedCsvRow {
    dateIso: string;
    description: string;
    singleAmt: number | null;
    creditAmt: number;
    debitAmt: number;
    balanceAfter?: number;
    installment?: TransactionInstallment;
    sequence: number;
  }

  const rows: ParsedCsvRow[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delimiter);
    const dateIso = parseFlexibleDate(cols[dateCol] ?? '');
    if (!dateIso) continue;

    const description = normalizeSpaces((cols[descCol] ?? '').replace(/^"|"$/g, '')) || 'Lançamento CSV';
    const balanceRaw = balanceCol !== -1 ? parseFlexibleNumber(cols[balanceCol] ?? '') : NaN;
    const balanceAfter = Number.isFinite(balanceRaw) ? round2(balanceRaw) : undefined;

    const instRaw = instCol !== -1 ? (cols[instCol] ?? '') : '';
    const installment = isCard
      ? extractInstallment(instRaw) ?? extractInstallment(description)
      : undefined;

    if (amountCol !== -1) {
      const amt = parseFlexibleNumber(cols[amountCol] ?? '');
      if (!Number.isFinite(amt) || amt === 0) continue;
      rows.push({
        dateIso,
        description,
        singleAmt: amt,
        creditAmt: 0,
        debitAmt: 0,
        balanceAfter,
        installment,
        sequence: i,
      });
    } else {
      const cVal = creditCol !== -1 ? parseFlexibleNumber(cols[creditCol] ?? '') : NaN;
      const dVal = debitCol !== -1 ? parseFlexibleNumber(cols[debitCol] ?? '') : NaN;
      const creditAmt = Number.isFinite(cVal) && Math.abs(cVal) > 0 ? Math.abs(cVal) : 0;
      const debitAmt = Number.isFinite(dVal) && Math.abs(dVal) > 0 ? Math.abs(dVal) : 0;
      if (creditAmt === 0 && debitAmt === 0) continue;
      rows.push({
        dateIso,
        description,
        singleAmt: null,
        creditAmt,
        debitAmt,
        balanceAfter,
        installment,
        sequence: i,
      });
    }
  }

  // Convenção de cartão CSV (ex.: Nubank/Inter): maioria dos valores positivos indica gasto
  const singleRows = rows.filter((r) => r.singleAmt !== null);
  const positiveCount = singleRows.filter((r) => (r.singleAmt ?? 0) > 0).length;
  const cardUsesPositiveAsExpense =
    isCard && singleRows.length > 0 && positiveCount / singleRows.length > 0.5;

  const occCounter = new Map<string, number>();
  const txs: RawParsedTransaction[] = [];

  for (const row of rows) {
    let type: TransactionType;
    let amount: number;

    if (row.singleAmt !== null) {
      if (cardUsesPositiveAsExpense) {
        type = row.singleAmt > 0 ? 'expense' : 'income';
      } else {
        type = row.singleAmt > 0 ? 'income' : 'expense';
      }
      amount = round2(Math.abs(row.singleAmt));
    } else if (row.creditAmt > 0) {
      type = 'income';
      amount = round2(row.creditAmt);
    } else {
      type = 'expense';
      amount = round2(row.debitAmt);
    }

    const dupKey = `${row.dateIso}|${row.description}|${amount}|${type}`;
    const occurrenceIndex = occCounter.get(dupKey) ?? 0;
    occCounter.set(dupKey, occurrenceIndex + 1);

    txs.push({
      id: buildDeterministicTxId(
        account.id,
        row.dateIso,
        row.description,
        amount,
        type,
        occurrenceIndex,
      ),
      date: row.dateIso,
      description: row.description,
      amount,
      balanceAfter: isCard ? undefined : row.balanceAfter,
      type,
      source,
      accountId: account.id,
      origin: 'csv',
      occurrenceIndex,
      sequence: row.sequence,
      cardLast4: isCard ? account.cardLast4 : undefined,
      installment: row.installment,
    });
  }

  const lastWithBal = [...txs].reverse().find((t) => t.balanceAfter !== undefined);
  return buildResultFromTxs(account, txs, 'csv', lastWithBal?.balanceAfter);
}
