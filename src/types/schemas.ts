export type ThemeMode = 'light' | 'dark' | 'system';

export type ResolvedTheme = 'light' | 'dark';

export type GlassPreset = 'frosted' | 'subtle' | 'balanced' | 'liquid';

export type ParetoScope = 'card' | 'all';

export type CardFiscalBasis = 'invoice_month' | 'purchase_date';

export type TransactionSource =
  | 'bradesco'
  | 'santander_account'
  | 'santander_card'
  | 'generic_account'
  | 'generic_card';

export type TransactionType = 'income' | 'expense';

export type CategorySource = 'rule' | 'manual' | 'legacy' | 'learned' | 'fallback';

export type PaymentMethod = 'card' | 'pix' | 'ted_doc' | 'debit_account' | 'other';

export type ColorFamilyId =
  | 'mint'
  | 'amber'
  | 'coral'
  | 'sky'
  | 'teal'
  | 'slate'
  | 'emerald'
  | 'lavender'
  | 'mist';

export interface CategoryGroup {
  id: string;
  name: string;
  colorFamily: ColorFamilyId;
  order: number;
}

export interface CategoryDefinition {
  name: string;
  groupId?: string;
  color: string;
  darkColor?: string;
}

export type DataOrigin = 'pdf' | 'legacy_sheet' | 'ofx' | 'csv';

export type AccountKind = 'checking' | 'credit_card' | 'investment';

export type AccountParserId =
  | 'bradesco_pdf'
  | 'santander_account_pdf'
  | 'santander_card_pdf'
  | 'ofx_csv_generic';

export type AccountColorToken = 'balance' | 'income' | 'expense' | 'warning' | 'neutral';

export type InvestmentFlowKind = 'contribution' | 'redemption';

export type InvestmentFlowOverride = 'contribution' | 'redemption' | 'none';

export type GoalAllocationMode = 'manual' | 'account' | 'runway_surplus' | 'portfolio_bucket';

export type AssetClassId =
  | 'reserve_d0'
  | 'rf_pos'
  | 'ipca'
  | 'prefixado'
  | 'fiis'
  | 'acoes_br'
  | 'etf_ext';

export type PortfolioBucketId = 'reserve' | 'housing' | 'long_term';

export type AssetLiquidity = 'd0' | 'd1' | 'd30' | 'maturity';

export type RebalanceScope = 'all' | 'long_term';

export interface PortfolioAsset {
  id: string;
  name: string;
  institution: string;
  assetClass: AssetClassId;
  bucket: PortfolioBucketId;
  liquidity: AssetLiquidity;
  maturityDate?: string;
  investedAmount: number;
  currentValue: number;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string;
}

export interface PortfolioSnapshot {
  month: string; // YYYY-MM
  recordedAt: string;
  totalInvested: number;
  totalValue: number;
  byClass: Record<string, number>;
  byBucket: Record<string, number>;
}

export interface PortfolioBenchmarks {
  cdiAnnualPct: number;
  ipcaAnnualPct: number;
  source: 'bcb' | 'manual';
  fetchedAt?: string;
  monthlyCdi?: Record<string, number>;
  monthlyIpca?: Record<string, number>;
}

export interface PortfolioState {
  assets: PortfolioAsset[];
  targetAllocation: Record<AssetClassId, number>;
  rebalanceScope: RebalanceScope;
  snapshots: PortfolioSnapshot[];
  benchmarks: PortfolioBenchmarks;
  updatedAt?: string;
}

export type HomePurchaseMode = 'ready' | 'off_plan';

export type FinancingSystem = 'sac' | 'price';

export type ExtraAmortizationMode = 'reduce_term' | 'reduce_installment';

export interface HomeScenario {
  id: string;
  name: string;
  mode: HomePurchaseMode;
  propertyPrice: number;
  downPaymentPct: number;
  closingCostsPct: number;
  renovationBudget: number;
  postPurchaseReserveMonths: number;
  useFgtsInDownPayment: boolean;
  fgtsBalance: number;
  fgtsMonthlyDeposit: number;
  useFgtsEvery24Months: boolean;
  priceIndexAnnualPct: number;
  constructionMonths: number;
  monthlyContribution: number;
  investmentYieldAnnualPct: number;
  financingTermMonths: number;
  interestRateAnnualPct: number;
  trAnnualPct: number;
  monthlyInsuranceAndFees: number;
  extraMonthlyAmortization: number;
  extraAmortizationMode: ExtraAmortizationMode;
  preferredSystem: FinancingSystem;
  monthlyIncomeOverride?: number;
  currentRentMonthly: number;
  rentIndexAnnualPct: number;
  propertyAppreciationAnnualPct: number;
  ownerExtraCostsMonthly: number;
  waitYears: number;
  linkedGoalId?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string;
}

export interface HomePlanState {
  scenarios: HomeScenario[];
  activeScenarioId: string | null;
  updatedAt?: string;
}

export interface AllocationRuleConfig {
  essentialsPct: number;
  lifestylePct: number;
  savingsPct: number;
}

export interface FinancialAccount {
  id: string;
  name: string;
  institution: string;
  kind: AccountKind;
  parser: AccountParserId;
  driveFolderId?: string;
  includeInRealBalance: boolean;
  /** Apenas os 4 últimos dígitos do cartão (nunca número completo, CVV, agência ou conta). */
  cardLast4?: string;
  archived: boolean;
  colorToken?: AccountColorToken;
  createdAt?: string;
  updatedAt?: string;
}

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
  accounts?: FinancialAccount[];
  fixedCostCategories: string[];
  ignorePatterns: string[];
  noAutoLearnPatterns?: string[];
  allocationRule?: AllocationRuleConfig;
  essentialCategories?: string[];
  investmentContributionPatterns?: string[];
  investmentRedemptionPatterns?: string[];
  categoryBudgets?: Record<string, number>;
  runwayTargetMonths?: number;
  categoryGroups?: CategoryGroup[];
  categoryDefinitions?: CategoryDefinition[];
}

export interface TransactionInstallment {
  current: number;
  total: number;
}

export type AuditReason = 'date_format' | 'outlier_abs' | 'outlier_median';

/** Sinal de auditoria: valor suspeito lido do histórico legado (fica em quarentena até decisão). */
export interface AuditFlag {
  reason: AuditReason;
  sheetName: string;
  excelRow: number;
  /** Texto do valor original lido (ex.: "13/11/2026 (célula formatada como data)"). */
  rawValue: string;
  /** Mediana da categoria (quando o motivo é `outlier_median`). */
  categoryMedian?: number;
}

export type AuditDecisionKind = 'approved' | 'corrected' | 'rejected';

export interface RawParsedTransaction {
  id: string;
  date: string;
  billingMonth?: string;
  description: string;
  documentNumber?: string;
  amount: number;
  balanceAfter?: number;
  type: TransactionType;
  source: TransactionSource;
  accountId?: string;
  legacyCategory?: string;
  origin?: DataOrigin;
  installment?: TransactionInstallment;
  sourceFileId?: string;
  sourceFileName?: string;
  occurrenceIndex?: number;
  cardLast4?: string;
  /** Posição do lançamento dentro do extrato/aba (desempate de saldo no mesmo dia). */
  sequence?: number;
  audit?: AuditFlag;
}

export interface Transaction {
  id: string;
  date: string;
  fiscalYear: number;
  fiscalMonth: number;
  billingMonth?: string;
  description: string;
  documentNumber?: string;
  amount: number;
  balanceAfter?: number;
  type: TransactionType;
  source: TransactionSource;
  accountId?: string;
  category: string;
  categorySource: CategorySource;
  paymentMethod?: PaymentMethod;
  legacyCategory?: string;
  origin?: DataOrigin;
  isIgnored: boolean;
  installment?: TransactionInstallment;
  sourceFileId?: string;
  sourceFileName?: string;
  occurrenceIndex?: number;
  cardLast4?: string;
  sequence?: number;
  audit?: AuditFlag;
  /** `true` enquanto o valor suspeito não foi aprovado/corrigido na aba Auditoria. */
  quarantined?: boolean;
  /** Classificação de fluxo para poupança privada/investimentos (v0.8.0). */
  investmentFlow?: InvestmentFlowKind;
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
  /** Decisão da aba Auditoria para valores suspeitos do histórico legado. */
  auditDecision?: AuditDecisionKind;
  /** Valor digitado pelo usuário quando `auditDecision === 'corrected'`. */
  correctedAmount?: number;
  /** Marcação manual de aporte/resgate privado ou remoção da detecção automática (v0.8.0). */
  investmentFlow?: InvestmentFlowOverride;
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
  imageDriveFileId?: string;
  trackRealBalance?: boolean;
  /** Origem do valor acumulado sem dupla contagem (v0.8.0). */
  allocationMode?: GoalAllocationMode;
  /** Conta vinculada quando `allocationMode === 'account'` (v0.8.0). */
  linkedAccountId?: string;
  /** Balde da Carteira vinculado quando `allocationMode === 'portfolio_bucket'` (v0.9.0). */
  linkedBucket?: PortfolioBucketId;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string;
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
  accountId?: string;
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
  parserVersion?: number;
  parsedAt: string;
}

export interface SyncStateFile {
  schemaVersion: '1.0.0';
  updatedAt: string;
  settings: UserSettings;
  categoryRules: CategoryRule[];
  manualOverrides: Record<string, ManualTransactionOverride>;
  goals?: FinancialGoal[];
  portfolio?: PortfolioState;
  homePlan?: HomePlanState;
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
