import {
  AUTO_SWEEP_IGNORE_PATTERNS,
  DEFAULT_INVESTMENT_CONTRIBUTION_PATTERNS,
  DEFAULT_INVESTMENT_REDEMPTION_PATTERNS,
} from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  isCreditCardTx,
  resolveTransactionAccountId,
} from '@/services/accounts/accountRegistry';
import { normalizeLegacyCategory } from '@/services/legacy/legacyCategories';
import { computeFiscalPeriod, round2, stripDiacritics } from '@/services/pdf/pdfUtils';
import type {
  CategoryRule,
  InvestmentFlowKind,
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

/**
 * Padrões antigos que ignoravam QUALQUER Pix/TED enviado ou o crédito de salário.
 * Desde a v0.5.1 só transferências entre as contas do próprio titular são ignoradas;
 * configurações salvas antes disso são filtradas aqui para não esconder gastos/receitas reais.
 */
export const DEPRECATED_IGNORE_PATTERNS = new Set<string>([
  'pix des',
  'transfe pix',
  'transfe.pix',
  'transf saldo c/sal',
]);

/** Referência "banco/agência/" do Bradesco que aparece em Pix recebidos das próprias contas (ex.: `237/2297/…`). */
const OWN_ACCOUNT_REFS = [/\b237\/2297\//];

export function matchesOwnAccountReference(description: string): boolean {
  return OWN_ACCOUNT_REFS.some((re) => re.test(description));
}

export function shouldIgnoreTransaction(
  description: string,
  ignorePatterns: string[],
  userName?: string,
): boolean {
  const normDesc = normalizeText(description);
  if (ignorePatterns.some((pattern) => {
    const normPat = normalizeText(pattern);
    if (DEPRECATED_IGNORE_PATTERNS.has(normPat)) return false;
    return normPat.length > 0 && normDesc.includes(normPat);
  })) {
    return true;
  }
  return matchesOwnAccountReference(description) || matchesOwnNameTransfer(description, userName);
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

export function fallbackCategoryFor(raw: RawParsedTransaction, isCard?: boolean): string {
  const normDesc = normalizeText(raw.description);
  const card = isCard !== undefined ? isCard : isCreditCardTx(raw);
  if (card) return raw.type === 'income' ? 'Receita' : 'Cartão';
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

/**
 * Detecta aportes e resgates intencionais de poupança privada/corretora,
 * ignorando aplicações automáticas de liquidez da conta (ex.: Invest Fácil).
 */
export function detectInvestmentFlow(
  raw: RawParsedTransaction,
  settings: UserSettings,
  isCard: boolean,
): InvestmentFlowKind | undefined {
  if (isCard) return undefined;
  const normDesc = normalizeText(raw.description);
  if (!normDesc) return undefined;

  // Aplicações automáticas da própria conta corrente continuam apenas como ruído ignorado
  if (
    AUTO_SWEEP_IGNORE_PATTERNS.some((pat) => {
      const normPat = normalizeText(pat);
      return normPat.length > 0 && normDesc.includes(normPat);
    })
  ) {
    return undefined;
  }

  const contribPatterns =
    settings.investmentContributionPatterns ?? DEFAULT_INVESTMENT_CONTRIBUTION_PATTERNS;
  const redempPatterns =
    settings.investmentRedemptionPatterns ?? DEFAULT_INVESTMENT_REDEMPTION_PATTERNS;

  if (
    raw.type === 'expense' &&
    contribPatterns.some((pat) => {
      const normPat = normalizeText(pat);
      return normPat.length > 0 && normDesc.includes(normPat);
    })
  ) {
    return 'contribution';
  }

  if (
    raw.type === 'income' &&
    redempPatterns.some((pat) => {
      const normPat = normalizeText(pat);
      return normPat.length > 0 && normDesc.includes(normPat);
    })
  ) {
    return 'redemption';
  }

  return undefined;
}

export function applyCategorization(
  rawTransactions: RawParsedTransaction[],
  settings: UserSettings,
  rules: CategoryRule[],
  manualOverrides: Record<string, ManualTransactionOverride>,
  userName?: string,
): Transaction[] {
  const accounts = ensureAccountsFromSettings(settings);

  return rawTransactions
    .map<Transaction>((raw) => {
      const accountId = resolveTransactionAccountId(raw, accounts);
      const isCard = isCreditCardTx({ ...raw, accountId }, accounts);
      const override = manualOverrides[raw.id];
      const legacyInfo = normalizeLegacyCategory(raw.legacyCategory);
      const { fiscalYear, fiscalMonth } = computeFiscalPeriod(
        raw.date,
        settings.fiscalStartDay,
        raw.source,
        raw.billingMonth,
        settings.cardFiscalBasis,
        isCard,
      );

      let category: string;
      let categorySource: Transaction['categorySource'];

      // Auditoria: valor suspeito fica em quarentena (fora dos totais) até decisão do usuário
      const decision = override?.auditDecision;
      const isQuarantined = raw.audit !== undefined && decision === undefined;
      let amount = raw.amount;
      if (raw.audit && decision === 'corrected' && typeof override?.correctedAmount === 'number') {
        amount = round2(Math.abs(override.correctedAmount));
      }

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
          category = fallbackCategoryFor(raw, isCard);
          categorySource = 'fallback';
        }
      }

      let isIgnored =
        typeof override?.isIgnored === 'boolean'
          ? override.isIgnored
          : legacyInfo.forceIgnore ||
            shouldIgnoreTransaction(raw.description, settings.ignorePatterns, userName);

      // Fluxo de investimento privado (aporte/resgate) não infla gasto nem receita
      let investmentFlow: InvestmentFlowKind | undefined;
      if (!isQuarantined && !(raw.audit && decision === 'rejected')) {
        if (override?.investmentFlow === 'contribution' || override?.investmentFlow === 'redemption') {
          investmentFlow = override.investmentFlow;
          isIgnored = true;
        } else if (override?.investmentFlow === 'none') {
          investmentFlow = undefined;
        } else {
          const detected = detectInvestmentFlow(raw, settings, isCard);
          if (detected) {
            investmentFlow = detected;
            isIgnored = true;
          }
        }
      }

      if (isQuarantined || (raw.audit && decision === 'rejected')) isIgnored = true;

      return {
        ...raw,
        accountId,
        amount,
        quarantined: isQuarantined || undefined,
        investmentFlow,
        fiscalYear,
        fiscalMonth,
        category,
        categorySource,
        isIgnored,
      };
    })
    .sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      if (a.sequence !== undefined && b.sequence !== undefined && a.sequence !== b.sequence) {
        return b.sequence - a.sequence;
      }
      return b.amount - a.amount;
    });
}
