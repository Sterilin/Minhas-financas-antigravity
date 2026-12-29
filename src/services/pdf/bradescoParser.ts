import type { RawParsedTransaction } from '@/types/schemas';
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

function extractPeriod(fullText: string): { year: number; month: number } {
  const match = fullText.match(
    /Movimenta[çc][ãa]o\s+entre:\s*(\d{2})\/(\d{2})\/(\d{4})\s*e\s*(\d{2})\/(\d{2})\/(\d{4})/i,
  );
  if (match) {
    return {
      year: Number(match[6]),
      month: Number(match[5]) - 1,
    };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

interface BradescoColumns {
  creditRightX: number;
  debitRightX: number;
  balanceRightX: number;
  histStartX: number;
  doctoStartX: number;
}

function detectColumns(items: PdfTextItem[]): BradescoColumns | null {
  const creditItem = items.find((i) => /cr[ée]dito/i.test(i.str));
  const debitItem = items.find((i) => /d[ée]bito/i.test(i.str));
  const balanceItem = items.find((i) => /^saldo/i.test(i.str));
  const histItem = items.find((i) => /hist[óo]rico/i.test(i.str));
  const doctoItem = items.find((i) => /docto/i.test(i.str));

  if (!creditItem || !debitItem || !balanceItem) return null;

  return {
    creditRightX: creditItem.x + creditItem.width,
    debitRightX: debitItem.x + debitItem.width,
    balanceRightX: balanceItem.x + balanceItem.width,
    histStartX: histItem ? histItem.x : 100,
    doctoStartX: doctoItem ? doctoItem.x : 290,
  };
}

function classifyColumn(item: PdfTextItem, cols: BradescoColumns): 'credit' | 'debit' | 'balance' {
  const rightX = item.x + item.width;
  const centerX = item.x + item.width / 2;
  const dCredit = Math.min(Math.abs(rightX - cols.creditRightX), Math.abs(centerX - (cols.creditRightX - 18)));
  const dDebit = Math.min(Math.abs(rightX - cols.debitRightX), Math.abs(centerX - (cols.debitRightX - 18)));
  const dBalance = Math.min(Math.abs(rightX - cols.balanceRightX), Math.abs(centerX - (cols.balanceRightX - 18)));

  if (dCredit <= dDebit && dCredit <= dBalance) return 'credit';
  if (dDebit <= dCredit && dDebit <= dBalance) return 'debit';
  return 'balance';
}

export function parseBradescoPages(pages: PdfPageData[]): ParsedPdfResult {
  const warnings: string[] = [];
  const fullText = pages.map((p) => p.items.map((i) => i.str).join(' ')).join(' ');
  const period = extractPeriod(fullText);
  const billingMonth = formatBillingMonth(period.year, period.month);

  let openingBalance: number | undefined;
  let closingBalance: number | undefined;
  let expectedCredits: number | undefined;
  let expectedDebits: number | undefined;
  let expectedBalance: number | undefined;

  const rawRows: Array<{
    dateIso: string;
    description: string;
    documentNumber?: string;
    amount: number;
    type: 'income' | 'expense';
    balanceAfter?: number;
  }> = [];

  let currentDateIso = formatIsoDate(period.year, period.month, 1);
  let lastDescBuffer: string[] = [];
  let lastRowY: number | null = null;
  let lastRowPage = -1;
  let runningBalance: number | undefined;
  let reachedTotal = false;
  let globalCols: BradescoColumns | null = null;

  for (const page of pages) {
    if (reachedTotal) break;
    const lines = groupItemsIntoLines(page.items, 3.0);
    let inTable = false;

    for (const line of lines) {
      const norm = stripDiacritics(line.text).toLowerCase();

      if (norm.includes('extrato inexistente')) {
        break;
      }

      if (!inTable && norm.includes('historico') && norm.includes('credito') && norm.includes('debito')) {
        inTable = true;
        globalCols = detectColumns(line.items) ?? globalCols;
        continue;
      }

      if (!inTable || !globalCols) continue;

      if (/^total\b/i.test(norm)) {
        const amounts = line.items.filter((it) => isBrlAmountToken(it.str));
        for (const amtItem of amounts) {
          const val = parseBrlNumber(amtItem.str);
          const col = classifyColumn(amtItem, globalCols);
          if (col === 'credit') expectedCredits = Math.abs(val);
          else if (col === 'debit') expectedDebits = Math.abs(val);
          else expectedBalance = val;
        }
        reachedTotal = true;
        break;
      }

      // Ignora rodapés/cabeçalhos repetidos
      if (norm.startsWith('folha:') || norm.startsWith('bradesco celular') || norm.startsWith('extrato de:')) {
        continue;
      }

      // Checa data no começo da linha
      const dateItem = line.items.find((it) => /^\d{2}\/\d{2}\/\d{4}$/.test(it.str) && it.x < globalCols!.histStartX - 5);
      if (dateItem) {
        const [d, m, y] = dateItem.str.split('/').map(Number);
        currentDateIso = formatIsoDate(y, m - 1, d);
      }

      const amountItems = line.items.filter(
        (it) => isBrlAmountToken(it.str) && it.x > globalCols!.doctoStartX + 20,
      );

      // Coleta pedaços de texto da descrição (entre Histórico e Docto)
      const descTokens = line.items
        .filter((it) => {
          if (dateItem && it === dateItem) return false;
          if (amountItems.includes(it)) return false;
          return it.x >= globalCols!.histStartX - 10 && it.x < globalCols!.doctoStartX - 4;
        })
        .map((it) => it.str);
      const descPart = normalizeSpaces(descTokens.join(' '));

      if (amountItems.length === 0) {
        if (descPart) {
          // Sublinha imediatamente abaixo do lançamento anterior (ex.: DES: ... / BCO:237 ...)
          if (
            !dateItem &&
            rawRows.length > 0 &&
            lastRowPage === page.pageNumber &&
            lastRowY !== null &&
            lastRowY - line.y > 0 &&
            lastRowY - line.y <= 10 &&
            lastDescBuffer.length === 0
          ) {
            const prev = rawRows[rawRows.length - 1];
            prev.description = normalizeSpaces(`${prev.description} ${descPart}`);
            continue;
          }
          lastDescBuffer.push(descPart);
        }
        continue;
      }

      const firstAmountX = Math.min(...amountItems.map((a) => a.x));
      const docTokens = line.items
        .filter((it) => {
          if (dateItem && it === dateItem) return false;
          if (amountItems.includes(it)) return false;
          return it.x >= globalCols!.doctoStartX - 10 && it.x < firstAmountX - 4;
        })
        .map((it) => it.str);
      const documentNumber = normalizeSpaces(docTokens.join(' ')) || undefined;

      const fullDesc = normalizeSpaces([...lastDescBuffer, descPart].filter(Boolean).join(' '));
      lastDescBuffer = [];

      let creditVal: number | undefined;
      let debitVal: number | undefined;
      let rowBalance: number | undefined;

      for (const amtItem of amountItems) {
        const val = parseBrlNumber(amtItem.str);
        const col = classifyColumn(amtItem, globalCols);
        if (col === 'credit') creditVal = Math.abs(val);
        else if (col === 'debit') debitVal = Math.abs(val);
        else rowBalance = val;
      }

      // Ignora linha de saldo anterior (`COD. LANC. 0`) mas guarda o saldo inicial
      if (/cod\.?\s*lanc\.?\s*0\b/i.test(fullDesc)) {
        if (rowBalance !== undefined) {
          openingBalance = rowBalance;
          runningBalance = rowBalance;
        }
        lastRowY = null;
        continue;
      }

      // Caso o valor esteja em posição ambígua, usa delta de saldo como desempate
      let type: 'income' | 'expense' | null = null;
      let amount = 0;

      if (creditVal !== undefined && debitVal === undefined && creditVal > 0) {
        type = 'income';
        amount = creditVal;
      } else if (debitVal !== undefined && creditVal === undefined && debitVal > 0) {
        type = 'expense';
        amount = debitVal;
      } else if (rowBalance !== undefined && runningBalance !== undefined) {
        const delta = round2(rowBalance - runningBalance);
        if (delta > 0) {
          type = 'income';
          amount = delta;
        } else if (delta < 0) {
          type = 'expense';
          amount = Math.abs(delta);
        }
      }

      if (rowBalance !== undefined) {
        runningBalance = rowBalance;
        closingBalance = rowBalance;
      }

      if (type && amount > 0) {
        rawRows.push({
          dateIso: currentDateIso,
          description: fullDesc || 'Lançamento Bradesco',
          documentNumber,
          amount: round2(amount),
          type,
          balanceAfter: rowBalance,
        });
        lastRowY = line.y;
        lastRowPage = page.pageNumber;
      }
    }
  }

  // Gera IDs determinísticos (tratando lançamentos idênticos no mesmo dia)
  const occurrenceMap = new Map<string, number>();
  const transactions: RawParsedTransaction[] = rawRows.map((row, rowIdx) => {
    const occKey = `${row.dateIso}|${row.description.toLowerCase()}|${row.amount.toFixed(2)}|${row.type}`;
    const occurrenceIndex = occurrenceMap.get(occKey) ?? 0;
    occurrenceMap.set(occKey, occurrenceIndex + 1);

    return {
      id: buildDeterministicTxId('bradesco', row.dateIso, row.description, row.amount, row.type, occurrenceIndex),
      date: row.dateIso,
      billingMonth,
      description: row.description,
      documentNumber: row.documentNumber,
      amount: row.amount,
      balanceAfter: row.balanceAfter,
      type: row.type,
      source: 'bradesco',
      occurrenceIndex,
      sequence: rowIdx,
    };
  });

  const parsedCredits = round2(
    transactions.filter((t) => t.type === 'income').reduce((acc, t) => acc + t.amount, 0),
  );
  const parsedDebits = round2(
    transactions.filter((t) => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0),
  );

  const creditMatch = expectedCredits === undefined || Math.abs(parsedCredits - expectedCredits) <= 0.02;
  const debitMatch = expectedDebits === undefined || Math.abs(parsedDebits - expectedDebits) <= 0.02;
  const balanceMatch =
    expectedBalance === undefined ||
    closingBalance === undefined ||
    Math.abs(closingBalance - expectedBalance) <= 0.02;

  if (!creditMatch) {
    warnings.push(`Créditos divergentes: lido ${parsedCredits.toFixed(2)} vs PDF ${expectedCredits?.toFixed(2)}`);
  }
  if (!debitMatch) {
    warnings.push(`Débitos divergentes: lido ${parsedDebits.toFixed(2)} vs PDF ${expectedDebits?.toFixed(2)}`);
  }

  return {
    source: 'bradesco',
    referenceYear: period.year,
    referenceMonth: period.month,
    billingMonth,
    openingBalance,
    closingBalance: closingBalance ?? expectedBalance,
    transactions,
    checksum: {
      matched: creditMatch && debitMatch && balanceMatch,
      expectedCredits,
      parsedCredits,
      expectedDebits,
      parsedDebits,
      expectedBalance,
      parsedBalance: closingBalance,
      notes: warnings.length > 0 ? warnings.join(' · ') : 'Totais conferidos com o rodapé do extrato.',
    },
    warnings,
  };
}
