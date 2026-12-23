import type { TransactionSource } from '@/types/schemas';
import { parseBradescoPages } from './bradescoParser';
import { detectPdfSource } from './pdfDetector';
import { extractPdfPages } from './pdfExtractor';
import { parseSantanderAccountPages } from './santanderAccountParser';
import { parseSantanderCardPages } from './santanderCardParser';
import type { ParsedPdfResult, PdfPageData } from './types';

export { detectPdfSource } from './pdfDetector';
export { extractPdfPages } from './pdfExtractor';
export {
  buildDeterministicTxId,
  buildSuggestedFileName,
  computeFiscalPeriod,
  groupItemsIntoLines,
  parseBrlNumber,
} from './pdfUtils';
export type { ParsedPdfResult, PdfPageData, PdfTextItem } from './types';

export function parsePdfPages(
  pages: PdfPageData[],
  forcedSource?: TransactionSource,
): ParsedPdfResult {
  const source = forcedSource ?? detectPdfSource(pages);
  if (!source) {
    throw new Error(
      'Formato de PDF não reconhecido. Escolha manualmente o banco ou cartão (Bradesco, Santander Conta ou Cartão Santander).',
    );
  }

  if (source === 'bradesco') return parseBradescoPages(pages);
  if (source === 'santander_account') return parseSantanderAccountPages(pages);
  return parseSantanderCardPages(pages);
}

export async function parsePdfBuffer(
  buffer: ArrayBuffer | Uint8Array,
  forcedSource?: TransactionSource,
): Promise<{ result: ParsedPdfResult; pages: PdfPageData[] }> {
  const pages = await extractPdfPages(buffer);
  const result = parsePdfPages(pages, forcedSource);
  return { result, pages };
}
