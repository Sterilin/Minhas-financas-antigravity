import { SOURCE_LABELS } from '@/config/appConfig';
import type {
  AccountColorToken,
  AccountKind,
  AccountParserId,
  DriveFolderConfig,
  FinancialAccount,
  Transaction,
  TransactionSource,
  UserSettings,
} from '@/types/schemas';

export const INSTITUTION_PRESETS = [
  'Bradesco',
  'Santander',
  'Itaú',
  'Nubank',
  'Inter',
  'C6 Bank',
  'BTG Pactual',
  'Banco do Brasil',
  'Caixa',
  'XP',
  'Outra',
] as const;

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
  checking: 'Conta Corrente',
  credit_card: 'Cartão de Crédito',
  investment: 'Poupança / Investimento',
};

export const ACCOUNT_PARSER_LABELS: Record<AccountParserId, string> = {
  bradesco_pdf: 'PDF Bradesco Celular',
  santander_account_pdf: 'PDF Santander Extrato',
  santander_card_pdf: 'PDF Fatura Cartão Santander',
  ofx_csv_generic: 'Genérico OFX / CSV (qualquer banco)',
};

export const ACCOUNT_COLOR_OPTIONS: Array<{
  token: AccountColorToken;
  label: string;
  cssVar: string;
}> = [
  { token: 'balance', label: 'Azul', cssVar: 'var(--color-balance)' },
  { token: 'income', label: 'Verde', cssVar: 'var(--color-income)' },
  { token: 'expense', label: 'Vermelho', cssVar: 'var(--color-expense)' },
  { token: 'warning', label: 'Âmbar', cssVar: 'var(--color-warning)' },
  { token: 'neutral', label: 'Grafite', cssVar: 'var(--text-secondary)' },
];

export const DEFAULT_ACCOUNT_IDS = new Set(['bradesco', 'santander_account', 'santander_card']);

const VALID_KINDS = new Set<AccountKind>(['checking', 'credit_card', 'investment']);
const VALID_PARSERS = new Set<AccountParserId>([
  'bradesco_pdf',
  'santander_account_pdf',
  'santander_card_pdf',
  'ofx_csv_generic',
]);
const VALID_COLORS = new Set<AccountColorToken>([
  'balance',
  'income',
  'expense',
  'warning',
  'neutral',
]);

export function buildDefaultAccounts(folders: DriveFolderConfig): FinancialAccount[] {
  return [
    {
      id: 'bradesco',
      name: 'Banco Bradesco',
      institution: 'Bradesco',
      kind: 'checking',
      parser: 'bradesco_pdf',
      driveFolderId: extractDriveFolderId(folders.bradesco),
      includeInRealBalance: true,
      archived: false,
      colorToken: 'expense',
    },
    {
      id: 'santander_account',
      name: 'Santander Conta',
      institution: 'Santander',
      kind: 'checking',
      parser: 'santander_account_pdf',
      driveFolderId: extractDriveFolderId(folders.santanderAccount),
      includeInRealBalance: true,
      archived: false,
      colorToken: 'income',
    },
    {
      id: 'santander_card',
      name: 'Cartão Santander',
      institution: 'Santander',
      kind: 'credit_card',
      parser: 'santander_card_pdf',
      driveFolderId: extractDriveFolderId(folders.santanderCard),
      includeInRealBalance: false,
      archived: false,
      colorToken: 'balance',
    },
  ];
}

/**
 * Extrai o ID limpo de uma pasta do Google Drive tanto a partir do link completo
 * quanto de um ID colado diretamente.
 */
export function extractDriveFolderId(rawInput?: string): string {
  if (!rawInput || typeof rawInput !== 'string') return '';
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch?.[1]) return folderMatch[1];

  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (queryMatch?.[1]) return queryMatch[1];

  if (/^[a-zA-Z0-9_-]{8,}$/.test(trimmed)) return trimmed;
  return '';
}

/**
 * Validação estrita de privacidade: aceita SOMENTE 4 dígitos numéricos.
 * Nunca trunca nem salva número completo de cartão, CVV, agência ou conta.
 */
export function sanitizeCardLast4(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return /^\d{4}$/.test(trimmed) ? trimmed : undefined;
}

export function sanitizeAccount(raw: Partial<FinancialAccount>): FinancialAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 80) : '';
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : '';
  const institution =
    typeof raw.institution === 'string' && raw.institution.trim().length > 0
      ? raw.institution.trim().slice(0, 60)
      : 'Banco';

  if (!id || !name) return null;

  const kind: AccountKind =
    raw.kind && VALID_KINDS.has(raw.kind) ? raw.kind : 'checking';

  const defaultParser: AccountParserId =
    kind === 'credit_card' ? 'ofx_csv_generic' : 'ofx_csv_generic';
  const parser: AccountParserId =
    raw.parser && VALID_PARSERS.has(raw.parser) ? raw.parser : defaultParser;

  const colorToken: AccountColorToken =
    raw.colorToken && VALID_COLORS.has(raw.colorToken)
      ? raw.colorToken
      : kind === 'credit_card'
        ? 'balance'
        : kind === 'investment'
          ? 'warning'
          : 'income';

  const cleanDriveId = extractDriveFolderId(raw.driveFolderId);
  const cleanLast4 = kind === 'credit_card' ? sanitizeCardLast4(raw.cardLast4) : undefined;

  const out: FinancialAccount = {
    id,
    name,
    institution,
    kind,
    parser,
    includeInRealBalance: kind === 'credit_card' ? false : Boolean(raw.includeInRealBalance),
    archived: Boolean(raw.archived),
    colorToken,
  };

  if (cleanDriveId) out.driveFolderId = cleanDriveId;
  if (cleanLast4) out.cardLast4 = cleanLast4;
  if (typeof raw.createdAt === 'string' && raw.createdAt.trim()) out.createdAt = raw.createdAt;
  if (typeof raw.updatedAt === 'string' && raw.updatedAt.trim()) out.updatedAt = raw.updatedAt;

  return out;
}

export function ensureAccountsFromSettings(settings: UserSettings): FinancialAccount[] {
  if (Array.isArray(settings.accounts) && settings.accounts.length > 0) {
    const seen = new Set<string>();
    const list: FinancialAccount[] = [];
    for (const raw of settings.accounts) {
      const clean = sanitizeAccount(raw);
      if (clean && !seen.has(clean.id)) {
        seen.add(clean.id);
        list.push(clean);
      }
    }
    if (list.length > 0) return list;
  }
  return buildDefaultAccounts(settings.driveFolders);
}

/**
 * Mantém `settings.driveFolders` sincronizado com as 3 contas canônicas para
 * preservar compatibilidade com backups antigos.
 */
export function syncLegacyDriveFolders(
  accounts: FinancialAccount[],
  fallback: DriveFolderConfig,
): DriveFolderConfig {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  return {
    bradesco: byId.get('bradesco')?.driveFolderId ?? fallback.bradesco,
    santanderAccount: byId.get('santander_account')?.driveFolderId ?? fallback.santanderAccount,
    santanderCard: byId.get('santander_card')?.driveFolderId ?? fallback.santanderCard,
  };
}

export function mergeAccounts(
  local: FinancialAccount[],
  remote: FinancialAccount[],
): FinancialAccount[] {
  const map = new Map<string, FinancialAccount>();
  const getTs = (a: FinancialAccount): string => a.updatedAt ?? a.createdAt ?? '';

  for (const raw of local) {
    const clean = sanitizeAccount(raw);
    if (clean) map.set(clean.id, clean);
  }
  for (const raw of remote) {
    const clean = sanitizeAccount(raw);
    if (!clean) continue;
    const existing = map.get(clean.id);
    if (!existing || getTs(clean) >= getTs(existing)) {
      map.set(clean.id, clean);
    }
  }
  return Array.from(map.values());
}

export function defaultSourceForAccount(account: FinancialAccount): TransactionSource {
  if (account.parser === 'bradesco_pdf') return 'bradesco';
  if (account.parser === 'santander_account_pdf') return 'santander_account';
  if (account.parser === 'santander_card_pdf') return 'santander_card';
  return account.kind === 'credit_card' ? 'generic_card' : 'generic_account';
}

export function resolveTransactionAccountId(
  tx: Pick<Transaction, 'accountId' | 'source' | 'cardLast4'>,
  accounts: FinancialAccount[],
): string {
  // Permite separar automaticamente múltiplos cartões que compartilham a mesma pasta/PDF
  if (tx.cardLast4) {
    const matchingCards = accounts.filter(
      (a) => a.kind === 'credit_card' && a.cardLast4 === tx.cardLast4,
    );
    if (matchingCards.length > 0) {
      const exactId = tx.accountId ? matchingCards.find((a) => a.id === tx.accountId) : undefined;
      if (exactId) return exactId.id;
      const bySource = matchingCards.find((a) => defaultSourceForAccount(a) === tx.source);
      return (bySource ?? matchingCards[0]).id;
    }
  }

  if (tx.accountId && tx.accountId.trim()) {
    return tx.accountId;
  }

  return tx.source;
}

export function isCreditCardTx(
  tx: Pick<Transaction, 'accountId' | 'source' | 'cardLast4'>,
  accounts?: FinancialAccount[],
): boolean {
  if (accounts && accounts.length > 0) {
    const accId = resolveTransactionAccountId(tx, accounts);
    const acc = accounts.find((a) => a.id === accId);
    if (acc) return acc.kind === 'credit_card';
  }
  return tx.source === 'santander_card' || tx.source === 'generic_card';
}

export function getBalanceAccounts(accounts: FinancialAccount[]): FinancialAccount[] {
  return accounts.filter((a) => a.kind !== 'credit_card' && a.includeInRealBalance);
}

export function getAccountLabel(
  accountIdOrSource: string,
  accounts: FinancialAccount[],
): string {
  const found = accounts.find((a) => a.id === accountIdOrSource);
  if (found) {
    return found.cardLast4 ? `${found.name} ••${found.cardLast4}` : found.name;
  }
  return SOURCE_LABELS[accountIdOrSource as TransactionSource] ?? accountIdOrSource;
}

export function getAccountDotCssVar(colorToken?: AccountColorToken): string {
  const found = ACCOUNT_COLOR_OPTIONS.find((opt) => opt.token === colorToken);
  return found ? found.cssVar : 'var(--color-balance)';
}

export function suggestParserForAccount(
  institution: string,
  kind: AccountKind,
): AccountParserId {
  const norm = institution.trim().toLowerCase();
  if (norm.includes('bradesco') && kind !== 'credit_card') return 'bradesco_pdf';
  if (norm.includes('santander') && kind === 'credit_card') return 'santander_card_pdf';
  if (norm.includes('santander') && kind !== 'credit_card') return 'santander_account_pdf';
  return 'ofx_csv_generic';
}
