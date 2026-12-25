import { round2 } from '@/services/pdf/pdfUtils';
import type {
  AuditReason,
  CachedParsedFile,
  FinancialAccount,
  TransactionSource,
} from '@/types/schemas';

/** Valor a partir do qual qualquer lançamento é considerado suspeito. */
export const AUDIT_ABSOLUTE_LIMIT = 10_000;
/** Fator sobre a mediana da categoria que torna um lançamento suspeito. */
export const AUDIT_MEDIAN_FACTOR = 10;
/** Piso do critério de mediana (evita alarmes em categorias de centavos). */
export const AUDIT_MEDIAN_FLOOR = 5_000;
/** Mínimo de lançamentos na categoria para a mediana ser confiável. */
export const AUDIT_MIN_GROUP_SIZE = 5;
/** Tolerância (R$) na comparação com o saldo oficial do PDF. */
export const BALANCE_TOLERANCE = 0.02;

export interface OutlierInput {
  index: number;
  amount: number;
  category: string;
}

export interface OutlierResult {
  index: number;
  reason: Extract<AuditReason, 'outlier_abs' | 'outlier_median'>;
  categoryMedian?: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Detecta lançamentos fora do padrão: (a) valor ≥ R$ 10.000 ou (b) valor ≥ R$ 5.000
 * e mais de 10× a mediana da própria categoria (categorias com ≥ 5 lançamentos).
 */
export function detectAmountOutliers(items: OutlierInput[]): OutlierResult[] {
  const byCategory = new Map<string, number[]>();
  for (const item of items) {
    const key = item.category.toLowerCase().trim();
    const list = byCategory.get(key);
    if (list) list.push(Math.abs(item.amount));
    else byCategory.set(key, [Math.abs(item.amount)]);
  }

  const medians = new Map<string, number>();
  for (const [key, list] of byCategory) {
    if (list.length >= AUDIT_MIN_GROUP_SIZE) medians.set(key, median(list));
  }

  const results: OutlierResult[] = [];
  for (const item of items) {
    const abs = Math.abs(item.amount);
    if (abs >= AUDIT_ABSOLUTE_LIMIT) {
      results.push({ index: item.index, reason: 'outlier_abs' });
      continue;
    }
    const med = medians.get(item.category.toLowerCase().trim());
    if (med !== undefined && abs >= AUDIT_MEDIAN_FLOOR && abs > med * AUDIT_MEDIAN_FACTOR) {
      results.push({ index: item.index, reason: 'outlier_median', categoryMedian: round2(med) });
    }
  }
  return results;
}

export interface BalanceCheckRow {
  source: TransactionSource;
  accountId: string;
  accountName: string;
  billingMonth: string;
  fileName: string;
  /** Saldo anterior (último saldo oficial do PDF anterior ou saldo do histórico legado). */
  previousBalance: number | null;
  previousBalanceOrigin: 'pdf' | 'legacy' | 'none';
  /** Saldo anterior + créditos − débitos lidos no extrato. */
  calculated: number | null;
  /** Saldo final impresso no extrato oficial. */
  official: number;
  difference: number | null;
  ok: boolean;
}

/**
 * Compara, para cada extrato oficial de conta (PDF/OFX/CSV), o saldo final oficial
 * com o saldo calculado a partir do mês anterior. Apenas verifica — não altera valores.
 */
export function compareOfficialBalances(
  parsedFiles: CachedParsedFile[],
  accounts?: FinancialAccount[],
): BalanceCheckRow[] {
  const rows: BalanceCheckRow[] = [];
  const accountMap = new Map((accounts ?? []).map((a) => [a.id, a]));

  // Descobre todas as contas não-cartão presentes nos arquivos oficiais
  const groupKeys = new Map<string, { accountId: string; source: TransactionSource; name: string }>();
  for (const file of parsedFiles) {
    if (file.origin === 'legacy_sheet' || file.closingBalance === undefined) continue;
    const accId = file.accountId ?? file.source;
    const acc = accountMap.get(accId);
    if (acc?.kind === 'credit_card') continue;
    if (!acc && (file.source === 'santander_card' || file.source === 'generic_card')) continue;

    if (!groupKeys.has(accId)) {
      groupKeys.set(accId, {
        accountId: accId,
        source: file.source,
        name: acc?.name ?? file.source,
      });
    }
  }

  for (const group of groupKeys.values()) {
    const officialFiles = parsedFiles
      .filter(
        (f) =>
          (f.accountId ?? f.source) === group.accountId &&
          f.origin !== 'legacy_sheet' &&
          f.closingBalance !== undefined,
      )
      .sort((a, b) => a.billingMonth.localeCompare(b.billingMonth));
    if (officialFiles.length === 0) continue;

    const legacy = parsedFiles.find(
      (f) => (f.accountId ?? f.source) === group.accountId && f.origin === 'legacy_sheet',
    );
    let prev: number | null = null;
    let prevOrigin: BalanceCheckRow['previousBalanceOrigin'] = 'none';

    if (legacy) {
      const cutoff = `${officialFiles[0].billingMonth}-01`;
      for (const tx of legacy.transactions) {
        if (tx.date < cutoff && tx.balanceAfter !== undefined) {
          prev = tx.balanceAfter;
          prevOrigin = 'legacy';
        }
      }
    }

    for (const file of officialFiles) {
      const net = file.transactions.reduce(
        (acc, tx) => acc + (tx.type === 'income' ? tx.amount : -tx.amount),
        0,
      );
      const official = file.closingBalance as number;
      const calculated = prev === null ? null : round2(prev + net);
      const difference = calculated === null ? null : round2(official - calculated);
      rows.push({
        source: group.source,
        accountId: group.accountId,
        accountName: group.name,
        billingMonth: file.billingMonth,
        fileName: file.fileName,
        previousBalance: prev,
        previousBalanceOrigin: prevOrigin,
        calculated,
        official,
        difference,
        ok: difference === null || Math.abs(difference) <= BALANCE_TOLERANCE,
      });
      prev = official;
      prevOrigin = 'pdf';
    }
  }

  return rows.sort(
    (a, b) => a.billingMonth.localeCompare(b.billingMonth) || a.accountId.localeCompare(b.accountId),
  );
}
