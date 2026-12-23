export type ThemeMode = 'light' | 'dark' | 'system';

export type ResolvedTheme = 'light' | 'dark';

export type GlassPreset = 'frosted' | 'subtle' | 'balanced' | 'liquid';

export type ParetoScope = 'card' | 'all';

export type CardFiscalBasis = 'invoice_month' | 'purchase_date';

export type TransactionSource = 'bradesco' | 'santander_account' | 'santander_card';

export type TransactionType = 'income' | 'expense';

export type CategorySource = 'rule' | 'manual' | 'legacy' | 'fallback';

export type DataOrigin = 'pdf' | 'legacy_sheet';

export type GoalPriority = 'alta' | 'media' | 'baixa';

export type ModuleId =
  | 'summary'
  | 'reports'
  | 'compare'
  | 'installments'
  | 'goals'
  | 'data'
  | 'upload'
  | 'settings';

export type ModuleStatus = 'active' | 'foundation' | 'planned';

export interface DriveFolderConfig {
  bradesco: string;
  santanderAccount: string;
  santanderCard: string;
}

export interface UserSettings {
  theme: ThemeMode;
  glassPreset: GlassPreset;
  glassIntensity: number;
  privacyMode: boolean;
  fiscalStartDay: number;
  cardFiscalBasis: CardFiscalBasis;
  paretoScope: ParetoScope;
  allowedEmail: string;
  syncFolderName: string;
  legacySheetName: string;
  driveFolders: DriveFolderConfig;
  fixedCostCategories: string[];
  ignorePatterns: string[];
}

export interface TransactionInstallment {
  current: number;
  total: number;
}

export interface RawParsedTransaction {
  id: string;
  date: string;
  billingMonth?: string;
  description: string;
  amount: number;
  balanceAfter?: number;
  type: TransactionType;
  source: TransactionSource;
  legacyCategory?: string;
  origin?: DataOrigin;
  installment?: TransactionInstallment;
  sourceFileId?: string;
  sourceFileName?: string;
  occurrenceIndex?: number;
  cardLast4?: string;
}

export interface Transaction {
  id: string;
  date: string;
  fiscalYear: number;
  fiscalMonth: number;
  billingMonth?: string;
  description: string;
  amount: number;
  balanceAfter?: number;
  type: TransactionType;
  source: TransactionSource;
  category: string;
  categorySource: CategorySource;
  legacyCategory?: string;
  origin?: DataOrigin;
  isIgnored: boolean;
  installment?: TransactionInstallment;
  sourceFileId?: string;
  sourceFileName?: string;
  occurrenceIndex?: number;
  cardLast4?: string;
}

export interface CategoryRule {
  id: string;
  pattern: string;
  matchType: 'contains' | 'startsWith' | 'regex';
  category: string;
  priority: number;
  enabled: boolean;
}

export interface ManualTransactionOverride {
  category?: string;
  isIgnored?: boolean;
  updatedAt: string;
}

export interface FinancialGoal {
  id: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  monthlyContribution?: number;
  targetDate?: string;
  annualYieldPct?: number;
  priority: GoalPriority;
  icon?: string;
  imageUrl?: string;
}

export interface PdfChecksumResult {
  matched: boolean;
  expectedCredits?: number;
  parsedCredits: number;
  expectedDebits?: number;
  parsedDebits: number;
  expectedBalance?: number;
  parsedBalance?: number;
  expectedTotal?: number;
  parsedTotal?: number;
  notes?: string;
}

export interface CachedParsedFile {
  fileId: string;
  fileName: string;
  folderId: string;
  source: TransactionSource;
  origin?: DataOrigin;
  modifiedTime: string;
  sizeBytes?: number;
  referenceYear: number;
  referenceMonth: number;
  billingMonth: string;
  openingBalance?: number;
  closingBalance?: number;
  checksum: PdfChecksumResult;
  transactions: RawParsedTransaction[];
  parsedAt: string;
}

export interface SyncStateFile {
  schemaVersion: '1.0.0';
  updatedAt: string;
  settings: UserSettings;
  categoryRules: CategoryRule[];
  manualOverrides: Record<string, ManualTransactionOverride>;
  goals?: FinancialGoal[];
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export interface SyncProgress {
  phase: 'idle' | 'backup' | 'listing' | 'parsing' | 'saving' | 'done';
  message: string;
  current: number;
  total: number;
}

export interface ModuleDefinition {
  id: ModuleId;
  label: string;
  shortLabel: string;
  plannedVersion: string;
  status: ModuleStatus;
  schema: string;
  description: string;
  features: string[];
}

export interface AuthUser {
  email: string;
  name: string;
  picture?: string;
}

export type AuthStatus = 'idle' | 'authenticating' | 'authenticated' | 'unauthorized' | 'error';
