import type {
  PdfChecksumResult,
  RawParsedTransaction,
  TransactionSource,
} from '@/types/schemas';

export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfPageData {
  pageNumber: number;
  width: number;
  height: number;
  items: PdfTextItem[];
}

export interface PdfLine {
  y: number;
  items: PdfTextItem[];
  text: string;
}

export interface ParsedPdfResult {
  source: TransactionSource;
  referenceYear: number;
  referenceMonth: number; // 0..11
  billingMonth: string; // YYYY-MM
  openingBalance?: number;
  closingBalance?: number;
  transactions: RawParsedTransaction[];
  checksum: PdfChecksumResult;
  warnings: string[];
}
