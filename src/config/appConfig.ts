import type {
  AllocationRuleConfig,
  AssetClassId,
  CategoryDefinition,
  CategoryGroup,
  DriveFolderConfig,
  FinancialAccount,
  HomePlanState,
  PortfolioBenchmarks,
  PortfolioState,
  TransactionSource,
  UserSettings,
} from '@/types/schemas';

export const APP_VERSION = '0.13.2';

export const CURRENT_PARSER_VERSION = 2;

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
  'mesmatit',
];

export const DEFAULT_CATEGORY_GROUPS: CategoryGroup[] = [
  { id: 'grp_food', name: 'Alimentação', colorFamily: 'mint', order: 0 },
  { id: 'grp_dining_leisure', name: 'Gastronomia & Lazer', colorFamily: 'amber', order: 1 },
  { id: 'grp_shopping_travel', name: 'Compras & Viagens', colorFamily: 'coral', order: 2 },
  { id: 'grp_mobility', name: 'Mobilidade', colorFamily: 'sky', order: 3 },
  { id: 'grp_health', name: 'Saúde & Bem-estar', colorFamily: 'teal', order: 4 },
  { id: 'grp_home_bills', name: 'Casa & Contas', colorFamily: 'slate', order: 5 },
  { id: 'grp_income_wealth', name: 'Receitas & Patrimônio', colorFamily: 'emerald', order: 6 },
];

export const DEFAULT_CATEGORY_DEFINITIONS: CategoryDefinition[] = [
  // Alimentação (mint)
  { name: 'Mercado', groupId: 'grp_food', color: '#4EA282', darkColor: '#30D158' },
  { name: 'Alimentação', groupId: 'grp_food', color: '#6FBC9B', darkColor: '#58D68D' },
  // Gastronomia & Lazer (amber)
  { name: 'Restaurante', groupId: 'grp_dining_leisure', color: '#EEB456', darkColor: '#FFB340' },
  { name: 'Bar', groupId: 'grp_dining_leisure', color: '#DF9442', darkColor: '#F59E0B' },
  { name: 'Lazer', groupId: 'grp_dining_leisure', color: '#EA9468', darkColor: '#FB923C' },
  { name: 'Festa', groupId: 'grp_dining_leisure', color: '#F2C56D', darkColor: '#FACC15' },
  // Compras & Viagens (coral)
  { name: 'Lojas', groupId: 'grp_shopping_travel', color: '#E88778', darkColor: '#FB7185' },
  { name: 'Ingresso', groupId: 'grp_shopping_travel', color: '#E57382', darkColor: '#FF5C6C' },
  { name: 'Airbnb', groupId: 'grp_shopping_travel', color: '#D15B6F', darkColor: '#F43F5E' },
  // Mobilidade (sky)
  { name: 'Transporte', groupId: 'grp_mobility', color: '#6398C8', darkColor: '#38BDF8' },
  { name: 'Sem Parar', groupId: 'grp_mobility', color: '#4A7FB0', darkColor: '#0A84FF' },
  // Saúde & Bem-estar (teal)
  { name: 'Farmácia', groupId: 'grp_health', color: '#4E9B97', darkColor: '#2DD4BF' },
  { name: 'Saúde', groupId: 'grp_health', color: '#3E8788', darkColor: '#14B8A6' },
  { name: 'Academia', groupId: 'grp_health', color: '#66B3B0', darkColor: '#22D3EE' },
  // Casa & Contas (slate)
  { name: 'Moradia', groupId: 'grp_home_bills', color: '#5A7491', darkColor: '#7CA2C8' },
  { name: 'Aluguel', groupId: 'grp_home_bills', color: '#465F7C', darkColor: '#648CB4' },
  { name: 'Luz', groupId: 'grp_home_bills', color: '#748CA8', darkColor: '#9BB8D6' },
  { name: 'Internet', groupId: 'grp_home_bills', color: '#67829E', darkColor: '#88A9CA' },
  { name: 'Streaming', groupId: 'grp_home_bills', color: '#8399B2', darkColor: '#AEBED2' },
  { name: 'Serviços', groupId: 'grp_home_bills', color: '#93A6BC', darkColor: '#C0CDD9' },
  { name: 'Educação', groupId: 'grp_home_bills', color: '#526E8C', darkColor: '#7094B8' },
  // Receitas & Patrimônio (emerald)
  { name: 'Salário', groupId: 'grp_income_wealth', color: '#3D9676', darkColor: '#22C55E' },
  { name: 'Freelance', groupId: 'grp_income_wealth', color: '#59AB82', darkColor: '#4ADE80' },
  { name: 'Receita', groupId: 'grp_income_wealth', color: '#77BE95', darkColor: '#86EFAC' },
  { name: 'Investimento', groupId: 'grp_income_wealth', color: '#3E8C6E', darkColor: '#10B981' },
  // Sem grupo (mist)
  { name: 'Outros', color: '#96A3B2', darkColor: '#7C8594' },
  { name: 'Sem Categoria', color: '#B4BFC9', darkColor: '#626A77' },
];

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'system',
  glassPreset: 'balanced',
  glassIntensity: 68,
  privacyMode: false,
  fiscalStartDay: 16,
  cardFiscalBasis: 'invoice_month',
  paretoScope: 'all',
  allowedEmail: ALLOWED_EMAIL,
  syncFolderName: DEFAULT_SYNC_FOLDER_NAME,
  legacySheetName: DEFAULT_LEGACY_SHEET_NAME,
  driveFolders: { ...DEFAULT_DRIVE_FOLDERS },
  accounts: DEFAULT_ACCOUNTS.map((acc) => ({ ...acc })),
  fixedCostCategories: [...DEFAULT_FIXED_COST_CATEGORIES],
  ignorePatterns: [...DEFAULT_IGNORE_PATTERNS],
  noAutoLearnPatterns: [],
  allocationRule: { ...DEFAULT_ALLOCATION_RULE },
  essentialCategories: [...DEFAULT_ESSENTIAL_CATEGORIES],
  investmentContributionPatterns: [...DEFAULT_INVESTMENT_CONTRIBUTION_PATTERNS],
  investmentRedemptionPatterns: [...DEFAULT_INVESTMENT_REDEMPTION_PATTERNS],
  categoryBudgets: {},
  runwayTargetMonths: 6,
  categoryGroups: DEFAULT_CATEGORY_GROUPS.map((g) => ({ ...g })),
  categoryDefinitions: DEFAULT_CATEGORY_DEFINITIONS.map((d) => ({ ...d })),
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
