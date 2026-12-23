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
import { applyCategorization } from '@/services/categorizer/categorizer';
import { DEFAULT_CATEGORY_RULES } from '@/services/categorizer/defaultRules';
import type { ParsedPdfResult } from '@/services/pdf';
import {
  loadAllParsedFiles,
  loadLocalMeta,
  replaceAllParsedFiles,
  saveLocalMeta,
  saveParsedFile,
} from '@/services/storage/indexedDb';
import {
  buildCachedFileRecord,
  getFolderIdForSource,
  mergeManualOverrides,
  pushSyncStateToDrive,
  syncDriveIncremental,
  uploadAndStorePdf,
} from '@/services/sync/syncOrchestrator';
import { useAuth } from '@/state/AuthContext';
import { useSettings } from '@/state/SettingsContext';
import type {
  CachedParsedFile,
  CategoryRule,
  ManualTransactionOverride,
  RawParsedTransaction,
  SyncProgress,
  SyncStatus,
  Transaction,
} from '@/types/schemas';

interface SyncErrorItem {
  fileName: string;
  message: string;
}

interface FinanceDataContextValue {
  parsedFiles: CachedParsedFile[];
  transactions: Transaction[];
  rawTransactions: RawParsedTransaction[];
  categoryRules: CategoryRule[];
  manualOverrides: Record<string, ManualTransactionOverride>;
  syncStatus: SyncStatus;
  syncProgress: SyncProgress;
  syncErrors: SyncErrorItem[];
  lastSyncedAt: string | null;
  backupUpdatedAt: string | null;
  isCacheReady: boolean;
  syncDrive: (options?: { forceReprocess?: boolean }) => Promise<void>;
  uploadPdfToDrive: (fileName: string, fileBlob: Blob, parsed: ParsedPdfResult) => Promise<CachedParsedFile>;
  addCategoryRule: (rule: Omit<CategoryRule, 'id'>) => void;
  toggleCategoryRule: (ruleId: string) => void;
  deleteCategoryRule: (ruleId: string) => void;
  resetCategoryRules: () => void;
  setTransactionCategory: (txId: string, category: string) => void;
  setTransactionIgnored: (txId: string, isIgnored: boolean) => void;
}

const IDLE_PROGRESS: SyncProgress = {
  phase: 'idle',
  message: 'Aguardando sincronização',
  current: 0,
  total: 0,
};

const FinanceDataContext = createContext<FinanceDataContextValue | null>(null);

export function FinanceDataProvider({ children }: { children: ReactNode }) {
  const { status: authStatus, accessToken, user, isDevPreview } = useAuth();
  const { settings, replaceSettings } = useSettings();

  const [parsedFiles, setParsedFiles] = useState<CachedParsedFile[]>([]);
  const [categoryRules, setCategoryRules] = useState<CategoryRule[]>(DEFAULT_CATEGORY_RULES);
  const [manualOverrides, setManualOverrides] = useState<Record<string, ManualTransactionOverride>>({});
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
  const syncInFlightRef = useRef(false);
  const parsedFilesRef = useRef<CachedParsedFile[]>([]);
  parsedFilesRef.current = parsedFiles;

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
        setLastSyncedAt(meta.lastSyncedAt);
        setSyncFolderId(meta.syncFolderId);
        setSyncFileId(meta.syncFileId);
        setBackupUpdatedAt(meta.syncUpdatedAt);
      } catch {
        // Mantém estado vazio seguro se cache local estiver indisponível
      } finally {
        if (active) setIsCacheReady(true);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // 2. Persiste metadados no IndexedDB sempre que mudarem
  useEffect(() => {
    if (!isCacheReady) return;
    void saveLocalMeta({
      categoryRules,
      manualOverrides,
      lastSyncedAt,
      syncFolderId,
      syncFileId,
      syncUpdatedAt: backupUpdatedAt,
    });
  }, [isCacheReady, categoryRules, manualOverrides, lastSyncedAt, syncFolderId, syncFileId, backupUpdatedAt]);

  // 3. Sincronização incremental com Google Drive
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
          replaceSettings(result.remoteState.settings);
          setCategoryRules(
            Array.isArray(result.remoteState.categoryRules)
              ? result.remoteState.categoryRules
              : DEFAULT_CATEGORY_RULES,
          );
          setManualOverrides((prev) =>
            mergeManualOverrides(prev, result.remoteState?.manualOverrides ?? {}),
          );
          setBackupUpdatedAt(result.remoteState.updatedAt);
          isDirtyRef.current = false;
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

  // 5. Push com debounce de configurações/regras/ajustes para minhas-financas-sync.json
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
        // Apenas em Pré-visualização Local (DEV) — importa direto no IndexedDB sem chamar Drive
        record = buildCachedFileRecord(
          {
            fileId: `local_${Date.now()}_${fileName.replace(/[^a-z0-9]/gi, '_')}`,
            fileName,
            folderId: getFolderIdForSource(settings, parsed.source),
            source: parsed.source,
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

  const rawTransactions = useMemo<RawParsedTransaction[]>(
    () => parsedFiles.flatMap((file) => file.transactions),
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
      transactions,
      rawTransactions,
      categoryRules,
      manualOverrides,
      syncStatus,
      syncProgress,
      syncErrors,
      lastSyncedAt,
      backupUpdatedAt,
      isCacheReady,
      syncDrive,
      uploadPdfToDrive,
      addCategoryRule,
      toggleCategoryRule,
      deleteCategoryRule,
      resetCategoryRules,
      setTransactionCategory,
      setTransactionIgnored,
    }),
    [
      parsedFiles,
      transactions,
      rawTransactions,
      categoryRules,
      manualOverrides,
      syncStatus,
      syncProgress,
      syncErrors,
      lastSyncedAt,
      backupUpdatedAt,
      isCacheReady,
      syncDrive,
      uploadPdfToDrive,
      addCategoryRule,
      toggleCategoryRule,
      deleteCategoryRule,
      resetCategoryRules,
      setTransactionCategory,
      setTransactionIgnored,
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
