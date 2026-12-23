import type { TransactionSource } from '@/types/schemas';
import { stripDiacritics } from './pdfUtils';
import type { PdfPageData } from './types';

/**
 * Identifica automaticamente qual banco/cartão gerou o PDF com base no cabeçalho nativo.
 */
export function detectPdfSource(pages: PdfPageData[]): TransactionSource | null {
  const sampleText = stripDiacritics(
    pages
      .slice(0, 3)
      .map((page) => page.items.map((item) => item.str).join(' '))
      .join(' '),
  ).toLowerCase();

  if (!sampleText) return null;

  if (
    sampleText.includes('bradesco celular') ||
    (sampleText.includes('bradesco') && sampleText.includes('credito (r$)') && sampleText.includes('debito (r$)'))
  ) {
    return 'bradesco';
  }

  if (
    sampleText.includes('detalhamento da fatura') ||
    sampleText.includes('parcelamento de fatura') ||
    (sampleText.includes('santander') && sampleText.includes('total a pagar') && sampleText.includes('melhor data para compra'))
  ) {
    return 'santander_card';
  }

  if (
    sampleText.includes('extrato consolidado inteligente') ||
    (sampleText.includes('santander') && sampleText.includes('movimentacao') && sampleText.includes('saldo de conta corrente'))
  ) {
    return 'santander_account';
  }

  return null;
}
