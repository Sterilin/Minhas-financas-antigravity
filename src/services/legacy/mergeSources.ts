import type { CachedParsedFile, RawParsedTransaction, TransactionSource } from '@/types/schemas';

/**
 * Une os PDFs oficiais (2026+) com o Histórico Legado (2019–2025) garantindo
 * ZERO contagem dupla: onde houver cobertura de PDF, o PDF sempre prevalece.
 */
export function mergePdfAndLegacyTransactions(
  parsedFiles: CachedParsedFile[],
): RawParsedTransaction[] {
  const pdfFiles = parsedFiles.filter((f) => f.origin !== 'legacy_sheet');
  const legacyFiles = parsedFiles.filter((f) => f.origin === 'legacy_sheet');

  // Descobre exatamente qual período já está coberto pelos PDFs por fonte
  const earliestAccountPdfMonth = new Map<TransactionSource, string>();
  const pdfCardBillingMonths = new Set<string>();
  let earliestRegularCardPdfDate: string | null = null;

  const sortedCardPdfs = pdfFiles
    .filter((f) => f.source === 'santander_card')
    .sort((a, b) => a.billingMonth.localeCompare(b.billingMonth));

  for (const f of sortedCardPdfs) {
    pdfCardBillingMonths.add(f.billingMonth);
  }

  if (sortedCardPdfs.length > 0) {
    const earliestCardPdf = sortedCardPdfs[0];
    // Compras à vista da fatura mais antiga (ex.: dez/2025 na fatura jan/2026) definem o corte real
    const regularDates = earliestCardPdf.transactions
      .filter((t) => !t.installment && t.type === 'expense')
      .map((t) => t.date)
      .sort();
    if (regularDates.length > 0) {
      earliestRegularCardPdfDate = regularDates[0];
    } else {
      earliestRegularCardPdfDate = `${earliestCardPdf.billingMonth}-01`;
    }
  }

  for (const file of pdfFiles) {
    if (file.source === 'santander_card') continue;
    const monthStart = `${file.billingMonth}-01`;
    const prev = earliestAccountPdfMonth.get(file.source);
    if (!prev || monthStart < prev) {
      earliestAccountPdfMonth.set(file.source, monthStart);
    }
  }

  const merged: RawParsedTransaction[] = [];

  for (const file of pdfFiles) {
    for (const tx of file.transactions) {
      merged.push({
        ...tx,
        accountId: tx.accountId ?? file.accountId,
        origin: file.origin ?? 'pdf',
      });
    }
  }

  for (const file of legacyFiles) {
    for (const tx of file.transactions) {
      if (tx.source === 'santander_card') {
        if (tx.billingMonth && pdfCardBillingMonths.has(tx.billingMonth)) {
          continue;
        }
        if (earliestRegularCardPdfDate && tx.date >= earliestRegularCardPdfDate) {
          continue;
        }
      } else if (tx.source === 'bradesco' || tx.source === 'santander_account') {
        const cutoff = earliestAccountPdfMonth.get(tx.source);
        if (cutoff && tx.date >= cutoff) {
          continue;
        }
      }
      merged.push({ ...tx, accountId: tx.accountId ?? tx.source, origin: 'legacy_sheet' });
    }
  }

  return merged;
}
