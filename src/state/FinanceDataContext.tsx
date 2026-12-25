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
import { GOAL_IMAGES_SUBFOLDER_NAME } from '@/config/appConfig';
import {
  ensureAccountsFromSettings,
  mergeAccounts,
  syncLegacyDriveFolders,
} from '@/services/accounts/accountRegistry';
import {
  applyBackupToState,
  buildSafeBackupExport,
  type SafeBackupPayload,
} from '@/services/backup/backupService';
import { applyCategorization } from '@/services/categorizer/categorizer';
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
  mergeManualOverrides,
  pushSyncStateToDrive,
  syncDriveIncremental,
  uploadAndStorePdf,
  uploadAndStoreStatement,
} from '@/services/sync/syncOrchestrator';
import { useAuth } from '@/state/AuthContext';
import { useSettings } from '@/state/SettingsContext';
import type {
  AuditDecisionKind,
  CachedParsedFile,
  CategoryRule,
  DataOrigin,
  FinancialAccount,
  FinancialGoal,
  InvestmentFlowOverride,
  ManualTransactionOverride,
  RawParsedTransaction,
  SyncProgress,
  SyncStatus,
  Transaction,
} from '@/types/schemas';

export type GoalUpsertInput = Omit<FinancialGoal, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & {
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
  toggleCategoryRule: (ruleId: string) => void;
  deleteCategoryRule: (ruleId: string) => void;
  resetCategoryRules: () => void;
  setTransactionCategory: (txId: string, category: string) => void;
  setTransactionIgnored: (txId: string, isIgnored: boolean) => void;
  setTransactionInvestmentFlow: (txId: string, flow: InvestmentFlowOverride | null) => void;
  setAuditDecision: (txId: string, decision: AuditDecisionKind | null, correctedAmount?: number) => void;
  saveGoal: (
    input: GoalUpsertInput,
    newImageFile?: File | null,
    removeImage?: boolean,
  ) => Promise<FinancialGoal>;
  addGoalContribution: (goalId: string, amount: number) => void;
  deleteGoal: (goalId: string) => Promise<void>;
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

export function FinanceDataProvider({ children }: { children: ReactNode }) {
  const { status: authStatus, accessToken, user, isDevPreview } = useAuth();
  const { settings, replaceSettings } = useSettings();

  const [parsedFiles, setParsedFiles] = useState<CachedParsedFile[]>([]);
  const [categoryRules, setCategoryRules] = useState<CategoryRule[]>(DEFAULT_CATEGORY_RULES);
  const [manualOverrides, setManualOverrides] = useState<Record<string, ManualTransactionOverride>>({});
  const [allGoals, setAllGoals] = useState<FinancialGoal[]>([]);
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
    goalImagesFolderId,
    lastSyncedAt,
    syncFolderId,
    syncFileId,
    backupUpdatedAt,
  ]);

  // 3. Sincronização incremental com Google Drive (PDFs/OFX/CSV + Planilha Histórico Legado + Metas + Contas)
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
          // Sempre mescla ajustes manuais e metas com segurança (por updatedAt/deletedAt)
          setManualOverrides((prev) =>
            mergeManualOverrides(prev, result.remoteState?.manualOverrides ?? {}),
          );
          if (Array.isArray(result.remoteState.goals)) {
            setAllGoals((prev) => mergeGoals(prev, result.remoteState?.goals ?? []));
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

  // 5. Push com debounce de configurações/contas/regras/ajustes/metas para minhas-financas-sync.json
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
    },
    [settings, categoryRules, manualOverrides, replaceSettings],
  );

  const loadDevSampleData = useCallback(() => {
    // Eliminado automaticamente pelo Vite no build de produção
    if (!import.meta.env.DEV) return;
    const sample = createDevFixtureFiles();
    setParsedFiles(sample);
    setAllGoals((prev) => (prev.length > 0 ? prev : createDevSampleGoals()));
    setLastSyncedAt(new Date().toISOString());
  }, []);

  const addCategoryRule = useCallback((rule: Omit<CategoryRule, 'id'>) => {
    const cleanPattern = rule.pattern.trim();
    if (!cleanPattern || !rule.category.trim()) return;
    isDirtyRef.current = true;
    const id = `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setCategoryRules((prev) => [{ ...rule, id, pattern: cleanPattern }, ...prev]);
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
      toggleCategoryRule,
      deleteCategoryRule,
      resetCategoryRules,
      setTransactionCategory,
      setTransactionIgnored,
      setTransactionInvestmentFlow,
      setAuditDecision,
      saveGoal,
      addGoalContribution,
      deleteGoal,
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
      toggleCategoryRule,
      deleteCategoryRule,
      resetCategoryRules,
      setTransactionCategory,
      setTransactionIgnored,
      setTransactionInvestmentFlow,
      setAuditDecision,
      saveGoal,
      addGoalContribution,
      deleteGoal,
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
