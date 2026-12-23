import { normalizeLegacyCategory } from '@/services/legacy/legacyCategories';
import { computeFiscalPeriod, stripDiacritics } from '@/services/pdf/pdfUtils';
import type {
  CategoryRule,
  ManualTransactionOverride,
  RawParsedTransaction,
  Transaction,
  UserSettings,
} from '@/types/schemas';

export function normalizeText(input: string): string {
  return stripDiacritics(input)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detecta transferências Pix/TED feitas entre contas do próprio titular logado
 * sem precisar deixar nenhum nome pessoal fixo no repositório público.
 */
export function matchesOwnNameTransfer(description: string, userName?: string): boolean {
  if (!userName) return false;
  const normUser = normalizeText(userName);
  const tokens = normUser.split(' ').filter((token) => token.length >= 3);
  if (tokens.length < 2) return false;

  const normDesc = normalizeText(description);
  const isTransfer =
    normDesc.includes('pix') ||
    normDesc.includes('transf') ||
    normDesc.includes('ted') ||
    normDesc.includes('doc');
  if (!isTransfer) return false;

  if (normDesc.includes(normUser)) return true;

  // Fallback para nomes truncados nos extratos (ex.: primeiro + último ou primeiro + segundo)
  const first = tokens[0];
  const second = tokens[1];
  const last = tokens[tokens.length - 1];
  return (
    normDesc.includes(`${first} ${last}`) ||
    (tokens.length >= 3 && normDesc.includes(`${first} ${second}`))
  );
}

export function shouldIgnoreTransaction(
  description: string,
  ignorePatterns: string[],
  userName?: string,
): boolean {
  const normDesc = normalizeText(description);
  if (ignorePatterns.some((pattern) => {
    const normPat = normalizeText(pattern);
    return normPat.length > 0 && normDesc.includes(normPat);
  })) {
    return true;
  }
  return matchesOwnNameTransfer(description, userName);
}

export function doesRuleMatch(description: string, rule: CategoryRule): boolean {
  if (!rule.enabled || !rule.pattern.trim()) return false;
  const normDesc = normalizeText(description);
  const normPat = normalizeText(rule.pattern);

  if (rule.matchType === 'contains') {
    return normDesc.includes(normPat);
  }
  if (rule.matchType === 'startsWith') {
    return normDesc.startsWith(normPat);
  }
  try {
    const regex = new RegExp(rule.pattern, 'i');
    return regex.test(description) || regex.test(normDesc);
  } catch {
    return false;
  }
}

export function findMatchingRule(description: string, rules: CategoryRule[]): CategoryRule | null {
  const sorted = [...rules]
    .filter((r) => r.enabled)
    .sort((a, b) => b.priority - a.priority);

  for (const rule of sorted) {
    if (doesRuleMatch(description, rule)) {
      return rule;
    }
  }
  return null;
}

export function fallbackCategoryFor(raw: RawParsedTransaction): string {
  const normDesc = normalizeText(raw.description);
  if (raw.source === 'santander_card') return raw.type === 'income' ? 'Receita' : 'Cartão';
  if (raw.type === 'income') return 'Receita';
  if (normDesc.includes('pix')) return 'Pix';
  return 'Outros';
}

export function suggestMerchantPattern(description: string): string {
  const cleaned = normalizeText(description)
    .replace(/^(pix enviado|pix recebido|pag\*|mp \*|dp\*)\s+/i, '')
    .replace(/\b\d{2}\/\d{2}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.slice(0, 28).trim();
}

export function applyCategorization(
  rawTransactions: RawParsedTransaction[],
  settings: UserSettings,
  rules: CategoryRule[],
  manualOverrides: Record<string, ManualTransactionOverride>,
  userName?: string,
): Transaction[] {
  return rawTransactions
    .map<Transaction>((raw) => {
      const override = manualOverrides[raw.id];
      const legacyInfo = normalizeLegacyCategory(raw.legacyCategory);
      const { fiscalYear, fiscalMonth } = computeFiscalPeriod(
        raw.date,
        settings.fiscalStartDay,
        raw.source,
        raw.billingMonth,
        settings.cardFiscalBasis,
      );

      let category: string;
      let categorySource: Transaction['categorySource'];

      if (override?.category) {
        category = override.category;
        categorySource = 'manual';
      } else if (legacyInfo.category) {
        category = legacyInfo.category;
        categorySource = 'legacy';
      } else {
        const matched = findMatchingRule(raw.description, rules);
        if (matched) {
          category = matched.category;
          categorySource = 'rule';
        } else {
          category = fallbackCategoryFor(raw);
          categorySource = 'fallback';
        }
      }

      const isIgnored =
        typeof override?.isIgnored === 'boolean'
          ? override.isIgnored
          : legacyInfo.forceIgnore ||
            shouldIgnoreTransaction(raw.description, settings.ignorePatterns, userName);

      return {
        ...raw,
        fiscalYear,
        fiscalMonth,
        category,
        categorySource,
        isIgnored,
      };
    })
    .sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.amount - a.amount;
    });
}
