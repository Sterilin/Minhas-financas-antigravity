import {
  APP_VERSION,
  DEFAULT_CATEGORY_DEFINITIONS,
  DEFAULT_CATEGORY_GROUPS,
  DEFAULT_HOME_PLAN_STATE,
  DEFAULT_PORTFOLIO_STATE,
  DEFAULT_SETTINGS,
} from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  mergeAccounts,
  sanitizeAccount,
  syncLegacyDriveFolders,
} from '@/services/accounts/accountRegistry';
import {
  COLOR_FAMILY_ORDER,
  normalizeHex,
} from '@/services/analytics/categoryColors';
import {
  ASSET_CLASS_ORDER,
  normalizePortfolioTargets,
} from '@/services/analytics/portfolioStats';
import {
  mergeGoals,
  mergeHomePlanStates,
  mergeManualOverrides,
  mergePortfolioStates,
  pruneOldGoalTombstones,
} from '@/services/sync/syncOrchestrator';
import type {
  CategoryDefinition,
  CategoryGroup,
  CategoryRule,
  ColorFamilyId,
  FinancialAccount,
  FinancialGoal,
  HomePlanState,
  HomeScenario,
  ManualTransactionOverride,
  PortfolioAsset,
  PortfolioSnapshot,
  PortfolioState,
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
  portfolio?: PortfolioState;
  homePlan?: HomePlanState;
}

export interface BackupImportPreview {
  payload: SafeBackupPayload;
  warnings: string[];
  counts: {
    accounts: number;
    categoryRules: number;
    manualOverrides: number;
    goals: number;
    portfolioAssets: number;
    homeScenarios: number;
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
    g.allocationMode === 'runway_surplus' ||
    g.allocationMode === 'portfolio_bucket'
  ) {
    clean.allocationMode = g.allocationMode;
  }
  if (typeof g.linkedAccountId === 'string' && g.linkedAccountId.trim()) {
    clean.linkedAccountId = g.linkedAccountId.trim();
  }
  if (g.linkedBucket === 'reserve' || g.linkedBucket === 'housing' || g.linkedBucket === 'long_term') {
    clean.linkedBucket = g.linkedBucket;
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
    noAutoLearnPatterns: Array.isArray(s.noAutoLearnPatterns)
      ? s.noAutoLearnPatterns
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .map((p) => p.trim())
      : [],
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
    categoryGroups: sanitizeCategoryGroups(s.categoryGroups),
    categoryDefinitions: sanitizeCategoryDefinitions(s.categoryDefinitions),
  };
}

const VALID_COLOR_FAMILIES = new Set<string>(COLOR_FAMILY_ORDER);

function sanitizeCategoryGroups(raw: unknown): CategoryGroup[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_CATEGORY_GROUPS.map((g) => ({ ...g }));
  }
  const seen = new Set<string>();
  const out: CategoryGroup[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i] as Partial<CategoryGroup> | null;
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : '';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const colorFamily: ColorFamilyId =
      typeof item.colorFamily === 'string' && VALID_COLOR_FAMILIES.has(item.colorFamily)
        ? (item.colorFamily as ColorFamilyId)
        : 'slate';
    const order =
      typeof item.order === 'number' && Number.isFinite(item.order)
        ? Math.max(0, Math.round(item.order))
        : i;
    out.push({ id, name, colorFamily, order });
  }
  return out.length > 0 ? out.sort((a, b) => a.order - b.order) : DEFAULT_CATEGORY_GROUPS.map((g) => ({ ...g }));
}

function sanitizeCategoryDefinitions(raw: unknown): CategoryDefinition[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_CATEGORY_DEFINITIONS.map((d) => ({ ...d }));
  }
  const seen = new Set<string>();
  const out: CategoryDefinition[] = [];
  for (const item of raw as Array<Partial<CategoryDefinition> | null>) {
    if (!item || typeof item !== 'object') continue;
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : '';
    const color = typeof item.color === 'string' ? normalizeHex(item.color) : '';
    if (!name || !color) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const def: CategoryDefinition = { name, color };
    if (typeof item.groupId === 'string' && item.groupId.trim()) {
      def.groupId = item.groupId.trim();
    }
    const darkColor = typeof item.darkColor === 'string' ? normalizeHex(item.darkColor) : '';
    if (darkColor) def.darkColor = darkColor;
    out.push(def);
  }
  return out.length > 0 ? out : DEFAULT_CATEGORY_DEFINITIONS.map((d) => ({ ...d }));
}

const VALID_ASSET_CLASSES = new Set<string>(ASSET_CLASS_ORDER);
const VALID_BUCKETS = new Set<string>(['reserve', 'housing', 'long_term']);
const VALID_LIQUIDITIES = new Set<string>(['d0', 'd1', 'd30', 'maturity']);

function sanitizeNumberMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k.trim() && typeof v === 'number' && Number.isFinite(v)) {
      out[k.trim()] = Math.round(v * 100) / 100;
    }
  }
  return out;
}

function sanitizePortfolioAsset(raw: unknown): PortfolioAsset | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Partial<PortfolioAsset>;
  const id = typeof a.id === 'string' && a.id.trim() ? a.id.trim() : '';
  const name = typeof a.name === 'string' && a.name.trim() ? a.name.trim() : '';
  const institution =
    typeof a.institution === 'string' && a.institution.trim() ? a.institution.trim() : 'Corretora';
  if (!id || !name) return null;

  const assetClass = (
    typeof a.assetClass === 'string' && VALID_ASSET_CLASSES.has(a.assetClass)
      ? a.assetClass
      : 'rf_pos'
  ) as PortfolioAsset['assetClass'];
  const bucket = (
    typeof a.bucket === 'string' && VALID_BUCKETS.has(a.bucket) ? a.bucket : 'long_term'
  ) as PortfolioAsset['bucket'];
  const liquidity = (
    typeof a.liquidity === 'string' && VALID_LIQUIDITIES.has(a.liquidity) ? a.liquidity : 'd1'
  ) as PortfolioAsset['liquidity'];

  const investedAmount =
    typeof a.investedAmount === 'number' && Number.isFinite(a.investedAmount) && a.investedAmount >= 0
      ? Math.round(a.investedAmount * 100) / 100
      : 0;
  const currentValue =
    typeof a.currentValue === 'number' && Number.isFinite(a.currentValue) && a.currentValue >= 0
      ? Math.round(a.currentValue * 100) / 100
      : investedAmount;

  const clean: PortfolioAsset = {
    id,
    name,
    institution,
    assetClass,
    bucket,
    liquidity,
    investedAmount,
    currentValue,
  };

  if (typeof a.maturityDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.maturityDate)) {
    clean.maturityDate = a.maturityDate;
  }
  if (typeof a.notes === 'string' && a.notes.trim()) clean.notes = a.notes.trim();
  if (typeof a.createdAt === 'string' && a.createdAt.trim()) clean.createdAt = a.createdAt;
  if (typeof a.updatedAt === 'string' && a.updatedAt.trim()) clean.updatedAt = a.updatedAt;
  if (typeof a.deletedAt === 'string' && a.deletedAt.trim()) clean.deletedAt = a.deletedAt;

  return clean;
}

function sanitizePortfolioSnapshot(raw: unknown): PortfolioSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<PortfolioSnapshot>;
  if (typeof s.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(s.month)) return null;
  if (typeof s.totalInvested !== 'number' || !Number.isFinite(s.totalInvested) || s.totalInvested < 0) {
    return null;
  }
  if (typeof s.totalValue !== 'number' || !Number.isFinite(s.totalValue) || s.totalValue < 0) {
    return null;
  }

  return {
    month: s.month,
    recordedAt:
      typeof s.recordedAt === 'string' && s.recordedAt.trim()
        ? s.recordedAt
        : new Date().toISOString(),
    totalInvested: Math.round(s.totalInvested * 100) / 100,
    totalValue: Math.round(s.totalValue * 100) / 100,
    byClass: sanitizeNumberMap(s.byClass),
    byBucket: sanitizeNumberMap(s.byBucket),
  };
}

function sanitizePortfolio(raw: unknown): PortfolioState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...DEFAULT_PORTFOLIO_STATE,
      assets: [],
      targetAllocation: { ...DEFAULT_PORTFOLIO_STATE.targetAllocation },
      snapshots: [],
      benchmarks: { ...DEFAULT_PORTFOLIO_STATE.benchmarks },
    };
  }
  const p = raw as Partial<PortfolioState>;
  const assets = Array.isArray(p.assets)
    ? p.assets.map((a) => sanitizePortfolioAsset(a)).filter((a): a is PortfolioAsset => a !== null)
    : [];
  const snapshots = Array.isArray(p.snapshots)
    ? p.snapshots
        .map((s) => sanitizePortfolioSnapshot(s))
        .filter((s): s is PortfolioSnapshot => s !== null)
        .sort((a, b) => a.month.localeCompare(b.month))
    : [];
  const b = (p.benchmarks && typeof p.benchmarks === 'object' ? p.benchmarks : {}) as Partial<
    PortfolioState['benchmarks']
  >;

  return {
    assets,
    targetAllocation: normalizePortfolioTargets(p.targetAllocation ?? DEFAULT_PORTFOLIO_STATE.targetAllocation),
    rebalanceScope: p.rebalanceScope === 'long_term' ? 'long_term' : 'all',
    snapshots,
    benchmarks: {
      cdiAnnualPct:
        typeof b.cdiAnnualPct === 'number' && Number.isFinite(b.cdiAnnualPct)
          ? Math.max(0, Math.min(100, Math.round(b.cdiAnnualPct * 100) / 100))
          : DEFAULT_PORTFOLIO_STATE.benchmarks.cdiAnnualPct,
      ipcaAnnualPct:
        typeof b.ipcaAnnualPct === 'number' && Number.isFinite(b.ipcaAnnualPct)
          ? Math.max(-20, Math.min(100, Math.round(b.ipcaAnnualPct * 100) / 100))
          : DEFAULT_PORTFOLIO_STATE.benchmarks.ipcaAnnualPct,
      source: b.source === 'bcb' ? 'bcb' : 'manual',
      ...(typeof b.fetchedAt === 'string' && b.fetchedAt.trim() ? { fetchedAt: b.fetchedAt } : {}),
      ...(b.monthlyCdi ? { monthlyCdi: sanitizeNumberMap(b.monthlyCdi) } : {}),
      ...(b.monthlyIpca ? { monthlyIpca: sanitizeNumberMap(b.monthlyIpca) } : {}),
    },
    ...(typeof p.updatedAt === 'string' && p.updatedAt.trim() ? { updatedAt: p.updatedAt } : {}),
  };
}

const clampNum = (val: unknown, fallback: number, min: number, max: number): number => {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.round(Math.min(max, Math.max(min, val)) * 100) / 100;
};

function sanitizeHomeScenario(raw: unknown): HomeScenario | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<HomeScenario>;
  const id = typeof s.id === 'string' && s.id.trim() ? s.id.trim() : '';
  const name = typeof s.name === 'string' && s.name.trim() ? s.name.trim() : '';
  if (!id || !name) return null;
  if (typeof s.propertyPrice !== 'number' || !Number.isFinite(s.propertyPrice) || s.propertyPrice <= 0) {
    return null;
  }

  const clean: HomeScenario = {
    id,
    name,
    mode: s.mode === 'off_plan' ? 'off_plan' : 'ready',
    propertyPrice: Math.round(s.propertyPrice * 100) / 100,
    downPaymentPct: clampNum(s.downPaymentPct, 20, 0, 100),
    closingCostsPct: clampNum(s.closingCostsPct, 4.5, 0, 30),
    renovationBudget: clampNum(s.renovationBudget, 0, 0, 50_000_000),
    postPurchaseReserveMonths: clampNum(s.postPurchaseReserveMonths, 3, 0, 24),
    useFgtsInDownPayment: s.useFgtsInDownPayment !== false,
    fgtsBalance: clampNum(s.fgtsBalance, 0, 0, 50_000_000),
    fgtsMonthlyDeposit: clampNum(s.fgtsMonthlyDeposit, 0, 0, 1_000_000),
    useFgtsEvery24Months: s.useFgtsEvery24Months !== false,
    priceIndexAnnualPct: clampNum(s.priceIndexAnnualPct, 4.5, -10, 40),
    constructionMonths: Math.round(clampNum(s.constructionMonths, 0, 0, 120)),
    monthlyContribution: clampNum(s.monthlyContribution, 0, 0, 5_000_000),
    investmentYieldAnnualPct: clampNum(s.investmentYieldAnnualPct, 9, 0, 40),
    financingTermMonths: Math.round(clampNum(s.financingTermMonths, 360, 12, 420)),
    interestRateAnnualPct: clampNum(s.interestRateAnnualPct, 10.5, 0, 40),
    trAnnualPct: clampNum(s.trAnnualPct, 1.5, 0, 15),
    monthlyInsuranceAndFees: clampNum(s.monthlyInsuranceAndFees, 160, 0, 100_000),
    extraMonthlyAmortization: clampNum(s.extraMonthlyAmortization, 0, 0, 5_000_000),
    extraAmortizationMode:
      s.extraAmortizationMode === 'reduce_installment' ? 'reduce_installment' : 'reduce_term',
    preferredSystem: s.preferredSystem === 'price' ? 'price' : 'sac',
    currentRentMonthly: clampNum(s.currentRentMonthly, 2000, 0, 1_000_000),
    rentIndexAnnualPct: clampNum(s.rentIndexAnnualPct, 4.5, -10, 40),
    propertyAppreciationAnnualPct: clampNum(s.propertyAppreciationAnnualPct, 5.5, -10, 40),
    ownerExtraCostsMonthly: clampNum(s.ownerExtraCostsMonthly, 450, 0, 1_000_000),
    waitYears: Math.round(clampNum(s.waitYears, 2, 1, 10)),
  };

  if (
    typeof s.monthlyIncomeOverride === 'number' &&
    Number.isFinite(s.monthlyIncomeOverride) &&
    s.monthlyIncomeOverride >= 0
  ) {
    clean.monthlyIncomeOverride = Math.round(s.monthlyIncomeOverride * 100) / 100;
  }
  if (typeof s.linkedGoalId === 'string' && s.linkedGoalId.trim()) {
    clean.linkedGoalId = s.linkedGoalId.trim();
  }
  if (typeof s.notes === 'string' && s.notes.trim()) clean.notes = s.notes.trim();
  if (typeof s.createdAt === 'string' && s.createdAt.trim()) clean.createdAt = s.createdAt;
  if (typeof s.updatedAt === 'string' && s.updatedAt.trim()) clean.updatedAt = s.updatedAt;
  if (typeof s.deletedAt === 'string' && s.deletedAt.trim()) clean.deletedAt = s.deletedAt;

  return clean;
}

function sanitizeHomePlan(raw: unknown): HomePlanState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_HOME_PLAN_STATE, scenarios: [] };
  }
  const h = raw as Partial<HomePlanState>;
  const scenarios = Array.isArray(h.scenarios)
    ? h.scenarios
        .map((s) => sanitizeHomeScenario(s))
        .filter((s): s is HomeScenario => s !== null)
    : [];
  const activeExists =
    typeof h.activeScenarioId === 'string' &&
    scenarios.some((s) => s.id === h.activeScenarioId && !s.deletedAt);

  return {
    scenarios,
    activeScenarioId: activeExists
      ? (h.activeScenarioId as string)
      : (scenarios.find((s) => !s.deletedAt)?.id ?? null),
    ...(typeof h.updatedAt === 'string' && h.updatedAt.trim() ? { updatedAt: h.updatedAt } : {}),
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
  portfolio?: PortfolioState;
  homePlan?: HomePlanState;
}): SafeBackupPayload {
  const safeSettings = sanitizeSafeSettings(params.settings);
  const categoryRules = params.categoryRules
    .map((r) => sanitizeCategoryRule(r))
    .filter((r): r is CategoryRule => r !== null);
  const manualOverrides = sanitizeManualOverrides(params.manualOverrides);
  const goals = pruneOldGoalTombstones(
    params.goals.map((g) => sanitizeGoal(g)).filter((g): g is FinancialGoal => g !== null),
  );
  const portfolio = sanitizePortfolio(params.portfolio);
  const homePlan = sanitizeHomePlan(params.homePlan);

  return {
    schemaVersion: '1.0.0',
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    settings: safeSettings,
    categoryRules,
    manualOverrides,
    goals,
    portfolio,
    homePlan,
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
    return { ok: false, error: 'O arquivo selecionado não é um backup válido.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Formato inválido: não foi possível ler os dados deste arquivo.' };
  }

  const root = parsed as Record<string, unknown>;
  if (root.schemaVersion !== '1.0.0') {
    return {
      ok: false,
      error: `Versão de backup não suportada (${String(root.schemaVersion ?? 'ausente')}).`,
    };
  }

  const warnings: string[] = [];
  const forbiddenFound = new Set<string>();
  findForbiddenKeysRecursive(root, forbiddenFound);
  if (forbiddenFound.size > 0) {
    warnings.push(
      'Dados sensíveis detectados no arquivo foram descartados automaticamente por segurança.',
    );
  }

  if ('transactions' in root || 'parsedFiles' in root || 'rawTransactions' in root) {
    warnings.push(
      'Extratos e transações encontrados no arquivo foram ignorados (este backup importa apenas contas, preferências, regras, ajustes, metas, carteira e casa própria).',
    );
  }

  if (root.settings && typeof root.settings === 'object' && 'allowedEmail' in (root.settings as object)) {
    warnings.push('O e-mail autorizado presente no arquivo foi ignorado: sua conta local é sempre preservada.');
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
  const portfolio = root.portfolio !== undefined ? sanitizePortfolio(root.portfolio) : undefined;
  const homePlan = root.homePlan !== undefined ? sanitizeHomePlan(root.homePlan) : undefined;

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
        ...(portfolio ? { portfolio } : {}),
        ...(homePlan ? { homePlan } : {}),
      },
      warnings,
      counts: {
        accounts: safeSettings.accounts.length,
        categoryRules: categoryRules.length,
        manualOverrides: Object.keys(manualOverrides).length,
        goals: goals.filter((g) => !g.deletedAt).length,
        portfolioAssets: portfolio ? portfolio.assets.filter((a) => !a.deletedAt).length : 0,
        homeScenarios: homePlan ? homePlan.scenarios.filter((s) => !s.deletedAt).length : 0,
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
    portfolio?: PortfolioState;
    homePlan?: HomePlanState;
  },
  incoming: SafeBackupPayload,
  mode: 'merge' | 'replace',
): {
  settings: UserSettings;
  categoryRules: CategoryRule[];
  manualOverrides: Record<string, ManualTransactionOverride>;
  goals: FinancialGoal[];
  portfolio: PortfolioState;
  homePlan: HomePlanState;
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
      portfolio: incoming.portfolio ?? {
        ...DEFAULT_PORTFOLIO_STATE,
        assets: [],
        targetAllocation: { ...DEFAULT_PORTFOLIO_STATE.targetAllocation },
        snapshots: [],
        benchmarks: { ...DEFAULT_PORTFOLIO_STATE.benchmarks },
      },
      homePlan: incoming.homePlan ?? { ...DEFAULT_HOME_PLAN_STATE, scenarios: [] },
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
  const noAutoLearnSet = new Set([
    ...(current.settings.noAutoLearnPatterns ?? []),
    ...(incoming.settings.noAutoLearnPatterns ?? []),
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
  const groupMap = new Map<string, CategoryGroup>();
  for (const g of current.settings.categoryGroups ?? DEFAULT_CATEGORY_GROUPS) groupMap.set(g.id, g);
  for (const g of incoming.settings.categoryGroups ?? []) groupMap.set(g.id, g);
  const mergedGroups = Array.from(groupMap.values()).sort((a, b) => a.order - b.order);

  const defMap = new Map<string, CategoryDefinition>();
  for (const d of current.settings.categoryDefinitions ?? DEFAULT_CATEGORY_DEFINITIONS) {
    defMap.set(d.name.trim().toLowerCase(), d);
  }
  for (const d of incoming.settings.categoryDefinitions ?? []) {
    defMap.set(d.name.trim().toLowerCase(), d);
  }
  const mergedDefs = Array.from(defMap.values());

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
      noAutoLearnPatterns: Array.from(noAutoLearnSet),
      allocationRule: incoming.settings.allocationRule ?? current.settings.allocationRule,
      essentialCategories: Array.from(essentialSet),
      investmentContributionPatterns: Array.from(contribSet),
      investmentRedemptionPatterns: Array.from(redempSet),
      categoryBudgets: mergedBudgets,
      runwayTargetMonths: incoming.settings.runwayTargetMonths ?? current.settings.runwayTargetMonths,
      categoryGroups: mergedGroups,
      categoryDefinitions: mergedDefs,
      allowedEmail: lockedAllowedEmail,
    },
    categoryRules: mergeCategoryRules(current.categoryRules, incoming.categoryRules),
    manualOverrides: mergeManualOverrides(current.manualOverrides, incoming.manualOverrides),
    goals: mergeGoals(current.goals, incoming.goals),
    portfolio: mergePortfolioStates(current.portfolio, incoming.portfolio),
    homePlan: mergeHomePlanStates(current.homePlan, incoming.homePlan),
  };
}
