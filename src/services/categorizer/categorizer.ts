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
  PaymentMethod,
  RawParsedTransaction,
  Transaction,
  UserSettings,
} from '@/types/schemas';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  card: 'Cartão',
  pix: 'Pix',
  ted_doc: 'TED/DOC',
  debit_account: 'Débito/Conta',
  other: 'Outro',
};

export const PAYMENT_METHOD_ORDER: PaymentMethod[] = [
  'card',
  'pix',
  'ted_doc',
  'debit_account',
  'other',
];

const IGNORED_LEARNING_CATEGORIES = new Set<string>([
  'sem categoria',
  'outros',
  'cartao',
  'pix',
  'transacao',
  '',
]);

const GENERIC_MERCHANT_SIGNATURES = new Set<string>([
  'compra',
  'pagamento',
  'transf',
  'transferencia',
  'pix',
  'ted',
  'doc',
  'debito',
  'credito',
  'estorno',
  'saldo',
  'tarifa',
  'saque',
  'saque terminal',
  'saque terminal inter ag',
  'saque banco 24hs',
  'saque 24hs',
  'pix marketplace',
]);

/**
 * Intermediários de pagamento, gateways genéricos e saques em espécie cujas
 * descrições podem representar categorias completamente diferentes a cada uso.
 * Nunca devem propagar aprendizado automático em memória.
 */
export const GENERIC_NON_LEARNABLE_PATTERNS: readonly string[] = [
  'pix marketplace',
  'pagseguro tecnologia',
  'pagar me instituicao',
  'pagarme',
  'pay2all',
  'pagaleve',
  'okto pagamentos',
  'okto tech',
  'lla gateway',
  'saque terminal',
  'saque banco',
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeText(input: string): string {
  return stripDiacritics(input)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesGenericNonLearnable(description: string): boolean {
  const normDesc = normalizeText(description);
  if (!normDesc) return false;
  return GENERIC_NON_LEARNABLE_PATTERNS.some((pattern) => normDesc.includes(pattern));
}

/**
 * Detecta o método de pagamento separado da categoria de consumo.
 */
export function detectPaymentMethod(
  raw: Pick<RawParsedTransaction, 'description' | 'source'>,
  isCard: boolean,
): PaymentMethod {
  if (isCard) return 'card';
  const normDesc = normalizeText(raw.description);

  if (/\bpix\b/.test(normDesc) || normDesc.startsWith('pix')) {
    return 'pix';
  }
  if (/\b(ted|doc)\b/.test(normDesc) || normDesc.includes('transf')) {
    return 'ted_doc';
  }
  if (normDesc.includes('dinheiro') || normDesc.includes('especie')) {
    return 'other';
  }
  if (
    raw.source === 'bradesco' ||
    raw.source === 'santander_account' ||
    raw.source === 'generic_account'
  ) {
    return 'debit_account';
  }
  return 'other';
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

  // Fallback para nomes truncados nos extratos (ex.: primeiro + último, primeiro + segundo ou nome do meio omitido no perfil Google)
  const first = tokens[0];
  const second = tokens[1];
  const last = tokens[tokens.length - 1];
  if (
    normDesc.includes(`${first} ${last}`) ||
    (tokens.length >= 3 && normDesc.includes(`${first} ${second}`))
  ) {
    return true;
  }
  if (first !== last) {
    const middleGapRe = new RegExp(
      `\\b${escapeRegExp(first)}\\b(?:\\s+[a-z]{2,}){1,2}\\s+\\b${escapeRegExp(last)}\\b`,
    );
    if (middleGapRe.test(normDesc)) return true;
  }
  return false;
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
  if (
    ignorePatterns.some((pattern) => {
      const normPat = normalizeText(pattern);
      if (DEPRECATED_IGNORE_PATTERNS.has(normPat)) return false;
      return normPat.length > 0 && normDesc.includes(normPat);
    })
  ) {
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
    .filter(
      (r) =>
        r.enabled &&
        r.category.trim().length > 0 &&
        normalizeText(r.category) !== 'sem categoria',
    )
    .sort((a, b) => b.priority - a.priority);

  for (const rule of sorted) {
    if (doesRuleMatch(description, rule)) {
      return rule;
    }
  }
  return null;
}

/**
 * Fallback neutro: nunca mistura método de pagamento (`Cartão`/`Pix`) com categoria.
 */
export function fallbackCategoryFor(raw: RawParsedTransaction): string {
  return raw.type === 'income' ? 'Receita' : 'Sem Categoria';
}

/**
 * Extrai assinatura normalizada do estabelecimento removendo prefixos de banco/adquirente,
 * parcelas, datas, horários, CNPJs e números longos. Usada tanto no aprendizado privado
 * quanto em sugestões de regra.
 */
export function extractMerchantSignature(description: string): string {
  let cleaned = normalizeText(description)
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, ' ')
    .replace(/\b\d{2}:\d{2}(?::\d{2})?\b/g, ' ')
    .trim();

  // Remove prefixos repetitivos de bancos/Pix/TED/adquirentes e datas intermediárias (até 6 passes)
  const prefixRe =
    /^(transfe\.?\s*pix|pix\s+qrcode\s+(?:din|est)|pix\s+qrc\s+(?:din|est)|pix\s+qrc|pix\s+qr|pix\s+enviado|pix\s+recebido|pix\s+devolvido|outra\s+inst[\s-]+dif\s+tit(?:ular)?|outra\s+inst[\s-]+mesma\s+tit(?:ular)?|[-–]\s*dif\s+tit(?:ular)?|dif\s+tit(?:ular)?|mesma\s+tit(?:ular)?|pix\s+des:?|des:?|rem:?|compra\s+cartao\s+deb(?:\s+mc)?|compra\s+cartao\s+maestro|compra\s+no\s+debito|compra\s+cartao|transf\s+valor\s+p\/\s*conta\s+dif\s+titular(?:\s+para:?)?|ted\s+diferente\s+titularidade(?:\s+cip)?|ted\s+mesma\s+titularidade(?:\s+str)?|ted\s+enviada|ted\s+recebida|doc\s+enviado|pag\*|pag\.|mp\s*\*|ec\s*\*|dp\*|mercpago\*|ifd\*|ifd\.|dl\*|pg\s*\*|sumup\s*\*|stone\*|cielo\*|rede\*|getnet\*|ebn\*|paypal\s*\*|zig\*|jim\s+com\*|tuna\s*\*|frogpay\*|mep\*|parcela\s+\d+\/\d+|\d{2}\/\d{2}(?:\/\d{2,4})?)\s*/i;
  for (let i = 0; i < 6; i += 1) {
    const next = cleaned.replace(prefixRe, '');
    if (next === cleaned) break;
    cleaned = next;
  }

  cleaned = cleaned
    .replace(/\b\d{2}\/\d{2}(?:\/\d{2,4})?\b/g, ' ')
    .replace(/\b\d{4,}\b/g, ' ')
    .replace(/^[^a-z0-9]+/g, '')
    .replace(/[^a-z0-9\s*.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    cleaned.length < 4 ||
    GENERIC_MERCHANT_SIGNATURES.has(cleaned) ||
    /^[\d\s.:/-]+$/.test(cleaned)
  ) {
    return '';
  }

  return cleaned.slice(0, 32).trim();
}

export function suggestMerchantPattern(description: string): string {
  const sig = extractMerchantSignature(description);
  if (sig) return sig.slice(0, 28).trim();
  const fallback = normalizeText(description)
    .replace(/\b\d{2}\/\d{2}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return fallback.slice(0, 28).trim();
}

/**
 * Verifica se a descrição combina com algum padrão bloqueado do aprendizado automático
 * em memória (ex.: pessoas/contas de múltiplas categorias).
 */
export function matchesNoAutoLearn(description: string, noAutoLearnPatterns?: string[]): boolean {
  if (!noAutoLearnPatterns || noAutoLearnPatterns.length === 0) return false;
  const normDesc = normalizeText(description);
  if (!normDesc) return false;
  return noAutoLearnPatterns.some((pattern) => {
    const normPat = normalizeText(pattern);
    return normPat.length > 0 && normDesc.includes(normPat);
  });
}

/**
 * Extrai um rótulo legível para o destinatário/remetente/estabelecimento exibido
 * em destaque no modal de detalhes da transação.
 */
export function extractCounterparty(
  tx: Pick<Transaction, 'description' | 'type' | 'paymentMethod' | 'source'>,
): { label: string; name: string } | null {
  const raw = tx.description.replace(/\s+/g, ' ').trim();
  if (!raw) return null;

  const stripTrailingDate = (s: string) => s.replace(/\s+\d{2}\/\d{2}(?:\/\d{2,4})?\s*$/, '').trim();

  // Bradesco: DES: <NOME> DD/MM ou REM: <NOME> DD/MM
  const desMatch = raw.match(/\bDES:\s*(.+)$/i);
  if (desMatch?.[1]) {
    const name = stripTrailingDate(desMatch[1]);
    if (name.length >= 2) return { label: 'Enviado para', name };
  }
  const remMatch = raw.match(/\bREM:\s*(.+)$/i);
  if (remMatch?.[1]) {
    const name = stripTrailingDate(remMatch[1]);
    if (name.length >= 2) return { label: 'Recebido de', name };
  }

  // Pix enviado / recebido (Santander / Bradesco / Legado)
  const pixSentMatch = raw.match(
    /^PIX(?:\s+QRC(?:ODE)?\s+DIN)?\s+ENVIADO(?:\s+OUTRA\s+INST)?(?:\s*[-–]?\s*(?:DIF|MESMA)\s*TIT(?:ULAR)?)?\s+(.+)$/i,
  );
  if (pixSentMatch?.[1]) {
    const name = stripTrailingDate(pixSentMatch[1].replace(/^DES:\s*/i, ''));
    if (name.length >= 2) return { label: 'Enviado para', name };
  }
  const pixRecvMatch = raw.match(
    /^PIX(?:\s+QRC(?:ODE)?\s+DIN)?\s+RECEBIDO(?:\s+OUTRA\s+INST)?(?:\s*[-–]?\s*(?:DIF|MESMA)\s*TIT(?:ULAR)?)?\s+(.+)$/i,
  );
  if (pixRecvMatch?.[1]) {
    const name = stripTrailingDate(pixRecvMatch[1].replace(/^REM:\s*/i, ''));
    if (name.length >= 2) return { label: 'Recebido de', name };
  }
  const pixQrcodeMatch = raw.match(
    /^(?:PIX\s+QRC(?:ODE)?\s+(?:DIN|EST)|TRANSFE\.?\s+PIX)\s+(?:DES:)?\s*(.+)$/i,
  );
  if (pixQrcodeMatch?.[1]) {
    const name = stripTrailingDate(pixQrcodeMatch[1]);
    if (name.length >= 2) return { label: 'Enviado para', name };
  }

  // TED / DOC / Transferências
  const tedSentMatch = raw.match(
    /^(?:TED\s+ENVIADA|TRANSF\s+VALOR\s+P\/\s*CONTA\s+DIF\s+TITULAR|EMISS[ÃA]O\s+DE\s+DOC(?:\s+E\s+VIA\s+BCE)?)\s+(.+)$/i,
  );
  if (tedSentMatch?.[1]) {
    const name = stripTrailingDate(tedSentMatch[1]);
    if (name.length >= 2) return { label: 'Destinatário', name };
  }
  const tedRecvMatch = raw.match(/^TED\s+RECEBIDA\s+(.+)$/i);
  if (tedRecvMatch?.[1]) {
    const name = stripTrailingDate(tedRecvMatch[1]);
    if (name.length >= 2) return { label: 'Remetente', name };
  }

  // Cartão / Débito / Estabelecimento
  const cleaned = stripTrailingDate(
    raw
      .replace(/^COMPRA\s+CART[ÃA]O(?:\s+DEB\s+MC|\s+MAESTRO)?\s+\d{2}\/\d{2}\s+/i, '')
      .replace(/^(?:PAG\*|MP\s*\*|IFD\*|IFD\.|ZIG\*|MEP\*|JIM\s+COM\*|TUNA\s*\*|FROGPAY\*|PAG\.)\s*/i, ''),
  );
  const normCleaned = normalizeText(cleaned);
  if (!cleaned || cleaned.length < 2 || GENERIC_MERCHANT_SIGNATURES.has(normCleaned)) {
    return null;
  }
  return {
    label: tx.type === 'income' ? 'Origem' : 'Estabelecimento',
    name: cleaned,
  };
}

/**
 * Constrói em tempo de execução (100% privado no navegador) uma memória de
 * `assinatura_do_estabelecimento -> categoria` usando histórico legado (2019–2025)
 * e edições manuais do usuário (peso 3x maior), respeitando `noAutoLearnPatterns`.
 */
export function buildLearnedMerchantMap(
  rawTransactions: RawParsedTransaction[],
  manualOverrides: Record<string, ManualTransactionOverride>,
  noAutoLearnPatterns?: string[],
): Map<string, string> {
  const votes = new Map<string, Map<string, number>>();

  const addVote = (sig: string, category: string, weight: number) => {
    const normCat = normalizeText(category);
    if (IGNORED_LEARNING_CATEGORIES.has(normCat)) return;
    let bucket = votes.get(sig);
    if (!bucket) {
      bucket = new Map<string, number>();
      votes.set(sig, bucket);
    }
    bucket.set(category, (bucket.get(category) ?? 0) + weight);
  };

  for (const raw of rawTransactions) {
    if (raw.type !== 'expense') continue;
    if (matchesNoAutoLearn(raw.description, noAutoLearnPatterns)) continue;
    if (matchesGenericNonLearnable(raw.description)) continue;
    const sig = extractMerchantSignature(raw.description);
    if (!sig) continue;

    const manualCat = manualOverrides[raw.id]?.category?.trim();
    if (manualCat) {
      addVote(sig, manualCat, 3);
      continue;
    }

    const legacyInfo = normalizeLegacyCategory(raw.legacyCategory);
    if (legacyInfo.category && !legacyInfo.forceIgnore) {
      addVote(sig, legacyInfo.category, 1);
    }
  }

  const resolved = new Map<string, string>();
  for (const [sig, bucket] of votes.entries()) {
    let bestCat = '';
    let bestScore = 0;
    for (const [cat, score] of bucket.entries()) {
      if (score > bestScore) {
        bestScore = score;
        bestCat = cat;
      }
    }
    if (bestCat) {
      resolved.set(sig, bestCat);
    }
  }

  return resolved;
}

export interface LearnableRuleCandidate {
  pattern: string;
  category: string;
  matchCount: number;
  sampleDescription: string;
}

/**
 * Descobre padrões aprendidos no histórico/edições que ainda não possuem
 * uma regra explícita ativa, para o usuário consolidar em `minhas-financas-sync.json`.
 */
export function extractLearnableRules(
  rawTransactions: RawParsedTransaction[],
  existingRules: CategoryRule[],
  manualOverrides: Record<string, ManualTransactionOverride>,
  noAutoLearnPatterns?: string[],
): LearnableRuleCandidate[] {
  const learnedMap = buildLearnedMerchantMap(rawTransactions, manualOverrides, noAutoLearnPatterns);
  const stats = new Map<string, { category: string; count: number; sample: string }>();

  for (const raw of rawTransactions) {
    if (raw.type !== 'expense') continue;
    if (matchesNoAutoLearn(raw.description, noAutoLearnPatterns)) continue;
    if (matchesGenericNonLearnable(raw.description)) continue;
    const sig = extractMerchantSignature(raw.description);
    if (!sig) continue;
    const learnedCat = learnedMap.get(sig);
    if (!learnedCat) continue;

    // Pula padrões já cobertos por alguma regra explícita ativa
    if (findMatchingRule(raw.description, existingRules)) continue;

    const existing = stats.get(sig);
    if (existing) {
      existing.count += 1;
    } else {
      stats.set(sig, {
        category: learnedCat,
        count: 1,
        sample: raw.description,
      });
    }
  }

  return Array.from(stats.entries())
    .map(([pattern, info]) => ({
      pattern,
      category: info.category,
      matchCount: info.count,
      sampleDescription: info.sample,
    }))
    .sort((a, b) => b.matchCount - a.matchCount || a.pattern.localeCompare(b.pattern, 'pt-BR'));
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
  const noAutoLearnPatterns = settings.noAutoLearnPatterns ?? [];
  const learnedMap = buildLearnedMerchantMap(rawTransactions, manualOverrides, noAutoLearnPatterns);

  return rawTransactions
    .map<Transaction>((raw) => {
      const accountId = resolveTransactionAccountId(raw, accounts);
      const isCard = isCreditCardTx({ ...raw, accountId }, accounts);
      const paymentMethod = detectPaymentMethod(raw, isCard);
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
        } else if (
          raw.type === 'expense' &&
          !matchesNoAutoLearn(raw.description, noAutoLearnPatterns) &&
          !matchesGenericNonLearnable(raw.description)
        ) {
          const sig = extractMerchantSignature(raw.description);
          const learned = sig ? learnedMap.get(sig) : undefined;
          if (learned) {
            category = learned;
            categorySource = 'learned';
          } else {
            category = fallbackCategoryFor(raw);
            categorySource = 'fallback';
          }
        } else {
          category = fallbackCategoryFor(raw);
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
        paymentMethod,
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
