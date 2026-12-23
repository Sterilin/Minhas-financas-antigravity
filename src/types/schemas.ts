export type ThemeMode = 'light' | 'dark' | 'system';

export type ResolvedTheme = 'light' | 'dark';

export type GlassPreset = 'frosted' | 'subtle' | 'balanced' | 'liquid';

export type ParetoScope = 'card' | 'all';

export type TransactionSource = 'bradesco' | 'santander_account' | 'santander_card';

export type TransactionType = 'income' | 'expense';

export type CategorySource = 'rule' | 'manual' | 'fallback';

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
  paretoScope: ParetoScope;
  allowedEmail: string;
  driveFolders: DriveFolderConfig;
  fixedCostCategories: string[];
  ignorePatterns: string[];
}

export interface TransactionInstallment {
  current: number;
  total: number;
}

export interface Transaction {
  id: string;
  date: string;
  fiscalYear: number;
  fiscalMonth: number;
  description: string;
  amount: number;
  balanceAfter?: number;
  type: TransactionType;
  source: TransactionSource;
  category: string;
  categorySource: CategorySource;
  isIgnored: boolean;
  installment?: TransactionInstallment;
  sourceFileId?: string;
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
