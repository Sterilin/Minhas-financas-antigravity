import type { RawParsedTransaction } from '@/types/schemas';
import {
  buildDeterministicTxId,
  formatBillingMonth,
  formatIsoDate,
  groupItemsIntoLines,
  isBrlAmountToken,
  normalizeSpaces,
  parseBrlNumber,
  resolvePortugueseMonth,
  round2,
  stripDiacritics,
} from './pdfUtils';
import type { ParsedPdfResult, PdfPageData } from './types';

function extractSummary(pages: PdfPageData[]): {
  year: number;
  month: number;
  expectedCredits?: number;
  expectedDebits?: number;
  expectedBalance?: number;
  openingBalance?: number;
} {
  let year = new Date().getFullYear();
  let month = new Date().getMonth();
  let expectedCredits: number | undefined;
  let expectedDebits: number | undefined;
  let expectedBalance: number | undefined;
  let openingBalance: number | undefined;

  for (const page of pages.slice(0, 3)) {
    const lines = groupItemsIntoLines(page.items, 3.0);
    for (const line of lines) {
      const norm = stripDiacritics(line.text).toLowerCase();

      const resMatch = norm.match(/resumo\s*-\s*([a-z]+)\s*\/\s*(\d{4})/i);
      if (resMatch) {
        const m = resolvePortugueseMonth(resMatch[1]);
        if (m >= 0) month = m;
        year = Number(resMatch[2]);
      }

      if (norm.includes('extrato consolidado inteligente')) {
        // Fallback em página 1 se ainda não achou Resumo
        const mMatch = norm.match(/extrato consolidado inteligente\s+([a-z]+)\/(\d{4})/i);
        if (mMatch) {
          const m = resolvePortugueseMonth(mMatch[1]);
          if (m >= 0) month = m;
          year = Number(mMatch[2]);
        }
      }

      const amounts = line.items.filter((it) => isBrlAmountToken(it.str));
      if (amounts.length === 0) continue;
      const lastVal = parseBrlNumber(amounts[amounts.length - 1].str);

      if (norm.includes('saldo de conta corrente em') && openingBalance === undefined) {
        openingBalance = lastVal;
      } else if (norm.includes('total de creditos')) {
        expectedCredits = Math.abs(lastVal);
      } else if (norm.includes('total de debitos')) {
        expectedDebits = Math.abs(lastVal);
      } else if (norm.includes('saldo de conta corrente em') && openingBalance !== undefined) {
        expectedBalance = lastVal;
      }
    }
  }

  return { year, month, expectedCredits, expectedDebits, expectedBalance, openingBalance };
}

export function parseSantanderAccountPages(pages: PdfPageData[]): ParsedPdfResult {
  const warnings: string[] = [];
  const summary = extractSummary(pages);
  const billingMonth = formatBillingMonth(summary.year, summary.month);

  let inMovementSection = false;
  let reachedEndOfMovement = false;
  let currentDateIso = formatIsoDate(summary.year, summary.month, 1);
  let openingBalance = summary.openingBalance;
  let closingBalance: number | undefined;
  let descXMin = 65;
  let docXMin = 300;
  let amountXMin = 390;
  let balanceXMin = 490;

  const rawRows: Array<{
    dateIso: string;
    description: string;
    documentNumber?: string;
    amount: number;
    type: 'income' | 'expense';
    balanceAfter?: number;
  }> = [];

  for (const page of pages) {
    if (reachedEndOfMovement) break;
    const lines = groupItemsIntoLines(page.items, 3.0);

    for (const line of lines) {
      const norm = stripDiacritics(line.text).toLowerCase();

      if (!inMovementSection) {
        if (norm.includes('conta corrente') && !norm.includes('saldo de conta corrente')) {
          // Marca aproximação da seção Movimentação
          continue;
        }
        if (norm.includes('data') && norm.includes('descricao') && norm.includes('movimento')) {
          inMovementSection = true;
          const descHeader = line.items.find((i) => /descri/i.test(i.str));
          const docHeader = line.items.find((i) => /doc/i.test(i.str));
          const movHeader = line.items.find((i) => /movimento/i.test(i.str));
          const salHeader = line.items.find((i) => /^saldo/i.test(i.str));
          if (descHeader) descXMin = descHeader.x - 6;
          if (docHeader) docXMin = docHeader.x - 10;
          if (movHeader) amountXMin = movHeader.x - 25;
          if (salHeader) balanceXMin = salHeader.x - 18;
          continue;
        }
        continue;
      }

      // Ignora cabeçalho repetido na página seguinte
      if (norm.includes('data') && norm.includes('descricao') && norm.includes('movimento')) {
        continue;
      }
      if (
        norm.startsWith('extrato consolidado') ||
        norm.startsWith('extrato_pf_') ||
        norm.startsWith('balp_') ||
        norm.startsWith('pagina:') ||
        /^[a-z]+\/\d{4}$/.test(norm) ||
        norm.startsWith('se voce nao tem limite') ||
        norm.startsWith('contratado, juros moratorios') ||
        norm.startsWith('saldo devedor no mesmo dia')
      ) {
        continue;
      }

      // Para imediatamente em seções posteriores para nunca duplicar Comprovantes de Pagamento
      if (
        norm.startsWith('saldos por periodo') ||
        norm.startsWith('comprovantes de pagamento') ||
        norm.startsWith('creditos contratados')
      ) {
        reachedEndOfMovement = true;
        break;
      }

      // Linha de saldo inicial ou final
      if (norm.startsWith('saldo em ')) {
        const amounts = line.items.filter((it) => isBrlAmountToken(it.str));
        const val = amounts.length > 0 ? parseBrlNumber(amounts[amounts.length - 1].str) : undefined;
        if (rawRows.length === 0 && val !== undefined) {
          openingBalance = val;
        } else if (rawRows.length > 0) {
          if (val !== undefined) closingBalance = val;
          reachedEndOfMovement = true;
          break;
        }
        continue;
      }

      // Detecta data DD/MM na coluna esquerda
      const dateItem = line.items.find((it) => /^\d{2}\/\d{2}$/.test(it.str) && it.x < descXMin);
      if (dateItem) {
        const [d, m] = dateItem.str.split('/').map(Number);
        const txMonth0 = m - 1;
        const txYear = txMonth0 > summary.month + 1 ? summary.year - 1 : summary.year;
        currentDateIso = formatIsoDate(txYear, txMonth0, d);
      }

      const moneyItems = line.items.filter((it) => isBrlAmountToken(it.str) && it.x >= amountXMin);

      // Texto descritivo entre coluna Descrição e Nº Documento
      const descTokens = line.items
        .filter((it) => {
          if (dateItem && it === dateItem) return false;
          if (moneyItems.includes(it)) return false;
          return it.x >= descXMin && it.x < docXMin;
        })
        .map((it) => it.str);
      const descPart = normalizeSpaces(descTokens.join(' '));

      // Linha de continuação da descrição (sem valor monetário)
      if (moneyItems.length === 0) {
        if (descPart && rawRows.length > 0) {
          const prev = rawRows[rawRows.length - 1];
          // Só anexa se a continuação não for cabeçalho ou ruído
          if (!/^pagina\s+\d/i.test(stripDiacritics(descPart))) {
            prev.description = normalizeSpaces(`${prev.description} ${descPart}`);
          }
        }
        continue;
      }

      let movementVal: number | undefined;
      let rowBalance: number | undefined;

      for (const mItem of moneyItems) {
        const val = parseBrlNumber(mItem.str);
        const rightX = mItem.x + mItem.width;
        if (rightX >= balanceXMin + 15 || mItem.x >= balanceXMin) {
          rowBalance = val;
        } else {
          movementVal = val;
        }
      }

      if (movementVal === undefined) {
        if (rowBalance !== undefined) closingBalance = rowBalance;
        continue;
      }

      if (rowBalance !== undefined) closingBalance = rowBalance;

      const type: 'income' | 'expense' = movementVal < 0 ? 'expense' : 'income';
      const amount = round2(Math.abs(movementVal));

      const firstMoneyX = Math.min(...moneyItems.map((m) => m.x));
      const docTokens = line.items
        .filter((it) => {
          if (dateItem && it === dateItem) return false;
          if (moneyItems.includes(it)) return false;
          return it.x >= docXMin && it.x < Math.min(amountXMin, firstMoneyX);
        })
        .map((it) => it.str);
      const documentNumber = normalizeSpaces(docTokens.join(' ')) || undefined;

      if (amount > 0) {
        rawRows.push({
          dateIso: currentDateIso,
          description: descPart || 'Movimentação Santander',
          documentNumber,
          amount,
          type,
          balanceAfter: rowBalance,
        });
      }
    }
  }

  const occurrenceMap = new Map<string, number>();
  const transactions: RawParsedTransaction[] = rawRows.map((row, rowIdx) => {
    const occKey = `${row.dateIso}|${row.description.toLowerCase()}|${row.amount.toFixed(2)}|${row.type}`;
    const occurrenceIndex = occurrenceMap.get(occKey) ?? 0;
    occurrenceMap.set(occKey, occurrenceIndex + 1);

    return {
      id: buildDeterministicTxId(
        'santander_account',
        row.dateIso,
        row.description,
        row.amount,
        row.type,
        occurrenceIndex,
      ),
      date: row.dateIso,
      billingMonth,
      description: row.description,
      documentNumber: row.documentNumber,
      amount: row.amount,
      balanceAfter: row.balanceAfter,
      type: row.type,
      source: 'santander_account',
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

  const creditMatch =
    summary.expectedCredits === undefined || Math.abs(parsedCredits - summary.expectedCredits) <= 0.02;
  const debitMatch =
    summary.expectedDebits === undefined || Math.abs(parsedDebits - summary.expectedDebits) <= 0.02;
  const balanceMatch =
    summary.expectedBalance === undefined ||
    closingBalance === undefined ||
    Math.abs(closingBalance - summary.expectedBalance) <= 0.02;

  if (!creditMatch) {
    warnings.push(
      `Créditos divergentes: lido ${parsedCredits.toFixed(2)} vs PDF ${summary.expectedCredits?.toFixed(2)}`,
    );
  }
  if (!debitMatch) {
    warnings.push(
      `Débitos divergentes: lido ${parsedDebits.toFixed(2)} vs PDF ${summary.expectedDebits?.toFixed(2)}`,
    );
  }

  return {
    source: 'santander_account',
    referenceYear: summary.year,
    referenceMonth: summary.month,
    billingMonth,
    openingBalance,
    closingBalance: closingBalance ?? summary.expectedBalance,
    transactions,
    checksum: {
      matched: creditMatch && debitMatch && balanceMatch,
      expectedCredits: summary.expectedCredits,
      parsedCredits,
      expectedDebits: summary.expectedDebits,
      parsedDebits,
      expectedBalance: summary.expectedBalance,
      parsedBalance: closingBalance,
      notes: warnings.length > 0 ? warnings.join(' · ') : 'Totais conferidos com o Resumo do extrato.',
    },
    warnings,
  };
}
