import type {
  AllocationRuleConfig,
  AssetClassId,
  DriveFolderConfig,
  FinancialAccount,
  HomePlanState,
  PortfolioBenchmarks,
  PortfolioState,
  TransactionSource,
  UserSettings,
} from '@/types/schemas';

export const APP_VERSION = '0.10.0';

export const SCHEMA_COUNT = 10;

export const MAX_HOME_SCENARIOS = 5;

export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

export const ALLOWED_EMAIL = (import.meta.env.VITE_ALLOWED_EMAIL ?? 'pedro.gioia01@gmail.com')
  .trim()
  .toLowerCase();

/**
 * Trava de segurança: o modo de pré-visualização local só existe durante `npm run dev`.
 * Em build de produção (`vite build`), o Vite substitui `import.meta.env.DEV` por `false`
 * e elimina completamente esse trecho do bundle final.
 */
export const IS_DEV_PREVIEW_ALLOWED = import.meta.env.DEV;

export const SETTINGS_STORAGE_KEY = 'mf_pro_settings_v1';

export const SYNC_FILE_NAME = 'minhas-financas-sync.json';

export const DEFAULT_SYNC_FOLDER_NAME = 'Minhas Finanças Pro (Backup)';

export const GOAL_IMAGES_SUBFOLDER_NAME = 'Imagens das Metas';

export const ACCOUNTS_SUBFOLDER_NAME = 'Contas';

export const DEFAULT_LEGACY_SHEET_NAME = 'Historico-Legado-2019-2025';

export const DEFAULT_DRIVE_FOLDERS: DriveFolderConfig = {
  bradesco: '1hjBt6u1lI8TiZzrzW0xyk4c0baBriYVo',
  santanderAccount: '1pONsRhK4UJki2_byyAC-TCisNrU4agkp',
  santanderCard: '1kMku59oSYSKKb1Bolh0XkbLLOArazn_s',
};

export const DEFAULT_ACCOUNTS: FinancialAccount[] = [
  {
    id: 'bradesco',
    name: 'Banco Bradesco',
    institution: 'Bradesco',
    kind: 'checking',
    parser: 'bradesco_pdf',
    driveFolderId: DEFAULT_DRIVE_FOLDERS.bradesco,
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
    driveFolderId: DEFAULT_DRIVE_FOLDERS.santanderAccount,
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
    driveFolderId: DEFAULT_DRIVE_FOLDERS.santanderCard,
    includeInRealBalance: false,
    archived: false,
    colorToken: 'balance',
  },
];

export const DEFAULT_FIXED_COST_CATEGORIES: string[] = [
  'Moradia',
  'Aluguel',
  'Luz',
  'Internet',
  'Streaming',
  'Sem Parar',
  'Transporte',
];

export const DEFAULT_ALLOCATION_RULE: AllocationRuleConfig = {
  essentialsPct: 50,
  lifestylePct: 20,
  savingsPct: 30,
};

export const DEFAULT_ESSENTIAL_CATEGORIES: string[] = [
  'Moradia',
  'Aluguel',
  'Luz',
  'Internet',
  'Mercado',
  'Saúde',
  'Farmácia',
  'Transporte',
  'Educação',
];

/**
 * Aplicações automáticas de liquidez da própria conta corrente (ex.: Invest Fácil).
 * Continuam sempre ignoradas para não gerar ruído nos aportes intencionais da poupança privada.
 */
export const AUTO_SWEEP_IGNORE_PATTERNS: string[] = [
  'invest fac',
  'invest.fac',
  'resgate inv fac',
];

export const DEFAULT_INVESTMENT_CONTRIBUTION_PATTERNS: string[] = [
  'tesouro',
  'corretora',
  'xp invest',
  'btg pactual',
  'nuinvest',
  'inter invest',
  'rico',
  'clear',
  'cdb',
  'lci',
  'lca',
  'poupanca',
  'poupança',
  'aporte',
  'previdencia',
  'previdência',
  'aplicacao',
  'apl.invest',
];

export const DEFAULT_INVESTMENT_REDEMPTION_PATTERNS: string[] = [
  'resgate cdb',
  'resgate tesouro',
  'resgate poupanca',
  'resgate poupança',
  'resgate lci',
  'resgate lca',
  'resgate invest',
  'resgate',
];

/**
 * Padrões genéricos para ignorar movimentações internas e evitar contagem dupla.
 * Nenhum nome pessoal fica fixo neste repositório público: transferências Pix
 * entre contas do próprio titular são detectadas dinamicamente usando o nome
 * retornado pelo Login Google em tempo de execução.
 */
export const DEFAULT_IGNORE_PATTERNS: string[] = [
  'pagamento fatura',
  'pagto fatura',
  'pagamento de fatura',
  'pagamento de fatura-internet',
  'pagamento cartao credito',
  'transf conta',
  'transf. para',
  'transf tit',
  'aplicacao',
  'apl.invest',
  'invest fac',
  'invest.fac',
  'resgate',
  'resgate inv fac',
  'pix bradesco',
  'pix santander',
];

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'system',
  glassPreset: 'balanced',
  glassIntensity: 68,
  privacyMode: false,
  fiscalStartDay: 16,
  cardFiscalBasis: 'invoice_month',
  paretoScope: 'card',
  allowedEmail: ALLOWED_EMAIL,
  syncFolderName: DEFAULT_SYNC_FOLDER_NAME,
  legacySheetName: DEFAULT_LEGACY_SHEET_NAME,
  driveFolders: { ...DEFAULT_DRIVE_FOLDERS },
  accounts: DEFAULT_ACCOUNTS.map((acc) => ({ ...acc })),
  fixedCostCategories: [...DEFAULT_FIXED_COST_CATEGORIES],
  ignorePatterns: [...DEFAULT_IGNORE_PATTERNS],
  allocationRule: { ...DEFAULT_ALLOCATION_RULE },
  essentialCategories: [...DEFAULT_ESSENTIAL_CATEGORIES],
  investmentContributionPatterns: [...DEFAULT_INVESTMENT_CONTRIBUTION_PATTERNS],
  investmentRedemptionPatterns: [...DEFAULT_INVESTMENT_REDEMPTION_PATTERNS],
  categoryBudgets: {},
  runwayTargetMonths: 6,
};

export const MONTHS_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const;

export const MONTHS_FULL_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export const SOURCE_LABELS: Record<TransactionSource, string> = {
  bradesco: 'Banco Bradesco',
  santander_account: 'Santander Conta',
  santander_card: 'Cartão Santander',
  generic_account: 'Conta (OFX/CSV)',
  generic_card: 'Cartão (OFX/CSV)',
};

export const DEFAULT_PORTFOLIO_TARGETS: Record<AssetClassId, number> = {
  reserve_d0: 25,
  rf_pos: 30,
  ipca: 20,
  prefixado: 5,
  fiis: 5,
  acoes_br: 5,
  etf_ext: 10,
};

export const DEFAULT_PORTFOLIO_BENCHMARKS: PortfolioBenchmarks = {
  cdiAnnualPct: 13.15,
  ipcaAnnualPct: 4.5,
  source: 'manual',
};

export const DEFAULT_PORTFOLIO_STATE: PortfolioState = {
  assets: [],
  targetAllocation: { ...DEFAULT_PORTFOLIO_TARGETS },
  rebalanceScope: 'all',
  snapshots: [],
  benchmarks: { ...DEFAULT_PORTFOLIO_BENCHMARKS },
};

export const DEFAULT_HOME_PLAN_STATE: HomePlanState = {
  scenarios: [],
  activeScenarioId: null,
};
