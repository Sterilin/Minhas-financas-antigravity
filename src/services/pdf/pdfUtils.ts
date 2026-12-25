import { MONTHS_SHORT_PT } from '@/config/appConfig';
import type { CardFiscalBasis, TransactionSource, TransactionType } from '@/types/schemas';
import type { PdfLine, PdfTextItem } from './types';

const PT_MONTH_MAP: Record<string, number> = {
  jan: 0,
  janeiro: 0,
  fev: 1,
  fevereiro: 1,
  mar: 2,
  marco: 2,
  abr: 3,
  abril: 3,
  mai: 4,
  maio: 4,
  jun: 5,
  junho: 5,
  jul: 6,
  julho: 6,
  ago: 7,
  agosto: 7,
  set: 8,
  setembro: 8,
  out: 9,
  outubro: 9,
  nov: 10,
  novembro: 10,
  dez: 11,
  dezembro: 11,
};

export function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function normalizeSpaces(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

export function resolvePortugueseMonth(raw: string): number {
  const key = stripDiacritics(raw)
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  if (key in PT_MONTH_MAP) {
    return PT_MONTH_MAP[key];
  }
  const prefix = key.slice(0, 3);
  return prefix in PT_MONTH_MAP ? PT_MONTH_MAP[prefix] : -1;
}

/**
 * Converte números no formato brasileiro (`1.239,16`, `1.239,16-`, `-5.398,87`) em number.
 */
export function parseBrlNumber(raw: string): number {
  if (!raw) return NaN;
  const cleaned = raw.replace(/[R$\s\u00a0]/g, '');
  const isTrailingNegative = cleaned.endsWith('-');
  const isLeadingNegative = cleaned.startsWith('-');
  const isParenNegative = cleaned.startsWith('(') && cleaned.endsWith(')');
  const numericOnly = cleaned.replace(/[()+-]/g, '');
  if (!numericOnly) return NaN;

  let normalized = numericOnly;
  if (normalized.includes(',')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  }

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) return NaN;
  return isTrailingNegative || isLeadingNegative || isParenNegative ? -parsed : parsed;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatIsoDate(year: number, month0: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month0 + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatBillingMonth(year: number, month0: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month0 + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function computeFiscalPeriod(
  dateIso: string,
  fiscalStartDay: number,
  source: TransactionSource,
  billingMonth?: string,
  cardFiscalBasis: CardFiscalBasis = 'invoice_month',
  isCardOverride?: boolean,
): { fiscalYear: number; fiscalMonth: number } {
  const isCard =
    isCardOverride !== undefined
      ? isCardOverride
      : source === 'santander_card' || source === 'generic_card';

  if (
    isCard &&
    cardFiscalBasis === 'invoice_month' &&
    billingMonth &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(billingMonth)
  ) {
    const [by, bm] = billingMonth.split('-').map(Number);
    return { fiscalYear: by, fiscalMonth: bm - 1 };
  }

  const [year, month1, day] = dateIso.split('-').map(Number);
  let fiscalYear = year;
  let fiscalMonth = month1 - 1;
  const safeStart = Math.min(28, Math.max(1, Math.round(fiscalStartDay)));

  if (safeStart > 1 && day >= safeStart) {
    fiscalMonth += 1;
    if (fiscalMonth > 11) {
      fiscalMonth = 0;
      fiscalYear += 1;
    }
  }

  return { fiscalYear, fiscalMonth };
}

/**
 * Hash FNV-1a 32-bit determinístico para garantir IDs estáveis entre PC e celular.
 */
export function buildDeterministicTxId(
  source: string,
  dateIso: string,
  description: string,
  amount: number,
  type: TransactionType,
  occurrenceIndex: number,
): string {
  const normDesc = stripDiacritics(normalizeSpaces(description)).toLowerCase();
  const key = `${source}|${dateIso}|${normDesc}|${amount.toFixed(2)}|${type}|${occurrenceIndex}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `${source.slice(0, 4)}_${dateIso.replace(/-/g, '')}_${hex}_${occurrenceIndex}`;
}

export function buildSuggestedFileName(
  source: TransactionSource,
  year: number,
  month0: number,
  customLabel?: string,
  ext = 'pdf',
): string {
  const monthSlug = (MONTHS_SHORT_PT[month0] ?? 'jan').toLowerCase();
  const yy = String(year).slice(-2);
  const safeExt = ext.replace(/^\./, '').toLowerCase() || 'pdf';

  if (customLabel && safeExt !== 'pdf') {
    const slug = stripDiacritics(customLabel)
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    return `${slug || 'Conta'}-${monthSlug}-${yy}.${safeExt}`;
  }
  if (source === 'bradesco' && safeExt === 'pdf') return `Banco-Brad-${monthSlug}-${yy}.pdf`;
  if (source === 'santander_account' && safeExt === 'pdf') return `Banco-san-${monthSlug}-${yy}.pdf`;
  if (source === 'santander_card' && safeExt === 'pdf') return `Cartao-sant-${monthSlug}-${yy}.pdf`;

  const slug = stripDiacritics(customLabel ?? source)
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  return `${slug || 'Extrato'}-${monthSlug}-${yy}.${safeExt}`;
}

/**
 * Agrupa itens de texto de uma página/coluna em linhas horizontais ordenadas de cima para baixo.
 */
export function groupItemsIntoLines(items: PdfTextItem[], yTolerance = 2.8): PdfLine[] {
  const filtered = items
    .map((item) => ({ ...item, str: item.str.trim() }))
    .filter((item) => item.str.length > 0);

  if (filtered.length === 0) return [];

  const sorted = [...filtered].sort((a, b) => {
    if (Math.abs(b.y - a.y) > yTolerance) return b.y - a.y;
    return a.x - b.x;
  });

  const groups: PdfTextItem[][] = [];
  let currentGroup: PdfTextItem[] = [sorted[0]];
  let currentY = sorted[0].y;

  for (let i = 1; i < sorted.length; i += 1) {
    const item = sorted[i];
    if (Math.abs(item.y - currentY) <= yTolerance) {
      currentGroup.push(item);
      currentY = (currentY * (currentGroup.length - 1) + item.y) / currentGroup.length;
    } else {
      currentGroup.sort((a, b) => a.x - b.x);
      groups.push(currentGroup);
      currentGroup = [item];
      currentY = item.y;
    }
  }
  currentGroup.sort((a, b) => a.x - b.x);
  groups.push(currentGroup);

  return groups.map((lineItems) => ({
    y: lineItems[0].y,
    items: lineItems,
    text: normalizeSpaces(lineItems.map((it) => it.str).join(' ')),
  }));
}

export function isBrlAmountToken(str: string): boolean {
  const cleaned = str.replace(/\s+/g, '');
  return /^-?(?:\d{1,3}(?:\.\d{3})*|\d+),\d{2}-?$/.test(cleaned);
}
