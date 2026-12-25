import { APP_VERSION, DEFAULT_SETTINGS } from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  mergeAccounts,
  sanitizeAccount,
  syncLegacyDriveFolders,
} from '@/services/accounts/accountRegistry';
import {
  mergeGoals,
  mergeManualOverrides,
  pruneOldGoalTombstones,
} from '@/services/sync/syncOrchestrator';
import type {
  CategoryRule,
  FinancialAccount,
  FinancialGoal,
  ManualTransactionOverride,
  UserSettings,
} from '@/types/schemas';

export const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024;

export const FORBIDDEN_SECRET_KEYS = new Set<string>([
  'accessToken',
  'access_token',
  'refreshToken',
  'refresh_token',
  'idToken',
  'id_token',
  'token',
  'password',
  'senha',
  'secret',
  'clientSecret',
  'cpf',
  'cnpj',
  'cvv',
  'cvc',
  'cardNumber',
  'fullCardNumber',
  'accountNumber',
  'agencia',
  'agency',
]);

export interface SafeBackupSettings extends Omit<UserSettings, 'allowedEmail'> {
  accounts: FinancialAccount[];
}

export interface SafeBackupPayload {
  schemaVersion: '1.0.0';
  appVersion: string;
  exportedAt: string;
  settings: SafeBackupSettings;
  categoryRules: CategoryRule[];
  manualOverrides: Record<string, ManualTransactionOverride>;
  goals: FinancialGoal[];
}

export interface BackupImportPreview {
  payload: SafeBackupPayload;
  warnings: string[];
  counts: {
    accounts: number;
    categoryRules: number;
    manualOverrides: number;
    goals: number;
  };
}

export type BackupParseResult =
  | { ok: true; preview: BackupImportPreview }
  | { ok: false; error: string };

function findForbiddenKeysRecursive(value: unknown, found: Set<string>, depth = 0): void {
  if (depth > 8 || value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) {
      findForbiddenKeysRecursive(item, found, depth + 1);
    }
    return;
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_SECRET_KEYS.has(key)) {
      found.add(key);
    }
    findForbiddenKeysRecursive(child, found, depth + 1);
  }
}

function sanitizeCategoryRule(raw: unknown): CategoryRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<CategoryRule>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : '';
  const pattern = typeof r.pattern === 'string' && r.pattern.trim() ? r.pattern.trim() : '';
  const category = typeof r.category === 'string' && r.category.trim() ? r.category.trim() : '';
  if (!id || !pattern || !category) return null;

  const matchType: CategoryRule['matchType'] =
    r.matchType === 'startsWith' || r.matchType === 'regex' ? r.matchType : 'contains';
  const priority =
    typeof r.priority === 'number' && Number.isFinite(r.priority)
      ? Math.min(999, Math.max(0, Math.round(r.priority)))
      : 50;

  return {
    id,
    pattern,
    matchType,
    category,
    priority,
    enabled: r.enabled !== false,
  };
}

function sanitizeManualOverrides(raw: unknown): Record<string, ManualTransactionOverride> {
  const out: Record<string, ManualTransactionOverride> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;

  for (const [txId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!txId.trim() || !val || typeof val !== 'object') continue;
    const entry = val as Partial<ManualTransactionOverride>;
    if (typeof entry.updatedAt !== 'string' || !entry.updatedAt.trim()) continue;

    const clean: ManualTransactionOverride = { updatedAt: entry.updatedAt };
    if (typeof entry.category === 'string' && entry.category.trim()) {
      clean.category = entry.category.trim();
    }
    if (typeof entry.isIgnored === 'boolean') {
      clean.isIgnored = entry.isIgnored;
    }
    if (
      entry.auditDecision === 'approved' ||
      entry.auditDecision === 'corrected' ||
      entry.auditDecision === 'rejected'
    ) {
      clean.auditDecision = entry.auditDecision;
      if (
        entry.auditDecision === 'corrected' &&
        typeof entry.correctedAmount === 'number' &&
        Number.isFinite(entry.correctedAmount) &&
        entry.correctedAmount > 0
      ) {
        clean.correctedAmount = entry.correctedAmount;
      }
    }
    if (
      entry.investmentFlow === 'contribution' ||
      entry.investmentFlow === 'redemption' ||
      entry.investmentFlow === 'none'
    ) {
      clean.investmentFlow = entry.investmentFlow;
    }
    out[txId] = clean;
  }
  return out;
}

function sanitizeGoal(raw: unknown): FinancialGoal | null {
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as Partial<FinancialGoal>;
  const id = typeof g.id === 'string' && g.id.trim() ? g.id.trim() : '';
  const title = typeof g.title === 'string' && g.title.trim() ? g.title.trim() : '';
  if (!id || !title) return null;
  if (typeof g.targetAmount !== 'number' || !Number.isFinite(g.targetAmount) || g.targetAmount <= 0) {
    return null;
  }

  const priority: FinancialGoal['priority'] =
    g.priority === 'alta' || g.priority === 'baixa' ? g.priority : 'media';

  const clean: FinancialGoal = {
    id,
    title,
    targetAmount: g.targetAmount,
    currentAmount:
      typeof g.currentAmount === 'number' && Number.isFinite(g.currentAmount) && g.currentAmount >= 0
        ? g.currentAmount
        : 0,
    priority,
  };

  if (typeof g.monthlyContribution === 'number' && Number.isFinite(g.monthlyContribution) && g.monthlyContribution >= 0) {
    clean.monthlyContribution = g.monthlyContribution;
  }
  if (typeof g.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(g.targetDate)) {
    clean.targetDate = g.targetDate;
  }
  if (typeof g.annualYieldPct === 'number' && Number.isFinite(g.annualYieldPct) && g.annualYieldPct >= 0) {
    clean.annualYieldPct = Math.min(100, g.annualYieldPct);
  }
  if (typeof g.icon === 'string' && g.icon.trim()) clean.icon = g.icon.trim();
  if (typeof g.imageUrl === 'string' && /^https?:\/\//i.test(g.imageUrl.trim())) {
    clean.imageUrl = g.imageUrl.trim();
  }
  if (typeof g.imageDriveFileId === 'string' && g.imageDriveFileId.trim()) {
    clean.imageDriveFileId = g.imageDriveFileId.trim();
  }
  if (typeof g.trackRealBalance === 'boolean') clean.trackRealBalance = g.trackRealBalance;
  if (
    g.allocationMode === 'manual' ||
    g.allocationMode === 'account' ||
    g.allocationMode === 'runway_surplus'
  ) {
    clean.allocationMode = g.allocationMode;
  }
  if (typeof g.linkedAccountId === 'string' && g.linkedAccountId.trim()) {
    clean.linkedAccountId = g.linkedAccountId.trim();
  }
  if (typeof g.notes === 'string' && g.notes.trim()) clean.notes = g.notes.trim();
  if (typeof g.createdAt === 'string' && g.createdAt.trim()) clean.createdAt = g.createdAt;
  if (typeof g.updatedAt === 'string' && g.updatedAt.trim()) clean.updatedAt = g.updatedAt;
  if (typeof g.deletedAt === 'string' && g.deletedAt.trim()) clean.deletedAt = g.deletedAt;

  return clean;
}

function sanitizeSafeSettings(raw: unknown): SafeBackupSettings {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<UserSettings>;
  const driveFolders = {
    bradesco:
      typeof s.driveFolders?.bradesco === 'string' && s.driveFolders.bradesco.trim()
        ? s.driveFolders.bradesco.trim()
        : DEFAULT_SETTINGS.driveFolders.bradesco,
    santanderAccount:
      typeof s.driveFolders?.santanderAccount === 'string' && s.driveFolders.santanderAccount.trim()
        ? s.driveFolders.santanderAccount.trim()
        : DEFAULT_SETTINGS.driveFolders.santanderAccount,
    santanderCard:
      typeof s.driveFolders?.santanderCard === 'string' && s.driveFolders.santanderCard.trim()
        ? s.driveFolders.santanderCard.trim()
        : DEFAULT_SETTINGS.driveFolders.santanderCard,
  };

  const accountsRaw = Array.isArray(s.accounts)
    ? s.accounts.map((a) => sanitizeAccount(a)).filter((a): a is FinancialAccount => a !== null)
    : [];
  const mergedForDefaults: UserSettings = {
    ...DEFAULT_SETTINGS,
    driveFolders,
    accounts: accountsRaw.length > 0 ? accountsRaw : undefined,
  };
  const accounts = ensureAccountsFromSettings(mergedForDefaults);

  return {
    theme: s.theme === 'light' || s.theme === 'dark' || s.theme === 'system' ? s.theme : DEFAULT_SETTINGS.theme,
    glassPreset:
      s.glassPreset === 'frosted' ||
      s.glassPreset === 'subtle' ||
      s.glassPreset === 'balanced' ||
      s.glassPreset === 'liquid'
        ? s.glassPreset
        : DEFAULT_SETTINGS.glassPreset,
    glassIntensity:
      typeof s.glassIntensity === 'number' && Number.isFinite(s.glassIntensity)
        ? Math.min(100, Math.max(0, Math.round(s.glassIntensity)))
        : DEFAULT_SETTINGS.glassIntensity,
    privacyMode: typeof s.privacyMode === 'boolean' ? s.privacyMode : DEFAULT_SETTINGS.privacyMode,
    fiscalStartDay:
      typeof s.fiscalStartDay === 'number' && Number.isFinite(s.fiscalStartDay)
        ? Math.min(28, Math.max(1, Math.round(s.fiscalStartDay)))
        : DEFAULT_SETTINGS.fiscalStartDay,
    cardFiscalBasis:
      s.cardFiscalBasis === 'purchase_date' || s.cardFiscalBasis === 'invoice_month'
        ? s.cardFiscalBasis
        : DEFAULT_SETTINGS.cardFiscalBasis,
    paretoScope: s.paretoScope === 'all' || s.paretoScope === 'card' ? s.paretoScope : DEFAULT_SETTINGS.paretoScope,
    syncFolderName:
      typeof s.syncFolderName === 'string' && s.syncFolderName.trim()
        ? s.syncFolderName.trim()
        : DEFAULT_SETTINGS.syncFolderName,
    legacySheetName:
      typeof s.legacySheetName === 'string' && s.legacySheetName.trim()
        ? s.legacySheetName.trim()
        : DEFAULT_SETTINGS.legacySheetName,
    driveFolders: syncLegacyDriveFolders(accounts, driveFolders),
    accounts,
    fixedCostCategories: Array.isArray(s.fixedCostCategories)
      ? s.fixedCostCategories.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
      : [...DEFAULT_SETTINGS.fixedCostCategories],
    ignorePatterns: Array.isArray(s.ignorePatterns)
      ? s.ignorePatterns.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      : [...DEFAULT_SETTINGS.ignorePatterns],
    allocationRule:
      s.allocationRule &&
      typeof s.allocationRule.essentialsPct === 'number' &&
      typeof s.allocationRule.lifestylePct === 'number' &&
      typeof s.allocationRule.savingsPct === 'number'
        ? {
            essentialsPct: Math.min(100, Math.max(0, s.allocationRule.essentialsPct)),
            lifestylePct: Math.min(100, Math.max(0, s.allocationRule.lifestylePct)),
            savingsPct: Math.min(100, Math.max(0, s.allocationRule.savingsPct)),
          }
        : { ...(DEFAULT_SETTINGS.allocationRule ?? { essentialsPct: 50, lifestylePct: 20, savingsPct: 30 }) },
    essentialCategories: Array.isArray(s.essentialCategories)
      ? s.essentialCategories.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
      : [...(DEFAULT_SETTINGS.essentialCategories ?? [])],
    investmentContributionPatterns: Array.isArray(s.investmentContributionPatterns)
      ? s.investmentContributionPatterns.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      : [...(DEFAULT_SETTINGS.investmentContributionPatterns ?? [])],
    investmentRedemptionPatterns: Array.isArray(s.investmentRedemptionPatterns)
      ? s.investmentRedemptionPatterns.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      : [...(DEFAULT_SETTINGS.investmentRedemptionPatterns ?? [])],
    categoryBudgets: (() => {
      const out: Record<string, number> = {};
      if (s.categoryBudgets && typeof s.categoryBudgets === 'object' && !Array.isArray(s.categoryBudgets)) {
        for (const [k, v] of Object.entries(s.categoryBudgets)) {
          if (k.trim() && typeof v === 'number' && Number.isFinite(v) && v > 0) {
            out[k.trim()] = Math.round(v * 100) / 100;
          }
        }
      }
      return out;
    })(),
    runwayTargetMonths:
      typeof s.runwayTargetMonths === 'number' && Number.isFinite(s.runwayTargetMonths)
        ? Math.min(12, Math.max(3, Math.round(s.runwayTargetMonths)))
        : DEFAULT_SETTINGS.runwayTargetMonths ?? 6,
  };
}

/**
 * Gera um espelho seguro de `minhas-financas-sync.json` sem e-mail autorizado,
 * sem tokens OAuth, sem dados bancários sensíveis e sem extratos brutos.
 */
export function buildSafeBackupExport(params: {
  settings: UserSettings;
  categoryRules: CategoryRule[];
  manualOverrides: Record<string, ManualTransactionOverride>;
  goals: FinancialGoal[];
}): SafeBackupPayload {
  const safeSettings = sanitizeSafeSettings(params.settings);
  const categoryRules = params.categoryRules
    .map((r) => sanitizeCategoryRule(r))
    .filter((r): r is CategoryRule => r !== null);
  const manualOverrides = sanitizeManualOverrides(params.manualOverrides);
  const goals = pruneOldGoalTombstones(
    params.goals.map((g) => sanitizeGoal(g)).filter((g): g is FinancialGoal => g !== null),
  );

  return {
    schemaVersion: '1.0.0',
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    settings: safeSettings,
    categoryRules,
    manualOverrides,
    goals,
  };
}

export function validateAndParseBackupJson(rawText: string): BackupParseResult {
  if (rawText.length > MAX_BACKUP_FILE_BYTES) {
    return { ok: false, error: 'Arquivo maior que 5 MB. Importe apenas o backup de configurações (sem extratos brutos).' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'O arquivo não é um JSON válido.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Formato inválido: a raiz do arquivo precisa ser um objeto JSON.' };
  }

  const root = parsed as Record<string, unknown>;
  if (root.schemaVersion !== '1.0.0') {
    return {
      ok: false,
      error: `Versão de schema não suportada (${String(root.schemaVersion ?? 'ausente')}). Esperado: 1.0.0.`,
    };
  }

  const warnings: string[] = [];
  const forbiddenFound = new Set<string>();
  findForbiddenKeysRecursive(root, forbiddenFound);
  if (forbiddenFound.size > 0) {
    warnings.push(
      `Campos sensíveis detectados e descartados com segurança: ${Array.from(forbiddenFound).join(', ')}.`,
    );
  }

  if ('transactions' in root || 'parsedFiles' in root || 'rawTransactions' in root) {
    warnings.push(
      'Dados de extratos/transações encontrados no arquivo foram ignorados (este backup importa apenas contas, preferências, regras, ajustes e metas).',
    );
  }

  if (root.settings && typeof root.settings === 'object' && 'allowedEmail' in (root.settings as object)) {
    warnings.push('O campo allowedEmail foi ignorado: seu e-mail autorizado local é sempre preservado.');
  }

  const safeSettings = sanitizeSafeSettings(root.settings);
  const categoryRules = Array.isArray(root.categoryRules)
    ? root.categoryRules
        .map((r) => sanitizeCategoryRule(r))
        .filter((r): r is CategoryRule => r !== null)
    : [];
  const manualOverrides = sanitizeManualOverrides(root.manualOverrides);
  const goals = Array.isArray(root.goals)
    ? root.goals.map((g) => sanitizeGoal(g)).filter((g): g is FinancialGoal => g !== null)
    : [];

  return {
    ok: true,
    preview: {
      payload: {
        schemaVersion: '1.0.0',
        appVersion: typeof root.appVersion === 'string' ? root.appVersion : APP_VERSION,
        exportedAt: typeof root.exportedAt === 'string' ? root.exportedAt : new Date().toISOString(),
        settings: safeSettings,
        categoryRules,
        manualOverrides,
        goals,
      },
      warnings,
      counts: {
        accounts: safeSettings.accounts.length,
        categoryRules: categoryRules.length,
        manualOverrides: Object.keys(manualOverrides).length,
        goals: goals.filter((g) => !g.deletedAt).length,
      },
    },
  };
}

export function mergeCategoryRules(
  local: CategoryRule[],
  incoming: CategoryRule[],
): CategoryRule[] {
  const byKey = new Map<string, CategoryRule>();
  const ruleKey = (r: CategoryRule) => `${r.pattern.trim().toLowerCase()}|${r.matchType}`;

  for (const r of local) byKey.set(ruleKey(r), r);
  for (const r of incoming) {
    if (!byKey.has(ruleKey(r))) {
      byKey.set(ruleKey(r), r);
    }
  }
  return Array.from(byKey.values());
}

export function applyBackupToState(
  current: {
    settings: UserSettings;
    categoryRules: CategoryRule[];
    manualOverrides: Record<string, ManualTransactionOverride>;
    goals: FinancialGoal[];
  },
  incoming: SafeBackupPayload,
  mode: 'merge' | 'replace',
): {
  settings: UserSettings;
  categoryRules: CategoryRule[];
  manualOverrides: Record<string, ManualTransactionOverride>;
  goals: FinancialGoal[];
} {
  // Regra de segurança: allowedEmail local NUNCA é sobrescrito por backup importado
  const lockedAllowedEmail = current.settings.allowedEmail;
  const localAccounts = ensureAccountsFromSettings(current.settings);

  if (mode === 'replace') {
    const nextAccounts = incoming.settings.accounts;
    return {
      settings: {
        ...incoming.settings,
        allowedEmail: lockedAllowedEmail,
        accounts: nextAccounts,
        driveFolders: syncLegacyDriveFolders(nextAccounts, incoming.settings.driveFolders),
      },
      categoryRules: incoming.categoryRules,
      manualOverrides: incoming.manualOverrides,
      goals: incoming.goals,
    };
  }

  const mergedAccounts = mergeAccounts(localAccounts, incoming.settings.accounts);
  const fixedSet = new Set([
    ...current.settings.fixedCostCategories,
    ...incoming.settings.fixedCostCategories,
  ]);
  const ignoreSet = new Set([
    ...current.settings.ignorePatterns,
    ...incoming.settings.ignorePatterns,
  ]);
  const essentialSet = new Set([
    ...(current.settings.essentialCategories ?? []),
    ...(incoming.settings.essentialCategories ?? []),
  ]);
  const contribSet = new Set([
    ...(current.settings.investmentContributionPatterns ?? []),
    ...(incoming.settings.investmentContributionPatterns ?? []),
  ]);
  const redempSet = new Set([
    ...(current.settings.investmentRedemptionPatterns ?? []),
    ...(incoming.settings.investmentRedemptionPatterns ?? []),
  ]);
  const mergedBudgets = {
    ...(current.settings.categoryBudgets ?? {}),
    ...(incoming.settings.categoryBudgets ?? {}),
  };

  return {
    settings: {
      ...current.settings,
      fiscalStartDay: incoming.settings.fiscalStartDay,
      cardFiscalBasis: incoming.settings.cardFiscalBasis,
      paretoScope: incoming.settings.paretoScope,
      syncFolderName: incoming.settings.syncFolderName,
      legacySheetName: incoming.settings.legacySheetName,
      accounts: mergedAccounts,
      driveFolders: syncLegacyDriveFolders(mergedAccounts, current.settings.driveFolders),
      fixedCostCategories: Array.from(fixedSet),
      ignorePatterns: Array.from(ignoreSet),
      allocationRule: incoming.settings.allocationRule ?? current.settings.allocationRule,
      essentialCategories: Array.from(essentialSet),
      investmentContributionPatterns: Array.from(contribSet),
      investmentRedemptionPatterns: Array.from(redempSet),
      categoryBudgets: mergedBudgets,
      runwayTargetMonths: incoming.settings.runwayTargetMonths ?? current.settings.runwayTargetMonths,
      allowedEmail: lockedAllowedEmail,
    },
    categoryRules: mergeCategoryRules(current.categoryRules, incoming.categoryRules),
    manualOverrides: mergeManualOverrides(current.manualOverrides, incoming.manualOverrides),
    goals: mergeGoals(current.goals, incoming.goals),
  };
}
