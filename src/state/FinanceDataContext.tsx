import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_HOME_PLAN_STATE,
  DEFAULT_PORTFOLIO_STATE,
  GOAL_IMAGES_SUBFOLDER_NAME,
  MAX_HOME_SCENARIOS,
} from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  mergeAccounts,
  syncLegacyDriveFolders,
} from '@/services/accounts/accountRegistry';
import {
  buildSnapshotFromPortfolio,
  normalizePortfolioTargets,
} from '@/services/analytics/portfolioStats';
import {
  applyBackupToState,
  buildSafeBackupExport,
  type SafeBackupPayload,
} from '@/services/backup/backupService';
import { applyCategorization, normalizeText } from '@/services/categorizer/categorizer';
import { DEFAULT_CATEGORY_RULES } from '@/services/categorizer/defaultRules';
import {
  findOrCreateSubfolder,
  findOrCreateSyncFolder,
  trashDriveFile,
  uploadImageToFolder,
} from '@/services/drive/driveClient';
import { compressGoalImage } from '@/services/goals/goalImages';
import { mergePdfAndLegacyTransactions } from '@/services/legacy/mergeSources';
import type { ParsedPdfResult } from '@/services/pdf';
import type { PortfolioAssetDraft } from '@/services/portfolio/portfolioCsv';
import {
  deleteGoalImageBlob,
  loadAllParsedFiles,
  loadLocalMeta,
  replaceAllParsedFiles,
  saveGoalImageBlob,
  saveLocalMeta,
  saveParsedFile,
} from '@/services/storage/indexedDb';
import {
  buildCachedFileRecord,
  getFolderIdForAccount,
  getFolderIdForSource,
  mergeGoals,
  mergeHomePlanStates,
  mergeManualOverrides,
  mergePortfolioStates,
  pushSyncStateToDrive,
  syncDriveIncremental,
  uploadAndStorePdf,
  uploadAndStoreStatement,
} from '@/services/sync/syncOrchestrator';
import { useAuth } from '@/state/AuthContext';
import { useSettings } from '@/state/SettingsContext';
import type {
  AssetClassId,
  AuditDecisionKind,
  CachedParsedFile,
  CategoryRule,
  DataOrigin,
  FinancialAccount,
  FinancialGoal,
  HomePlanState,
  HomeScenario,
  InvestmentFlowOverride,
  ManualTransactionOverride,
  PortfolioAsset,
  PortfolioBenchmarks,
  PortfolioState,
  RawParsedTransaction,
  RebalanceScope,
  SyncProgress,
  SyncStatus,
  Transaction,
} from '@/types/schemas';

export type GoalUpsertInput = Omit<FinancialGoal, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & {
  id?: string;
};

export type PortfolioAssetUpsertInput = Omit<
  PortfolioAsset,
  'id' | 'createdAt' | 'updatedAt' | 'deletedAt'
> & {
  id?: string;
};

export type HomeScenarioUpsertInput = Omit<
  HomeScenario,
  'id' | 'createdAt' | 'updatedAt' | 'deletedAt'
> & {
  id?: string;
};

interface SyncErrorItem {
  fileName: string;
  message: string;
}

interface FinanceDataContextValue {
  parsedFiles: CachedParsedFile[];
  pdfFileCount: number;
  legacyFileCount: number;
  transactions: Transaction[];
  rawTransactions: RawParsedTransaction[];
  categoryRules: CategoryRule[];
  manualOverrides: Record<string, ManualTransactionOverride>;
  goals: FinancialGoal[];
  portfolio: PortfolioState;
  homePlan: HomePlanState;
  syncStatus: SyncStatus;
  syncProgress: SyncProgress;
  syncErrors: SyncErrorItem[];
  lastSyncedAt: string | null;
  backupUpdatedAt: string | null;
  isCacheReady: boolean;
  syncDrive: (options?: { forceReprocess?: boolean }) => Promise<void>;
  uploadPdfToDrive: (fileName: string, fileBlob: Blob, parsed: ParsedPdfResult) => Promise<CachedParsedFile>;
  uploadStatementFile: (
    account: FinancialAccount,
    fileName: string,
    fileBlob: Blob,
    parsed: ParsedPdfResult,
    origin: DataOrigin,
    mimeType: string,
  ) => Promise<CachedParsedFile>;
  exportSafeBackup: () => SafeBackupPayload;
  importSafeBackup: (payload: SafeBackupPayload, mode: 'merge' | 'replace') => void;
  addCategoryRule: (rule: Omit<CategoryRule, 'id'>) => void;
  updateCategoryRule: (rule: CategoryRule) => void;
  bulkAddCategoryRules: (rules: Array<Omit<CategoryRule, 'id'>>) => number;
  toggleCategoryRule: (ruleId: string) => void;
  deleteCategoryRule: (ruleId: string) => void;
  resetCategoryRules: () => void;
  renameCategoryEverywhere: (oldName: string, newName: string) => void;
  deleteCategoryEverywhere: (name: string, replacementCategory?: string) => void;
  setTransactionCategory: (txId: string, category: string) => void;
  setTransactionIgnored: (txId: string, isIgnored: boolean) => void;
  bulkSetTransactionCategory: (txIds: string[], category: string) => void;
  bulkSetTransactionIgnored: (txIds: string[], isIgnored: boolean) => void;
  restoreManualOverridesSnapshot: (
    snapshot: Record<string, ManualTransactionOverride | undefined>,
  ) => void;
  setTransactionInvestmentFlow: (txId: string, flow: InvestmentFlowOverride | null) => void;
  setAuditDecision: (txId: string, decision: AuditDecisionKind | null, correctedAmount?: number) => void;
  saveGoal: (
    input: GoalUpsertInput,
    newImageFile?: File | null,
    removeImage?: boolean,
  ) => Promise<FinancialGoal>;
  addGoalContribution: (goalId: string, amount: number) => void;
  deleteGoal: (goalId: string) => Promise<void>;
  savePortfolioAsset: (input: PortfolioAssetUpsertInput) => PortfolioAsset;
  deletePortfolioAsset: (assetId: string) => void;
  batchUpdatePortfolioAssets: (
    updates: Array<{ id: string; investedAmount: number; currentValue: number }>,
    alsoRecordSnapshot?: boolean,
  ) => void;
  recordPortfolioSnapshot: (yearMonth?: string) => void;
  setPortfolioTargetAllocation: (targets: Record<AssetClassId, number>) => void;
  setPortfolioRebalanceScope: (scope: RebalanceScope) => void;
  setPortfolioBenchmarks: (benchmarks: PortfolioBenchmarks) => void;
  importPortfolioAssets: (drafts: PortfolioAssetDraft[], mode: 'append' | 'replace') => void;
  saveHomeScenario: (input: HomeScenarioUpsertInput) => HomeScenario;
  deleteHomeScenario: (scenarioId: string) => void;
  setActiveHomeScenario: (scenarioId: string) => void;
  duplicateHomeScenario: (scenarioId: string) => HomeScenario | null;
  loadDevSampleData: () => void;
}

const IDLE_PROGRESS: SyncProgress = {
  phase: 'idle',
  message: 'Aguardando sincronização',
  current: 0,
  total: 0,
};

const FinanceDataContext = createContext<FinanceDataContextValue | null>(null);

function createDevFixtureFiles(): CachedParsedFile[] {
  const now = new Date().toISOString();
  const months: Array<{ y: number; m: number; bm: string; factor: number }> = [];
  // 28 meses fictícios (Jul 2024 → Out 2026) com sazonalidade realista só para teste visual em DEV
  for (let i = 27; i >= 0; i -= 1) {
    let y = 2026;
    let m = 9 - i; // termina em Out/2026 (m=9)
    while (m < 0) {
      m += 12;
      y -= 1;
    }
    const bm = `${y}-${String(m + 1).padStart(2, '0')}`;
    const seasonal = m === 11 ? 1.24 : m === 0 || m === 6 ? 1.09 : 0.94 + ((i * 7) % 5) * 0.04;
    months.push({ y, m, bm, factor: seasonal });
  }

  const bradTxs: RawParsedTransaction[] = [];
  const santAccTxs: RawParsedTransaction[] = [];
  const santCardTxs: RawParsedTransaction[] = [];

  let bradBal = 12000;
  let santBal = 1800;

  for (const { y, m, bm, factor } of months) {
    const mm = String(m + 1).padStart(2, '0');
    const isLegacy = y < 2026;
    const origin = isLegacy ? 'legacy_sheet' : 'pdf';
    const monthlyIncome = m === 11 ? 7400 : 4800; // 13º salário fictício em dezembro

    bradBal += monthlyIncome - 2000;
    bradTxs.push({
      id: `dev_brad_sal_${bm}`,
      date: `${y}-${mm}-28`,
      billingMonth: bm,
      description: 'SALARIO EXEMPLO EMPRESA',
      amount: monthlyIncome,
      balanceAfter: bradBal,
      type: 'income',
      source: 'bradesco',
      origin,
      legacyCategory: isLegacy ? 'Salário' : undefined,
    });
    // Aporte intencional na poupança privada (aparece como Aporte Real em v0.8.0)
    bradTxs.push({
      id: `dev_brad_aporte_${bm}`,
      date: `${y}-${mm}-29`,
      billingMonth: bm,
      description: 'PIX CORRETORA TESOURO SELIC',
      amount: 900,
      balanceAfter: bradBal,
      type: 'expense',
      source: 'bradesco',
      origin,
    });
    // Aplicação automática da própria conta (continua ignorada como ruído)
    bradTxs.push({
      id: `dev_brad_sweep_out_${bm}`,
      date: `${y}-${mm}-18`,
      billingMonth: bm,
      description: 'APL.INVEST FACIL',
      amount: 350,
      type: 'expense',
      source: 'bradesco',
      origin,
    });
    bradTxs.push({
      id: `dev_brad_sweep_in_${bm}`,
      date: `${y}-${mm}-22`,
      billingMonth: bm,
      description: 'RESGATE INV FAC',
      amount: 350,
      type: 'income',
      source: 'bradesco',
      origin,
    });

    const rentCost = y === 2024 ? 1180 : y === 2025 ? 1220 : 1250;
    santBal += 2000 - rentCost;
    santAccTxs.push({
      id: `dev_sant_rent_${bm}`,
      date: `${y}-${mm}-15`,
      billingMonth: bm,
      description: 'ALUGUEL APARTAMENTO EXEMPLO',
      amount: rentCost,
      balanceAfter: santBal,
      type: 'expense',
      source: 'santander_account',
      origin,
      legacyCategory: isLegacy ? 'Aluguel' : undefined,
    });
    // Gastos por Pix e TED para demonstrar separação entre categoria e método de pagamento (v0.11.0)
    santAccTxs.push({
      id: `dev_sant_pix_cond_${bm}`,
      date: `${y}-${mm}-10`,
      billingMonth: bm,
      description: 'PIX ENVIADO CONDOMINIO EXEMPLO',
      amount: 420,
      balanceAfter: santBal,
      type: 'expense',
      source: 'santander_account',
      origin,
      legacyCategory: isLegacy ? 'Moradia' : undefined,
    });
    santAccTxs.push({
      id: `dev_sant_pix_farm_${bm}`,
      date: `${y}-${mm}-13`,
      billingMonth: bm,
      description: 'PIX ENVIADO FARMACIA EXEMPLO',
      amount: 92,
      balanceAfter: santBal,
      type: 'expense',
      source: 'santander_account',
      origin,
      legacyCategory: isLegacy ? 'Farmácia' : undefined,
    });
    if (m % 2 === 0) {
      bradTxs.push({
        id: `dev_brad_ted_acad_${bm}`,
        date: `${y}-${mm}-07`,
        billingMonth: bm,
        description: 'TED ACADEMIA EXEMPLO',
        amount: 139,
        balanceAfter: bradBal,
        type: 'expense',
        source: 'bradesco',
        origin,
        legacyCategory: isLegacy ? 'Academia' : undefined,
      });
    }

    const cardItems: Array<{ day: string; desc: string; amt: number; cat: string }> = [
      { day: '02', desc: 'SUPERMERCADO CENTRAL', amt: Math.round(420 * factor), cat: 'Mercado' },
      { day: '05', desc: 'UBER *TRIP EXEMPLO', amt: Math.round(95 * factor), cat: 'Transporte' },
      { day: '08', desc: 'RESTAURANTE EXEMPLO', amt: Math.round(180 * factor), cat: 'Restaurante' },
      { day: '12', desc: 'STREAMING DIGITAL', amt: 66.9, cat: 'Streaming' },
      { day: '14', desc: 'FARMACIA EXEMPLO', amt: Math.round(88 * factor), cat: 'Farmácia' },
      { day: '19', desc: 'CINEMA SHOPPING', amt: Math.round(115 * factor), cat: 'Lazer' },
      { day: '22', desc: 'SEM PARAR PEDAGIO', amt: 100, cat: 'Sem Parar' },
      { day: '25', desc: 'PADARIA DO BAIRRO', amt: Math.round(64 * factor), cat: 'Mercado' },
    ];

    for (const item of cardItems) {
      santCardTxs.push({
        id: `dev_card_${bm}_${item.day}_${item.cat}`,
        date: `${y}-${mm}-${item.day}`,
        billingMonth: bm,
        description: item.desc,
        amount: item.amt,
        type: 'expense',
        source: 'santander_card',
        origin,
        legacyCategory: isLegacy ? item.cat : undefined,
      });
    }

    // Estabelecimento classificado no legado (2025) que reaparece em 2026 sem regra explícita -> aprendizado privado!
    if (isLegacy || m === 9) {
      santCardTxs.push({
        id: `dev_card_cantina_${bm}`,
        date: `${y}-${mm}-17`,
        billingMonth: bm,
        description: 'CANTINA BAIRRO EXEMPLO',
        amount: 78.5,
        type: 'expense',
        source: 'santander_card',
        origin,
        legacyCategory: isLegacy ? 'Restaurante' : undefined,
      });
    }
    // Compra nova sem regra em 2026 -> cai em "Sem Categoria" (testa atalho rápido na UI)
    if (y === 2026 && m === 9) {
      santCardTxs.push({
        id: `dev_card_uncat_${bm}`,
        date: `${y}-${mm}-21`,
        billingMonth: bm,
        description: 'LOJA LOCAL NOVA EXEMPLO',
        amount: 145.0,
        type: 'expense',
        source: 'santander_card',
        origin,
      });
    }
  }

  // Parcelamentos fictícios (3 ativos em Out/2026 + 2 quitados) apenas em Modo DEV
  const devInstallmentPlans: Array<{
    desc: string;
    cat: string;
    amount: number;
    total: number;
    startYear: number;
    startMonth0: number;
    emitted: number;
    cardLast4: string;
  }> = [
    { desc: 'NOTEBOOK LOJA TECH', cat: 'Lojas', amount: 349.9, total: 10, startYear: 2026, startMonth0: 6, emitted: 4, cardLast4: '4953' },
    { desc: 'PASSAGEM AEREA EXEMPLO', cat: 'Lazer', amount: 285.0, total: 5, startYear: 2026, startMonth0: 7, emitted: 3, cardLast4: '4953' },
    { desc: 'MOVEIS CASA EXEMPLO', cat: 'Moradia', amount: 189.5, total: 6, startYear: 2026, startMonth0: 5, emitted: 5, cardLast4: '8120' },
    { desc: 'FONE BLUETOOTH EXEMPLO', cat: 'Lojas', amount: 119.9, total: 3, startYear: 2026, startMonth0: 5, emitted: 3, cardLast4: '4953' },
    { desc: 'CURSO ONLINE EXEMPLO', cat: 'Serviços', amount: 145.0, total: 4, startYear: 2026, startMonth0: 1, emitted: 4, cardLast4: '8120' },
  ];

  for (const plan of devInstallmentPlans) {
    for (let k = 0; k < plan.emitted; k += 1) {
      let iy = plan.startYear;
      let im = plan.startMonth0 + k;
      while (im > 11) {
        im -= 12;
        iy += 1;
      }
      const bm = `${iy}-${String(im + 1).padStart(2, '0')}`;
      const mm = String(im + 1).padStart(2, '0');
      santCardTxs.push({
        id: `dev_inst_${plan.desc.replace(/\s+/g, '_')}_${k + 1}`,
        date: `${iy}-${mm}-06`,
        billingMonth: bm,
        description: plan.desc,
        amount: plan.amount,
        type: 'expense',
        source: 'santander_card',
        origin: 'pdf',
        installment: { current: k + 1, total: plan.total },
        cardLast4: plan.cardLast4,
        legacyCategory: plan.cat,
      });
    }
  }

  return [
    {
      fileId: 'dev_sample_brad',
      fileName: 'Exemplo-Bradesco-DEV.pdf',
      folderId: 'dev',
      source: 'bradesco',
      origin: 'pdf',
      modifiedTime: now,
      referenceYear: 2026,
      referenceMonth: 9,
      billingMonth: '2026-10',
      closingBalance: bradBal,
      checksum: { matched: true, parsedCredits: 139600, parsedDebits: 56000, parsedBalance: bradBal },
      transactions: bradTxs,
      parsedAt: now,
    },
    {
      fileId: 'dev_sample_sant',
      fileName: 'Exemplo-Santander-DEV.pdf',
      folderId: 'dev',
      source: 'santander_account',
      origin: 'pdf',
      modifiedTime: now,
      referenceYear: 2026,
      referenceMonth: 9,
      billingMonth: '2026-10',
      closingBalance: santBal,
      checksum: { matched: true, parsedCredits: 28000, parsedDebits: 17500, parsedBalance: santBal },
      transactions: santAccTxs,
      parsedAt: now,
    },
    {
      fileId: 'dev_sample_card',
      fileName: 'Exemplo-Cartao-DEV.pdf',
      folderId: 'dev',
      source: 'santander_card',
      origin: 'pdf',
      modifiedTime: now,
      referenceYear: 2026,
      referenceMonth: 9,
      billingMonth: '2026-10',
      checksum: { matched: true, parsedCredits: 0, parsedDebits: 15000 },
      transactions: santCardTxs,
      parsedAt: now,
    },
  ];
}

function createDevSampleGoals(): FinancialGoal[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'dev_goal_emergency',
      title: 'Reserva de Emergência',
      targetAmount: 150000,
      currentAmount: 0,
      monthlyContribution: 2500,
      annualYieldPct: 10,
      priority: 'alta',
      icon: 'shield',
      trackRealBalance: true,
      notes: 'Vinculada automaticamente ao Saldo Real consolidado (Bradesco + Santander).',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'dev_goal_trip',
      title: 'Viagem Férias de Verão',
      targetAmount: 12000,
      currentAmount: 4200,
      monthlyContribution: 850,
      annualYieldPct: 8.5,
      priority: 'media',
      icon: 'plane',
      notes: 'Hospedagem, alimentação e passeios com margem de segurança.',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'dev_goal_laptop',
      title: 'Upgrade Notebook Pro',
      targetAmount: 9500,
      currentAmount: 6800,
      monthlyContribution: 600,
      priority: 'baixa',
      icon: 'laptop',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function createDevSamplePortfolio(): PortfolioState {
  const now = new Date();
  const nowIso = now.toISOString();
  const matDate = new Date(now.getTime() + 48 * 86_400_000);
  const maturitySoon = `${matDate.getFullYear()}-${String(matDate.getMonth() + 1).padStart(2, '0')}-${String(matDate.getDate()).padStart(2, '0')}`;

  const assets: PortfolioAsset[] = [
    {
      id: 'dev_asset_selic',
      name: 'Tesouro Selic Exemplo',
      institution: 'Corretora Demo',
      assetClass: 'reserve_d0',
      bucket: 'reserve',
      liquidity: 'd0',
      investedAmount: 18000,
      currentValue: 19620,
      notes: 'Reserva líquida de emergência com resgate imediato (D+0).',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'dev_asset_cdb',
      name: 'CDB 105% CDI Exemplo',
      institution: 'Banco Demo',
      assetClass: 'rf_pos',
      bucket: 'housing',
      liquidity: 'maturity',
      maturityDate: maturitySoon,
      investedAmount: 24000,
      currentValue: 26340,
      notes: 'Entrada da casa própria — vencimento próximo para testar alerta.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'dev_asset_ipca',
      name: 'Tesouro IPCA+ Exemplo',
      institution: 'Corretora Demo',
      assetClass: 'ipca',
      bucket: 'housing',
      liquidity: 'd1',
      investedAmount: 15000,
      currentValue: 16480,
      notes: 'Proteção contra inflação para horizonte de médio prazo.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'dev_asset_fii',
      name: 'FII Tijolo Exemplo',
      institution: 'Corretora Demo',
      assetClass: 'fiis',
      bucket: 'long_term',
      liquidity: 'd1',
      investedAmount: 8500,
      currentValue: 9120,
      notes: 'Geração de renda passiva mensal.',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'dev_asset_etf',
      name: 'ETF Global Exemplo',
      institution: 'Corretora Global',
      assetClass: 'etf_ext',
      bucket: 'long_term',
      liquidity: 'd1',
      investedAmount: 11000,
      currentValue: 12650,
      notes: 'Diversificação internacional para longo prazo (FIRE).',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const snapshots = [
    { month: '2026-05', totalInvested: 65000, totalValue: 68200 },
    { month: '2026-06', totalInvested: 67500, totalValue: 71350 },
    { month: '2026-07', totalInvested: 70000, totalValue: 74900 },
    { month: '2026-08', totalInvested: 72200, totalValue: 77820 },
    { month: '2026-09', totalInvested: 74500, totalValue: 81180 },
    { month: '2026-10', totalInvested: 76500, totalValue: 84210 },
  ].map((s) => ({
    month: s.month,
    recordedAt: nowIso,
    totalInvested: s.totalInvested,
    totalValue: s.totalValue,
    byClass: {
      reserve_d0: Math.round(s.totalValue * 0.23),
      rf_pos: Math.round(s.totalValue * 0.31),
      ipca: Math.round(s.totalValue * 0.20),
      fiis: Math.round(s.totalValue * 0.11),
      etf_ext: Math.round(s.totalValue * 0.15),
    },
    byBucket: {
      reserve: Math.round(s.totalValue * 0.23),
      housing: Math.round(s.totalValue * 0.51),
      long_term: Math.round(s.totalValue * 0.26),
    },
  }));

  return {
    assets,
    targetAllocation: { ...DEFAULT_PORTFOLIO_STATE.targetAllocation },
    rebalanceScope: 'all',
    snapshots,
    benchmarks: {
      cdiAnnualPct: 10.9,
      ipcaAnnualPct: 4.5,
      source: 'manual',
    },
    updatedAt: nowIso,
  };
}

function createDevSampleHomePlan(): HomePlanState {
  const nowIso = new Date().toISOString();
  return {
    activeScenarioId: 'dev_home_ready',
    updatedAt: nowIso,
    scenarios: [
      {
        id: 'dev_home_ready',
        name: 'Apto Pronto Exemplo',
        mode: 'ready',
        propertyPrice: 480000,
        downPaymentPct: 20,
        closingCostsPct: 4.5,
        renovationBudget: 30000,
        postPurchaseReserveMonths: 3,
        useFgtsInDownPayment: true,
        fgtsBalance: 28000,
        fgtsMonthlyDeposit: 600,
        useFgtsEvery24Months: true,
        priceIndexAnnualPct: 4.5,
        constructionMonths: 0,
        monthlyContribution: 2200,
        investmentYieldAnnualPct: 9.5,
        financingTermMonths: 360,
        interestRateAnnualPct: 10.5,
        trAnnualPct: 1.5,
        monthlyInsuranceAndFees: 160,
        extraMonthlyAmortization: 500,
        extraAmortizationMode: 'reduce_term',
        preferredSystem: 'sac',
        currentRentMonthly: 2000,
        rentIndexAnnualPct: 4.5,
        propertyAppreciationAnnualPct: 5.5,
        ownerExtraCostsMonthly: 450,
        waitYears: 2,
        notes: 'Cenário fictício pronto para morar (exclusivo Modo DEV).',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'dev_home_offplan',
        name: 'Apto na Planta Exemplo',
        mode: 'off_plan',
        propertyPrice: 560000,
        downPaymentPct: 20,
        closingCostsPct: 4.5,
        renovationBudget: 50000,
        postPurchaseReserveMonths: 3,
        useFgtsInDownPayment: true,
        fgtsBalance: 28000,
        fgtsMonthlyDeposit: 600,
        useFgtsEvery24Months: true,
        priceIndexAnnualPct: 6.5,
        constructionMonths: 24,
        monthlyContribution: 2500,
        investmentYieldAnnualPct: 9.5,
        financingTermMonths: 360,
        interestRateAnnualPct: 10.2,
        trAnnualPct: 1.5,
        monthlyInsuranceAndFees: 180,
        extraMonthlyAmortization: 750,
        extraAmortizationMode: 'reduce_term',
        preferredSystem: 'sac',
        currentRentMonthly: 2000,
        rentIndexAnnualPct: 4.5,
        propertyAppreciationAnnualPct: 6.0,
        ownerExtraCostsMonthly: 500,
        waitYears: 2,
        notes: 'Cenário fictício na planta com correção INCC durante a obra (exclusivo Modo DEV).',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
  };
}

export function FinanceDataProvider({ children }: { children: ReactNode }) {
  const { status: authStatus, accessToken, user, isDevPreview } = useAuth();
  const {
    settings,
    replaceSettings,
    renameCategoryInSettings,
    deleteCategoryInSettings,
  } = useSettings();

  const [parsedFiles, setParsedFiles] = useState<CachedParsedFile[]>([]);
  const [categoryRules, setCategoryRules] = useState<CategoryRule[]>(DEFAULT_CATEGORY_RULES);
  const [manualOverrides, setManualOverrides] = useState<Record<string, ManualTransactionOverride>>({});
  const [allGoals, setAllGoals] = useState<FinancialGoal[]>([]);
  const [portfolioState, setPortfolioState] = useState<PortfolioState>(() => ({
    ...DEFAULT_PORTFOLIO_STATE,
    assets: [],
    targetAllocation: { ...DEFAULT_PORTFOLIO_STATE.targetAllocation },
    snapshots: [],
    benchmarks: { ...DEFAULT_PORTFOLIO_STATE.benchmarks },
  }));
  const [homePlanState, setHomePlanState] = useState<HomePlanState>(() => ({
    ...DEFAULT_HOME_PLAN_STATE,
    scenarios: [],
  }));
  const [goalImagesFolderId, setGoalImagesFolderId] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncFolderId, setSyncFolderId] = useState<string | null>(null);
  const [syncFileId, setSyncFileId] = useState<string | null>(null);
  const [backupUpdatedAt, setBackupUpdatedAt] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncProgress, setSyncProgress] = useState<SyncProgress>(IDLE_PROGRESS);
  const [syncErrors, setSyncErrors] = useState<SyncErrorItem[]>([]);
  const [isCacheReady, setIsCacheReady] = useState(false);

  const autoSyncedTokenRef = useRef<string | null>(null);
  const isDirtyRef = useRef(false);
  const lastSyncedSettingsJsonRef = useRef<string | null>(null);
  const syncInFlightRef = useRef(false);
  const parsedFilesRef = useRef<CachedParsedFile[]>([]);
  parsedFilesRef.current = parsedFiles;
  const allGoalsRef = useRef<FinancialGoal[]>([]);
  allGoalsRef.current = allGoals;
  const portfolioRef = useRef<PortfolioState>(portfolioState);
  portfolioRef.current = portfolioState;
  const homePlanRef = useRef<HomePlanState>(homePlanState);
  homePlanRef.current = homePlanState;

  // 1. Hidrata cache local (IndexedDB) ao montar
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [files, meta] = await Promise.all([loadAllParsedFiles(), loadLocalMeta()]);
        if (!active) return;
        setParsedFiles(files);
        setCategoryRules(meta.categoryRules);
        setManualOverrides(meta.manualOverrides);
        setAllGoals(meta.goals ?? []);
        setPortfolioState(meta.portfolio ?? DEFAULT_PORTFOLIO_STATE);
        setHomePlanState(meta.homePlan ?? DEFAULT_HOME_PLAN_STATE);
        setGoalImagesFolderId(meta.goalImagesFolderId ?? null);
        setLastSyncedAt(meta.lastSyncedAt);
        setSyncFolderId(meta.syncFolderId);
        setSyncFileId(meta.syncFileId);
        setBackupUpdatedAt(meta.syncUpdatedAt);
        lastSyncedSettingsJsonRef.current = JSON.stringify(settings);
      } catch {
        // Mantém estado vazio seguro se cache local estiver indisponível
      } finally {
        if (active) setIsCacheReady(true);
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Marca dirty quando configurações ou Contas & Cartões mudam após hidratação
  useEffect(() => {
    if (!isCacheReady) return;
    const serialized = JSON.stringify(settings);
    if (lastSyncedSettingsJsonRef.current === null) {
      lastSyncedSettingsJsonRef.current = serialized;
      return;
    }
    if (serialized !== lastSyncedSettingsJsonRef.current) {
      isDirtyRef.current = true;
      lastSyncedSettingsJsonRef.current = serialized;
    }
  }, [isCacheReady, settings]);

  // 2. Persiste metadados no IndexedDB sempre que mudarem
  useEffect(() => {
    if (!isCacheReady) return;
    void saveLocalMeta({
      categoryRules,
      manualOverrides,
      goals: allGoals,
      portfolio: portfolioState,
      homePlan: homePlanState,
      goalImagesFolderId,
      lastSyncedAt,
      syncFolderId,
      syncFileId,
      syncUpdatedAt: backupUpdatedAt,
    });
  }, [
    isCacheReady,
    categoryRules,
    manualOverrides,
    allGoals,
    portfolioState,
    homePlanState,
    goalImagesFolderId,
    lastSyncedAt,
    syncFolderId,
    syncFileId,
    backupUpdatedAt,
  ]);

  // 3. Sincronização incremental com Google Drive (PDFs/OFX/CSV + Histórico + Metas + Carteira + Casa Própria + Contas)
  const syncDrive = useCallback(
    async (options?: { forceReprocess?: boolean }) => {
      if (!accessToken || isDevPreview || syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      setSyncStatus('syncing');
      setSyncErrors([]);

      try {
        const result = await syncDriveIncremental(
          accessToken,
          settings,
          parsedFilesRef.current,
          backupUpdatedAt,
          Boolean(options?.forceReprocess),
          setSyncProgress,
        );

        await replaceAllParsedFiles(result.files);
        setParsedFiles(result.files);
        setSyncFolderId(result.syncFolderId);
        setSyncFileId(result.syncFileId);
        setLastSyncedAt(result.syncedAt);
        setSyncErrors(result.errors);

        if (result.remoteState) {
          // Sempre mescla ajustes manuais, metas, carteira e casa própria com segurança (por updatedAt/deletedAt)
          setManualOverrides((prev) =>
            mergeManualOverrides(prev, result.remoteState?.manualOverrides ?? {}),
          );
          if (Array.isArray(result.remoteState.goals)) {
            setAllGoals((prev) => mergeGoals(prev, result.remoteState?.goals ?? []));
          }
          if (result.remoteState.portfolio) {
            setPortfolioState((prev) =>
              mergePortfolioStates(prev, result.remoteState?.portfolio),
            );
          }
          if (result.remoteState.homePlan) {
            setHomePlanState((prev) =>
              mergeHomePlanStates(prev, result.remoteState?.homePlan),
            );
          }

          if (result.remoteIsNewer) {
            const remoteAccounts = Array.isArray(result.remoteState.settings.accounts)
              ? result.remoteState.settings.accounts
              : [];
            const mergedAccounts =
              remoteAccounts.length > 0
                ? mergeAccounts(ensureAccountsFromSettings(settings), remoteAccounts)
                : ensureAccountsFromSettings(settings);
            const nextSettings = {
              ...result.remoteState.settings,
              // Trava de segurança: allowedEmail local nunca é sobrescrito pelo arquivo remoto
              allowedEmail: settings.allowedEmail,
              accounts: mergedAccounts,
              driveFolders: syncLegacyDriveFolders(
                mergedAccounts,
                result.remoteState.settings.driveFolders,
              ),
            };
            lastSyncedSettingsJsonRef.current = JSON.stringify(nextSettings);
            replaceSettings(nextSettings);
            setCategoryRules(
              Array.isArray(result.remoteState.categoryRules)
                ? result.remoteState.categoryRules
                : DEFAULT_CATEGORY_RULES,
            );
            setBackupUpdatedAt(result.remoteState.updatedAt);
            isDirtyRef.current = false;
          }
        }

        setSyncStatus(result.errors.length > 0 ? 'error' : 'synced');
      } catch (err) {
        setSyncErrors([
          {
            fileName: 'Google Drive',
            message: err instanceof Error ? err.message : 'Erro ao sincronizar com o Drive.',
          },
        ]);
        setSyncStatus('error');
        setSyncProgress({
          phase: 'idle',
          message: 'Falha ao sincronizar com o Google Drive.',
          current: 0,
          total: 0,
        });
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [accessToken, isDevPreview, settings, backupUpdatedAt, replaceSettings],
  );

  // 4. Dispara sync automático uma vez por sessão real de login Google
  useEffect(() => {
    if (
      isCacheReady &&
      authStatus === 'authenticated' &&
      accessToken &&
      !isDevPreview &&
      autoSyncedTokenRef.current !== accessToken
    ) {
      autoSyncedTokenRef.current = accessToken;
      void syncDrive();
    }
  }, [isCacheReady, authStatus, accessToken, isDevPreview, syncDrive]);

  // 5. Push com debounce de configurações/contas/regras/ajustes/metas/carteira/casa própria para minhas-financas-sync.json
  useEffect(() => {
    if (
      !isCacheReady ||
      !isDirtyRef.current ||
      authStatus !== 'authenticated' ||
      !accessToken ||
      isDevPreview
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      void pushSyncStateToDrive(
        accessToken,
        settings,
        categoryRules,
        manualOverrides,
        syncFolderId,
        syncFileId,
        allGoals,
        portfolioState,
        homePlanState,
      )
        .then((res) => {
          setSyncFolderId(res.syncFolderId);
          setSyncFileId(res.syncFileId);
          setBackupUpdatedAt(res.updatedAt);
          isDirtyRef.current = false;
        })
        .catch(() => {
          // Mantém dirty para tentar novamente no próximo ajuste ou sync
        });
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [
    isCacheReady,
    authStatus,
    accessToken,
    isDevPreview,
    settings,
    categoryRules,
    manualOverrides,
    allGoals,
    portfolioState,
    homePlanState,
    syncFolderId,
    syncFileId,
  ]);

  // 6. Envio de PDF para o Drive (ou importação local no modo DEV)
  const uploadPdfToDrive = useCallback(
    async (fileName: string, fileBlob: Blob, parsed: ParsedPdfResult): Promise<CachedParsedFile> => {
      let record: CachedParsedFile;

      if (accessToken && !isDevPreview) {
        record = await uploadAndStorePdf(accessToken, settings, fileName, fileBlob, parsed);
      } else {
        record = buildCachedFileRecord(
          {
            fileId: `local_${Date.now()}_${fileName.replace(/[^a-z0-9]/gi, '_')}`,
            fileName,
            folderId: getFolderIdForSource(settings, parsed.source),
            source: parsed.source,
            accountId: parsed.source,
            origin: 'pdf',
            modifiedTime: new Date().toISOString(),
            sizeBytes: fileBlob.size,
          },
          parsed,
        );
      }

      await saveParsedFile(record);
      setParsedFiles((prev) => {
        const filtered = prev.filter((item) => item.fileId !== record.fileId);
        return [...filtered, record];
      });
      setLastSyncedAt(new Date().toISOString());
      return record;
    },
    [accessToken, isDevPreview, settings],
  );

  // 6b. Envio genérico de extrato (PDF, OFX ou CSV) vinculado a qualquer conta/cartão cadastrado
  const uploadStatementFile = useCallback(
    async (
      account: FinancialAccount,
      fileName: string,
      fileBlob: Blob,
      parsed: ParsedPdfResult,
      origin: DataOrigin,
      mimeType: string,
    ): Promise<CachedParsedFile> => {
      let record: CachedParsedFile;

      if (accessToken && !isDevPreview) {
        record = await uploadAndStoreStatement(
          accessToken,
          settings,
          account,
          fileName,
          fileBlob,
          parsed,
          origin,
          mimeType,
        );
      } else {
        record = buildCachedFileRecord(
          {
            fileId: `local_${Date.now()}_${fileName.replace(/[^a-z0-9]/gi, '_')}`,
            fileName,
            folderId: getFolderIdForAccount(settings, account) || 'local',
            source: parsed.source,
            accountId: account.id,
            origin,
            modifiedTime: new Date().toISOString(),
            sizeBytes: fileBlob.size,
          },
          parsed,
        );
      }

      await saveParsedFile(record);
      setParsedFiles((prev) => {
        const filtered = prev.filter((item) => item.fileId !== record.fileId);
        return [...filtered, record];
      });
      setLastSyncedAt(new Date().toISOString());
      return record;
    },
    [accessToken, isDevPreview, settings],
  );

  const exportSafeBackup = useCallback(
    () =>
      buildSafeBackupExport({
        settings,
        categoryRules,
        manualOverrides,
        goals: allGoalsRef.current,
        portfolio: portfolioRef.current,
        homePlan: homePlanRef.current,
      }),
    [settings, categoryRules, manualOverrides],
  );

  const importSafeBackup = useCallback(
    (payload: SafeBackupPayload, mode: 'merge' | 'replace') => {
      const next = applyBackupToState(
        {
          settings,
          categoryRules,
          manualOverrides,
          goals: allGoalsRef.current,
          portfolio: portfolioRef.current,
          homePlan: homePlanRef.current,
        },
        payload,
        mode,
      );
      isDirtyRef.current = true;
      lastSyncedSettingsJsonRef.current = JSON.stringify(next.settings);
      replaceSettings(next.settings);
      setCategoryRules(next.categoryRules);
      setManualOverrides(next.manualOverrides);
      setAllGoals(next.goals);
      setPortfolioState(next.portfolio);
      setHomePlanState(next.homePlan);
    },
    [settings, categoryRules, manualOverrides, replaceSettings],
  );

  const loadDevSampleData = useCallback(() => {
    // Eliminado automaticamente pelo Vite no build de produção
    if (!import.meta.env.DEV) return;
    const sample = createDevFixtureFiles();
    setParsedFiles(sample);
    setAllGoals((prev) => (prev.length > 0 ? prev : createDevSampleGoals()));
    setPortfolioState((prev) =>
      prev.assets.some((a) => !a.deletedAt) ? prev : createDevSamplePortfolio(),
    );
    setHomePlanState((prev) =>
      prev.scenarios.some((s) => !s.deletedAt) ? prev : createDevSampleHomePlan(),
    );
    setLastSyncedAt(new Date().toISOString());
  }, []);

  const addCategoryRule = useCallback((rule: Omit<CategoryRule, 'id'>) => {
    const cleanPattern = rule.pattern.trim();
    const cleanCategory = rule.category.trim();
    if (!cleanPattern || !cleanCategory || normalizeText(cleanCategory) === 'sem categoria') return;
    isDirtyRef.current = true;
    const id = `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setCategoryRules((prev) => [
      { ...rule, id, pattern: cleanPattern, category: cleanCategory },
      ...prev,
    ]);
  }, []);

  const updateCategoryRule = useCallback((updated: CategoryRule) => {
    const cleanPattern = updated.pattern.trim();
    const cleanCategory = updated.category.trim();
    if (!cleanPattern || !cleanCategory || normalizeText(cleanCategory) === 'sem categoria') return;
    isDirtyRef.current = true;
    setCategoryRules((prev) =>
      prev.map((rule) =>
        rule.id === updated.id
          ? { ...updated, pattern: cleanPattern, category: cleanCategory }
          : rule,
      ),
    );
  }, []);

  const bulkAddCategoryRules = useCallback((rules: Array<Omit<CategoryRule, 'id'>>): number => {
    let addedCount = 0;
    const valid = rules.filter((r) => {
      const cleanCategory = r.category.trim();
      return (
        r.pattern.trim().length > 0 &&
        cleanCategory.length > 0 &&
        normalizeText(cleanCategory) !== 'sem categoria'
      );
    });
    if (valid.length === 0) return 0;

    isDirtyRef.current = true;
    setCategoryRules((prev) => {
      const existingKeys = new Set(
        prev.map((r) => `${r.pattern.trim().toLowerCase()}|${r.matchType}`),
      );
      const additions: CategoryRule[] = [];
      for (let i = 0; i < valid.length; i += 1) {
        const r = valid[i];
        const key = `${r.pattern.trim().toLowerCase()}|${r.matchType}`;
        if (existingKeys.has(key)) continue;
        existingKeys.add(key);
        additions.push({
          ...r,
          id: `rule_learned_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
          pattern: r.pattern.trim(),
          category: r.category.trim(),
        });
      }
      addedCount = additions.length;
      return additions.length > 0 ? [...additions, ...prev] : prev;
    });
    return addedCount;
  }, []);

  const toggleCategoryRule = useCallback((ruleId: string) => {
    isDirtyRef.current = true;
    setCategoryRules((prev) =>
      prev.map((rule) => (rule.id === ruleId ? { ...rule, enabled: !rule.enabled } : rule)),
    );
  }, []);

  const deleteCategoryRule = useCallback((ruleId: string) => {
    isDirtyRef.current = true;
    setCategoryRules((prev) => prev.filter((rule) => rule.id !== ruleId));
  }, []);

  const resetCategoryRules = useCallback(() => {
    isDirtyRef.current = true;
    setCategoryRules(DEFAULT_CATEGORY_RULES);
  }, []);

  const renameCategoryEverywhere = useCallback(
    (oldName: string, newName: string) => {
      const oldTrim = oldName.trim();
      const newTrim = newName.trim();
      if (!oldTrim || !newTrim || oldTrim.toLowerCase() === newTrim.toLowerCase()) return;
      const oldKey = oldTrim.toLowerCase();
      isDirtyRef.current = true;
      renameCategoryInSettings(oldTrim, newTrim);
      setCategoryRules((prev) =>
        prev.map((r) => (r.category.trim().toLowerCase() === oldKey ? { ...r, category: newTrim } : r)),
      );
      const now = new Date().toISOString();
      setManualOverrides((prev) => {
        const next: Record<string, ManualTransactionOverride> = {};
        for (const [txId, ov] of Object.entries(prev)) {
          if (ov.category && ov.category.trim().toLowerCase() === oldKey) {
            next[txId] = { ...ov, category: newTrim, updatedAt: now };
          } else {
            next[txId] = ov;
          }
        }
        return next;
      });
    },
    [renameCategoryInSettings],
  );

  const deleteCategoryEverywhere = useCallback(
    (name: string, replacementCategory = 'Sem Categoria') => {
      const targetKey = name.trim().toLowerCase();
      if (!targetKey) return;
      const replacement = replacementCategory.trim() || 'Sem Categoria';
      isDirtyRef.current = true;
      deleteCategoryInSettings(name);
      setCategoryRules((prev) =>
        prev.map((r) =>
          r.category.trim().toLowerCase() === targetKey ? { ...r, category: replacement } : r,
        ),
      );
      const now = new Date().toISOString();
      setManualOverrides((prev) => {
        const next: Record<string, ManualTransactionOverride> = {};
        for (const [txId, ov] of Object.entries(prev)) {
          if (ov.category && ov.category.trim().toLowerCase() === targetKey) {
            next[txId] = { ...ov, category: replacement, updatedAt: now };
          } else {
            next[txId] = ov;
          }
        }
        return next;
      });
    },
    [deleteCategoryInSettings],
  );

  const setTransactionCategory = useCallback((txId: string, category: string) => {
    isDirtyRef.current = true;
    setManualOverrides((prev) => ({
      ...prev,
      [txId]: {
        ...prev[txId],
        category,
        updatedAt: new Date().toISOString(),
      },
    }));
  }, []);

  const setTransactionIgnored = useCallback((txId: string, isIgnored: boolean) => {
    isDirtyRef.current = true;
    setManualOverrides((prev) => ({
      ...prev,
      [txId]: {
        ...prev[txId],
        isIgnored,
        updatedAt: new Date().toISOString(),
      },
    }));
  }, []);

  const bulkSetTransactionCategory = useCallback((txIds: string[], category: string) => {
    if (txIds.length === 0 || !category.trim()) return;
    isDirtyRef.current = true;
    const now = new Date().toISOString();
    setManualOverrides((prev) => {
      const next = { ...prev };
      for (const txId of txIds) {
        next[txId] = {
          ...next[txId],
          category,
          updatedAt: now,
        };
      }
      return next;
    });
  }, []);

  const bulkSetTransactionIgnored = useCallback((txIds: string[], isIgnored: boolean) => {
    if (txIds.length === 0) return;
    isDirtyRef.current = true;
    const now = new Date().toISOString();
    setManualOverrides((prev) => {
      const next = { ...prev };
      for (const txId of txIds) {
        next[txId] = {
          ...next[txId],
          isIgnored,
          updatedAt: now,
        };
      }
      return next;
    });
  }, []);

  const restoreManualOverridesSnapshot = useCallback(
    (snapshot: Record<string, ManualTransactionOverride | undefined>) => {
      const entries = Object.entries(snapshot);
      if (entries.length === 0) return;
      isDirtyRef.current = true;
      setManualOverrides((prev) => {
        const next = { ...prev };
        for (const [txId, prevEntry] of entries) {
          if (prevEntry === undefined) {
            delete next[txId];
          } else {
            next[txId] = prevEntry;
          }
        }
        return next;
      });
    },
    [],
  );

  const setTransactionInvestmentFlow = useCallback(
    (txId: string, flow: InvestmentFlowOverride | null) => {
      isDirtyRef.current = true;
      setManualOverrides((prev) => {
        const next: ManualTransactionOverride = {
          ...prev[txId],
          updatedAt: new Date().toISOString(),
        };
        if (flow === null) {
          delete next.investmentFlow;
        } else {
          next.investmentFlow = flow;
          if (flow === 'none') {
            next.isIgnored = false;
          }
        }
        return { ...prev, [txId]: next };
      });
    },
    [],
  );

  const setAuditDecision = useCallback(
    (txId: string, decision: AuditDecisionKind | null, correctedAmount?: number) => {
      isDirtyRef.current = true;
      setManualOverrides((prev) => {
        const next = { ...prev[txId], updatedAt: new Date().toISOString() };
        if (decision === null) {
          delete next.auditDecision;
          delete next.correctedAmount;
        } else {
          next.auditDecision = decision;
          if (decision === 'corrected' && typeof correctedAmount === 'number') {
            next.correctedAmount = correctedAmount;
          } else {
            delete next.correctedAmount;
          }
        }
        return { ...prev, [txId]: next };
      });
    },
    [],
  );

  const trashOldGoalImageIfAny = useCallback(
    async (oldFileId?: string) => {
      if (!oldFileId) return;
      await deleteGoalImageBlob(oldFileId).catch(() => {});
      if (accessToken && !isDevPreview && !oldFileId.startsWith('local_img_')) {
        await trashDriveFile(accessToken, oldFileId).catch(() => {});
      }
    },
    [accessToken, isDevPreview],
  );

  const saveGoal = useCallback(
    async (
      input: GoalUpsertInput,
      newImageFile?: File | null,
      removeImage?: boolean,
    ): Promise<FinancialGoal> => {
      const now = new Date().toISOString();
      const existing = input.id
        ? allGoalsRef.current.find((g) => g.id === input.id)
        : undefined;
      const id =
        existing?.id ??
        input.id ??
        `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      let nextImageDriveFileId = removeImage ? undefined : (input.imageDriveFileId ?? existing?.imageDriveFileId);
      let nextImageUrl = removeImage ? undefined : input.imageUrl;

      if (newImageFile) {
        const compressed = await compressGoalImage(newImageFile, 900, 0.82);
        const safeName = `meta-${id}-${Date.now()}.${compressed.extension}`;
        let uploadedKey = `local_img_${id}_${Date.now()}`;

        if (accessToken && !isDevPreview) {
          const parentFolderId =
            syncFolderId ?? (await findOrCreateSyncFolder(accessToken, settings.syncFolderName));
          if (!syncFolderId) setSyncFolderId(parentFolderId);

          const imagesFolderId =
            goalImagesFolderId ??
            (await findOrCreateSubfolder(accessToken, parentFolderId, GOAL_IMAGES_SUBFOLDER_NAME));
          if (!goalImagesFolderId) setGoalImagesFolderId(imagesFolderId);

          const uploaded = await uploadImageToFolder(
            accessToken,
            imagesFolderId,
            safeName,
            compressed.blob,
            compressed.mimeType,
          );
          uploadedKey = uploaded.id;
        }

        await saveGoalImageBlob(uploadedKey, compressed.blob);
        if (existing?.imageDriveFileId && existing.imageDriveFileId !== uploadedKey) {
          await trashOldGoalImageIfAny(existing.imageDriveFileId);
        }
        nextImageDriveFileId = uploadedKey;
        nextImageUrl = undefined;
      } else if (
        existing?.imageDriveFileId &&
        (removeImage || (nextImageUrl && !nextImageDriveFileId))
      ) {
        await trashOldGoalImageIfAny(existing.imageDriveFileId);
        nextImageDriveFileId = undefined;
      }

      const allocationMode =
        input.allocationMode ?? (input.trackRealBalance ? 'runway_surplus' : 'manual');
      const savedGoal: FinancialGoal = {
        id,
        title: input.title.trim(),
        targetAmount: Math.max(0.01, Number(input.targetAmount)),
        currentAmount:
          allocationMode === 'manual' ? Math.max(0, Number(input.currentAmount || 0)) : 0,
        monthlyContribution:
          input.monthlyContribution !== undefined && input.monthlyContribution > 0
            ? Number(input.monthlyContribution)
            : undefined,
        targetDate: input.targetDate?.trim() || undefined,
        annualYieldPct:
          input.annualYieldPct !== undefined && input.annualYieldPct > 0
            ? Number(input.annualYieldPct)
            : undefined,
        priority: input.priority,
        icon: input.icon?.trim() || 'target',
        imageUrl: nextImageUrl?.trim() || undefined,
        imageDriveFileId: nextImageDriveFileId,
        trackRealBalance: allocationMode === 'runway_surplus',
        allocationMode,
        linkedAccountId:
          allocationMode === 'account' && input.linkedAccountId?.trim()
            ? input.linkedAccountId.trim()
            : undefined,
        linkedBucket:
          allocationMode === 'portfolio_bucket' && input.linkedBucket
            ? input.linkedBucket
            : undefined,
        notes: input.notes?.trim() || undefined,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      isDirtyRef.current = true;
      setAllGoals((prev) => {
        const exists = prev.some((g) => g.id === savedGoal.id);
        return exists
          ? prev.map((g) => (g.id === savedGoal.id ? savedGoal : g))
          : [...prev, savedGoal];
      });

      return savedGoal;
    },
    [accessToken, isDevPreview, syncFolderId, goalImagesFolderId, settings.syncFolderName, trashOldGoalImageIfAny],
  );

  const addGoalContribution = useCallback((goalId: string, amount: number) => {
    const cleanAmount = Number(amount);
    if (!Number.isFinite(cleanAmount) || cleanAmount === 0) return;
    isDirtyRef.current = true;
    const now = new Date().toISOString();
    setAllGoals((prev) =>
      prev.map((g) =>
        g.id === goalId
          ? {
              ...g,
              currentAmount: Math.max(0, Math.round((g.currentAmount + cleanAmount) * 100) / 100),
              updatedAt: now,
            }
          : g,
      ),
    );
  }, []);

  const deleteGoal = useCallback(
    async (goalId: string) => {
      const target = allGoalsRef.current.find((g) => g.id === goalId);
      const now = new Date().toISOString();
      isDirtyRef.current = true;
      setAllGoals((prev) =>
        prev.map((g) =>
          g.id === goalId ? { ...g, deletedAt: now, updatedAt: now } : g,
        ),
      );
      if (target?.imageDriveFileId) {
        await trashOldGoalImageIfAny(target.imageDriveFileId);
      }
    },
    [trashOldGoalImageIfAny],
  );

  const upsertSnapshot = (
    snapshots: PortfolioState['snapshots'],
    snapshot: PortfolioState['snapshots'][number],
  ) =>
    [...snapshots.filter((s) => s.month !== snapshot.month), snapshot].sort((a, b) =>
      a.month.localeCompare(b.month),
    );

  const savePortfolioAsset = useCallback((input: PortfolioAssetUpsertInput): PortfolioAsset => {
    const now = new Date().toISOString();
    const existing = input.id
      ? portfolioRef.current.assets.find((a) => a.id === input.id)
      : undefined;
    const id =
      existing?.id ??
      input.id ??
      `asset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const saved: PortfolioAsset = {
      id,
      name: input.name.trim(),
      institution: input.institution.trim() || 'Corretora',
      assetClass: input.assetClass,
      bucket: input.bucket,
      liquidity: input.liquidity,
      maturityDate: input.maturityDate?.trim() || undefined,
      investedAmount: Math.max(0, Math.round(Number(input.investedAmount || 0) * 100) / 100),
      currentValue: Math.max(0, Math.round(Number(input.currentValue || 0) * 100) / 100),
      notes: input.notes?.trim() || undefined,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    isDirtyRef.current = true;
    setPortfolioState((prev) => {
      const exists = prev.assets.some((a) => a.id === saved.id);
      return {
        ...prev,
        assets: exists
          ? prev.assets.map((a) => (a.id === saved.id ? saved : a))
          : [...prev.assets, saved],
        updatedAt: now,
      };
    });
    return saved;
  }, []);

  const deletePortfolioAsset = useCallback((assetId: string) => {
    const now = new Date().toISOString();
    isDirtyRef.current = true;
    setPortfolioState((prev) => ({
      ...prev,
      assets: prev.assets.map((a) =>
        a.id === assetId ? { ...a, deletedAt: now, updatedAt: now } : a,
      ),
      updatedAt: now,
    }));
  }, []);

  const batchUpdatePortfolioAssets = useCallback(
    (
      updates: Array<{ id: string; investedAmount: number; currentValue: number }>,
      alsoRecordSnapshot = true,
    ) => {
      const now = new Date().toISOString();
      const map = new Map(updates.map((u) => [u.id, u]));
      isDirtyRef.current = true;
      setPortfolioState((prev) => {
        const nextAssets = prev.assets.map((a) => {
          const upd = map.get(a.id);
          if (!upd) return a;
          return {
            ...a,
            investedAmount: Math.max(0, Math.round(Number(upd.investedAmount || 0) * 100) / 100),
            currentValue: Math.max(0, Math.round(Number(upd.currentValue || 0) * 100) / 100),
            updatedAt: now,
          };
        });
        const draft: PortfolioState = { ...prev, assets: nextAssets, updatedAt: now };
        if (!alsoRecordSnapshot) return draft;
        const snap = buildSnapshotFromPortfolio(draft);
        return {
          ...draft,
          snapshots: upsertSnapshot(prev.snapshots, snap),
        };
      });
    },
    [],
  );

  const recordPortfolioSnapshot = useCallback((yearMonth?: string) => {
    const now = new Date().toISOString();
    isDirtyRef.current = true;
    setPortfolioState((prev) => {
      const snap = buildSnapshotFromPortfolio(prev, yearMonth);
      return {
        ...prev,
        snapshots: upsertSnapshot(prev.snapshots, snap),
        updatedAt: now,
      };
    });
  }, []);

  const setPortfolioTargetAllocation = useCallback((targets: Record<AssetClassId, number>) => {
    const now = new Date().toISOString();
    isDirtyRef.current = true;
    setPortfolioState((prev) => ({
      ...prev,
      targetAllocation: normalizePortfolioTargets(targets),
      updatedAt: now,
    }));
  }, []);

  const setPortfolioRebalanceScope = useCallback((scope: RebalanceScope) => {
    const now = new Date().toISOString();
    isDirtyRef.current = true;
    setPortfolioState((prev) => ({
      ...prev,
      rebalanceScope: scope,
      updatedAt: now,
    }));
  }, []);

  const setPortfolioBenchmarks = useCallback((benchmarks: PortfolioBenchmarks) => {
    const now = new Date().toISOString();
    isDirtyRef.current = true;
    setPortfolioState((prev) => ({
      ...prev,
      benchmarks,
      updatedAt: now,
    }));
  }, []);

  const importPortfolioAssets = useCallback(
    (drafts: PortfolioAssetDraft[], mode: 'append' | 'replace') => {
      if (drafts.length === 0) return;
      const now = new Date().toISOString();
      const imported: PortfolioAsset[] = drafts.map((d, idx) => ({
        id: `asset_csv_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        ...d,
        createdAt: now,
        updatedAt: now,
      }));
      isDirtyRef.current = true;
      setPortfolioState((prev) => {
        const nextAssets =
          mode === 'replace'
            ? [
                ...prev.assets
                  .filter((a) => !a.deletedAt)
                  .map((a) => ({ ...a, deletedAt: now, updatedAt: now })),
                ...imported,
              ]
            : [...prev.assets, ...imported];
        return {
          ...prev,
          assets: nextAssets,
          updatedAt: now,
        };
      });
    },
    [],
  );

  const saveHomeScenario = useCallback((input: HomeScenarioUpsertInput): HomeScenario => {
    const now = new Date().toISOString();
    const existing = input.id
      ? homePlanRef.current.scenarios.find((s) => s.id === input.id)
      : undefined;
    const id =
      existing?.id ??
      input.id ??
      `home_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const saved: HomeScenario = {
      ...input,
      id,
      name: input.name.trim() || 'Cenário',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    isDirtyRef.current = true;
    setHomePlanState((prev) => {
      const exists = prev.scenarios.some((s) => s.id === saved.id);
      const nextScenarios = exists
        ? prev.scenarios.map((s) => (s.id === saved.id ? saved : s))
        : [...prev.scenarios, saved];
      return {
        scenarios: nextScenarios,
        activeScenarioId: saved.id,
        updatedAt: now,
      };
    });
    return saved;
  }, []);

  const deleteHomeScenario = useCallback((scenarioId: string) => {
    const now = new Date().toISOString();
    isDirtyRef.current = true;
    setHomePlanState((prev) => {
      const nextScenarios = prev.scenarios.map((s) =>
        s.id === scenarioId ? { ...s, deletedAt: now, updatedAt: now } : s,
      );
      const nextActive =
        prev.activeScenarioId === scenarioId
          ? (nextScenarios.find((s) => !s.deletedAt)?.id ?? null)
          : prev.activeScenarioId;
      return {
        scenarios: nextScenarios,
        activeScenarioId: nextActive,
        updatedAt: now,
      };
    });
  }, []);

  const setActiveHomeScenario = useCallback((scenarioId: string) => {
    const now = new Date().toISOString();
    isDirtyRef.current = true;
    setHomePlanState((prev) => ({
      ...prev,
      activeScenarioId: scenarioId,
      updatedAt: now,
    }));
  }, []);

  const duplicateHomeScenario = useCallback((scenarioId: string): HomeScenario | null => {
    const activeCount = homePlanRef.current.scenarios.filter((s) => !s.deletedAt).length;
    if (activeCount >= MAX_HOME_SCENARIOS) return null;
    const source = homePlanRef.current.scenarios.find((s) => s.id === scenarioId && !s.deletedAt);
    if (!source) return null;
    const now = new Date().toISOString();
    const copy: HomeScenario = {
      ...source,
      id: `home_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${source.name} (Cópia)`,
      linkedGoalId: undefined,
      createdAt: now,
      updatedAt: now,
    };
    isDirtyRef.current = true;
    setHomePlanState((prev) => ({
      scenarios: [...prev.scenarios, copy],
      activeScenarioId: copy.id,
      updatedAt: now,
    }));
    return copy;
  }, []);

  const activeGoals = useMemo(
    () => allGoals.filter((g) => !g.deletedAt),
    [allGoals],
  );

  const pdfFileCount = useMemo(
    () => parsedFiles.filter((f) => f.origin !== 'legacy_sheet').length,
    [parsedFiles],
  );
  const legacyFileCount = useMemo(
    () => parsedFiles.filter((f) => f.origin === 'legacy_sheet').length,
    [parsedFiles],
  );

  // Une PDFs + Histórico Legado removendo qualquer sobreposição de jan/2026+
  const rawTransactions = useMemo<RawParsedTransaction[]>(
    () => mergePdfAndLegacyTransactions(parsedFiles),
    [parsedFiles],
  );

  const transactions = useMemo<Transaction[]>(
    () =>
      applyCategorization(
        rawTransactions,
        settings,
        categoryRules,
        manualOverrides,
        user?.name,
      ),
    [rawTransactions, settings, categoryRules, manualOverrides, user?.name],
  );

  const value = useMemo<FinanceDataContextValue>(
    () => ({
      parsedFiles,
      pdfFileCount,
      legacyFileCount,
      transactions,
      rawTransactions,
      categoryRules,
      manualOverrides,
      goals: activeGoals,
      portfolio: portfolioState,
      homePlan: homePlanState,
      syncStatus,
      syncProgress,
      syncErrors,
      lastSyncedAt,
      backupUpdatedAt,
      isCacheReady,
      syncDrive,
      uploadPdfToDrive,
      uploadStatementFile,
      exportSafeBackup,
      importSafeBackup,
      addCategoryRule,
      updateCategoryRule,
      bulkAddCategoryRules,
      toggleCategoryRule,
      deleteCategoryRule,
      resetCategoryRules,
      renameCategoryEverywhere,
      deleteCategoryEverywhere,
      setTransactionCategory,
      setTransactionIgnored,
      bulkSetTransactionCategory,
      bulkSetTransactionIgnored,
      restoreManualOverridesSnapshot,
      setTransactionInvestmentFlow,
      setAuditDecision,
      saveGoal,
      addGoalContribution,
      deleteGoal,
      savePortfolioAsset,
      deletePortfolioAsset,
      batchUpdatePortfolioAssets,
      recordPortfolioSnapshot,
      setPortfolioTargetAllocation,
      setPortfolioRebalanceScope,
      setPortfolioBenchmarks,
      importPortfolioAssets,
      saveHomeScenario,
      deleteHomeScenario,
      setActiveHomeScenario,
      duplicateHomeScenario,
      loadDevSampleData,
    }),
    [
      parsedFiles,
      pdfFileCount,
      legacyFileCount,
      transactions,
      rawTransactions,
      categoryRules,
      manualOverrides,
      activeGoals,
      portfolioState,
      homePlanState,
      syncStatus,
      syncProgress,
      syncErrors,
      lastSyncedAt,
      backupUpdatedAt,
      isCacheReady,
      syncDrive,
      uploadPdfToDrive,
      uploadStatementFile,
      exportSafeBackup,
      importSafeBackup,
      addCategoryRule,
      updateCategoryRule,
      bulkAddCategoryRules,
      toggleCategoryRule,
      deleteCategoryRule,
      resetCategoryRules,
      renameCategoryEverywhere,
      deleteCategoryEverywhere,
      setTransactionCategory,
      setTransactionIgnored,
      bulkSetTransactionCategory,
      bulkSetTransactionIgnored,
      restoreManualOverridesSnapshot,
      setTransactionInvestmentFlow,
      setAuditDecision,
      saveGoal,
      addGoalContribution,
      deleteGoal,
      savePortfolioAsset,
      deletePortfolioAsset,
      batchUpdatePortfolioAssets,
      recordPortfolioSnapshot,
      setPortfolioTargetAllocation,
      setPortfolioRebalanceScope,
      setPortfolioBenchmarks,
      importPortfolioAssets,
      saveHomeScenario,
      deleteHomeScenario,
      setActiveHomeScenario,
      duplicateHomeScenario,
      loadDevSampleData,
    ],
  );

  return <FinanceDataContext.Provider value={value}>{children}</FinanceDataContext.Provider>;
}

export function useFinanceData(): FinanceDataContextValue {
  const ctx = useContext(FinanceDataContext);
  if (!ctx) {
    throw new Error('useFinanceData deve ser usado dentro de <FinanceDataProvider>.');
  }
  return ctx;
}
