import {
  CURRENT_PARSER_VERSION,
  DEFAULT_HOME_PLAN_STATE,
  DEFAULT_PORTFOLIO_STATE,
} from '@/config/appConfig';
import {
  defaultSourceForAccount,
  ensureAccountsFromSettings,
} from '@/services/accounts/accountRegistry';
import {
  downloadFileArrayBuffer,
  exportSheetAsXlsx,
  findLegacySheetInFolder,
  findOrCreateSyncFolder,
  listStatementFilesInFolder,
  readSyncStateFile,
  uploadFileToFolder,
  uploadPdfToFolder,
  writeSyncStateFile,
} from '@/services/drive/driveClient';
import {
  detectStatementFileType,
  parseCsvText,
  parseOfxText,
} from '@/services/importers/ofxCsvParser';
import { parseLegacyXlsx } from '@/services/legacy/xlsxParser';
import { parsePdfBuffer, type ParsedPdfResult } from '@/services/pdf';
import type {
  CachedParsedFile,
  CategoryRule,
  DataOrigin,
  FinancialAccount,
  FinancialGoal,
  HomePlanState,
  HomeScenario,
  ManualTransactionOverride,
  PortfolioAsset,
  PortfolioSnapshot,
  PortfolioState,
  SyncProgress,
  SyncStateFile,
  TransactionSource,
  UserSettings,
} from '@/types/schemas';

export function getFolderIdForSource(
  settings: UserSettings,
  source: TransactionSource,
): string {
  const accounts = ensureAccountsFromSettings(settings);
  const byId = accounts.find((a) => a.id === source && a.driveFolderId);
  if (byId?.driveFolderId) return byId.driveFolderId;

  if (source === 'bradesco') return settings.driveFolders.bradesco;
  if (source === 'santander_account') return settings.driveFolders.santanderAccount;
  if (source === 'santander_card') return settings.driveFolders.santanderCard;
  return '';
}

export function getFolderIdForAccount(
  settings: UserSettings,
  account: FinancialAccount,
): string {
  if (account.driveFolderId?.trim()) return account.driveFolderId.trim();
  return getFolderIdForSource(settings, defaultSourceForAccount(account));
}

export function mergeManualOverrides(
  local: Record<string, ManualTransactionOverride>,
  remote: Record<string, ManualTransactionOverride>,
): Record<string, ManualTransactionOverride> {
  const merged: Record<string, ManualTransactionOverride> = { ...local };
  for (const [txId, remoteEntry] of Object.entries(remote)) {
    const localEntry = merged[txId];
    if (!localEntry || remoteEntry.updatedAt >= localEntry.updatedAt) {
      merged[txId] = remoteEntry;
    }
  }
  return merged;
}

/**
 * Une metas de dois dispositivos (PC ↔ celular) comparando `updatedAt` (ou `createdAt`),
 * preservando tombstones `deletedAt` para que exclusões também sincronizem sem perder dados.
 */
export function mergeGoals(
  local: FinancialGoal[],
  remote: FinancialGoal[],
): FinancialGoal[] {
  const map = new Map<string, FinancialGoal>();
  const getTs = (g: FinancialGoal): string => g.updatedAt ?? g.createdAt ?? '';

  for (const g of local) {
    map.set(g.id, g);
  }
  for (const rg of remote) {
    const existing = map.get(rg.id);
    if (!existing || getTs(rg) >= getTs(existing)) {
      map.set(rg.id, rg);
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const tsA = a.createdAt ?? a.updatedAt ?? '';
    const tsB = b.createdAt ?? b.updatedAt ?? '';
    return tsA.localeCompare(tsB);
  });
}

export function pruneOldGoalTombstones(
  goals: FinancialGoal[],
  maxAgeDays = 90,
): FinancialGoal[] {
  const cutoffMs = Date.now() - maxAgeDays * 86_400_000;
  return goals.filter((g) => {
    if (!g.deletedAt) return true;
    const deletedMs = Date.parse(g.deletedAt);
    return Number.isNaN(deletedMs) || deletedMs >= cutoffMs;
  });
}

export function mergePortfolioStates(
  local: PortfolioState | undefined,
  remote: PortfolioState | undefined,
  maxAgeDays = 90,
): PortfolioState {
  const l = local ?? DEFAULT_PORTFOLIO_STATE;
  if (!remote) return l;

  const assetMap = new Map<string, PortfolioAsset>();
  const getAssetTs = (a: PortfolioAsset) => a.updatedAt ?? a.createdAt ?? '';
  for (const a of l.assets) assetMap.set(a.id, a);
  for (const ra of remote.assets) {
    const existing = assetMap.get(ra.id);
    if (!existing || getAssetTs(ra) >= getAssetTs(existing)) {
      assetMap.set(ra.id, ra);
    }
  }

  const cutoffMs = Date.now() - maxAgeDays * 86_400_000;
  const mergedAssets = Array.from(assetMap.values())
    .filter((a) => {
      if (!a.deletedAt) return true;
      const ms = Date.parse(a.deletedAt);
      return Number.isNaN(ms) || ms >= cutoffMs;
    })
    .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));

  const snapMap = new Map<string, PortfolioSnapshot>();
  for (const s of l.snapshots) snapMap.set(s.month, s);
  for (const rs of remote.snapshots) {
    const existing = snapMap.get(rs.month);
    if (!existing || rs.recordedAt >= existing.recordedAt) {
      snapMap.set(rs.month, rs);
    }
  }
  const mergedSnapshots = Array.from(snapMap.values()).sort((a, b) =>
    a.month.localeCompare(b.month),
  );

  const remoteIsNewer = (remote.updatedAt ?? '') >= (l.updatedAt ?? '');
  return {
    assets: mergedAssets,
    targetAllocation: remoteIsNewer ? remote.targetAllocation : l.targetAllocation,
    rebalanceScope: remoteIsNewer ? remote.rebalanceScope : l.rebalanceScope,
    snapshots: mergedSnapshots,
    benchmarks:
      (remote.benchmarks.fetchedAt ?? '') >= (l.benchmarks.fetchedAt ?? '') && remoteIsNewer
        ? remote.benchmarks
        : l.benchmarks,
    updatedAt: remoteIsNewer ? remote.updatedAt : l.updatedAt,
  };
}

export function mergeHomePlanStates(
  local: HomePlanState | undefined,
  remote: HomePlanState | undefined,
  maxAgeDays = 90,
): HomePlanState {
  const l = local ?? DEFAULT_HOME_PLAN_STATE;
  if (!remote) return l;

  const map = new Map<string, HomeScenario>();
  const getTs = (s: HomeScenario) => s.updatedAt ?? s.createdAt ?? '';
  for (const s of l.scenarios) map.set(s.id, s);
  for (const rs of remote.scenarios) {
    const existing = map.get(rs.id);
    if (!existing || getTs(rs) >= getTs(existing)) {
      map.set(rs.id, rs);
    }
  }

  const cutoffMs = Date.now() - maxAgeDays * 86_400_000;
  const scenarios = Array.from(map.values())
    .filter((s) => {
      if (!s.deletedAt) return true;
      const ms = Date.parse(s.deletedAt);
      return Number.isNaN(ms) || ms >= cutoffMs;
    })
    .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));

  const remoteIsNewer = (remote.updatedAt ?? '') >= (l.updatedAt ?? '');
  const activeCandidate = remoteIsNewer ? remote.activeScenarioId : l.activeScenarioId;
  const activeExists = activeCandidate
    ? scenarios.some((s) => s.id === activeCandidate && !s.deletedAt)
    : false;
  const firstActive = scenarios.find((s) => !s.deletedAt)?.id ?? null;

  return {
    scenarios,
    activeScenarioId: activeExists ? activeCandidate : firstActive,
    updatedAt: remoteIsNewer ? remote.updatedAt : l.updatedAt,
  };
}

export interface IncrementalSyncResult {
  files: CachedParsedFile[];
  errors: Array<{ fileName: string; message: string }>;
  downloadedCount: number;
  reusedCount: number;
  removedCount: number;
  syncFolderId: string;
  syncFileId: string | null;
  remoteState: SyncStateFile | null;
  remoteIsNewer: boolean;
  syncedAt: string;
}

export async function syncDriveIncremental(
  accessToken: string,
  settings: UserSettings,
  existingFiles: CachedParsedFile[],
  localSyncUpdatedAt: string | null,
  forceReprocess: boolean,
  onProgress?: (progress: SyncProgress) => void,
): Promise<IncrementalSyncResult> {
  const errors: Array<{ fileName: string; message: string }> = [];

  onProgress?.({
    phase: 'backup',
    message: 'Verificando pasta de backup e preferências...',
    current: 0,
    total: 1,
  });

  const syncFolderId = await findOrCreateSyncFolder(accessToken, settings.syncFolderName);
  let syncFileId: string | null = null;
  let remoteState: SyncStateFile | null = null;
  let remoteIsNewer = false;

  try {
    const remote = await readSyncStateFile(accessToken, syncFolderId);
    if (remote) {
      syncFileId = remote.fileId;
      remoteState = remote.state;
      remoteIsNewer = !localSyncUpdatedAt || remote.state.updatedAt >= localSyncUpdatedAt;
    }
  } catch {
    // Continua sincronizando os PDFs mesmo se o JSON de backup ainda não estiver legível
  }

  onProgress?.({
    phase: 'listing',
    message: 'Listando extratos nas pastas das suas contas do Google Drive...',
    current: 0,
    total: 1,
  });

  const activeAccounts = ensureAccountsFromSettings(settings).filter(
    (acc) => !acc.archived && acc.driveFolderId && acc.driveFolderId.trim().length > 0,
  );

  // Deduplica por driveFolderId para que múltiplos cartões na mesma pasta baixem cada PDF uma única vez
  const folderGroupsMap = new Map<
    string,
    {
      folderId: string;
      primaryAccount: FinancialAccount;
      includeOfxCsv: boolean;
    }
  >();

  for (const acc of activeAccounts) {
    const folderId = acc.driveFolderId!.trim();
    const existingGroup = folderGroupsMap.get(folderId);
    const wantsOfxCsv = acc.parser === 'ofx_csv_generic';
    if (!existingGroup) {
      folderGroupsMap.set(folderId, {
        folderId,
        primaryAccount: acc,
        includeOfxCsv: wantsOfxCsv,
      });
    } else if (wantsOfxCsv) {
      existingGroup.includeOfxCsv = true;
    }
  }

  const folderGroups = Array.from(folderGroupsMap.values());
  const existingById = new Map<string, CachedParsedFile>(
    existingFiles.map((file) => [file.fileId, file]),
  );
  const discovered: Array<{
    account: FinancialAccount;
    source: TransactionSource;
    folderId: string;
    fileId: string;
    fileName: string;
    mimeType: string;
    modifiedTime: string;
    sizeBytes?: number;
  }> = [];

  for (let i = 0; i < folderGroups.length; i += 1) {
    const group = folderGroups[i];
    try {
      const files = await listStatementFilesInFolder(
        accessToken,
        group.folderId,
        group.includeOfxCsv,
      );
      for (const f of files) {
        discovered.push({
          account: group.primaryAccount,
          source: defaultSourceForAccount(group.primaryAccount),
          folderId: group.folderId,
          fileId: f.id,
          fileName: f.name,
          mimeType: f.mimeType,
          modifiedTime: f.modifiedTime,
          sizeBytes: f.size ? Number(f.size) : undefined,
        });
      }
    } catch (err) {
      errors.push({
        fileName: group.primaryAccount.name,
        message: err instanceof Error ? err.message : 'Erro ao listar pasta do Drive.',
      });
    }
    onProgress?.({
      phase: 'listing',
      message: `Listando pastas do Google Drive (${i + 1}/${folderGroups.length})...`,
      current: i + 1,
      total: Math.max(folderGroups.length, 1),
    });
  }

  const existingStatementFiles = existingFiles.filter((f) => f.origin !== 'legacy_sheet');
  const seenIds = new Set(discovered.map((d) => d.fileId));
  const removedCount = existingStatementFiles.filter((f) => !seenIds.has(f.fileId)).length;

  const updatedFiles: CachedParsedFile[] = [];
  let downloadedCount = 0;
  let reusedCount = 0;

  for (let i = 0; i < discovered.length; i += 1) {
    const item = discovered[i];
    const cached = existingById.get(item.fileId);

    if (
      !forceReprocess &&
      cached &&
      cached.modifiedTime === item.modifiedTime &&
      cached.source === item.source &&
      cached.parserVersion === CURRENT_PARSER_VERSION
    ) {
      updatedFiles.push({
        ...cached,
        accountId: cached.accountId ?? item.account.id,
        origin: cached.origin ?? 'pdf',
      });
      reusedCount += 1;
      continue;
    }

    onProgress?.({
      phase: 'parsing',
      message: `Lendo ${item.fileName} (${i + 1}/${discovered.length})...`,
      current: i + 1,
      total: discovered.length,
    });

    try {
      const buffer = await downloadFileArrayBuffer(accessToken, item.fileId);
      const fileType = detectStatementFileType(item.fileName, item.mimeType);
      let result: ParsedPdfResult;
      let origin: DataOrigin = 'pdf';

      if (fileType === 'ofx') {
        const text = new TextDecoder('utf-8').decode(buffer);
        result = parseOfxText(text, item.account);
        origin = 'ofx';
      } else if (fileType === 'csv') {
        const text = new TextDecoder('utf-8').decode(buffer);
        result = parseCsvText(text, item.account);
        origin = 'csv';
      } else {
        const pdfOut = await parsePdfBuffer(buffer, item.source);
        result = pdfOut.result;
        origin = 'pdf';
      }

      updatedFiles.push(
        buildCachedFileRecord(
          {
            fileId: item.fileId,
            fileName: item.fileName,
            folderId: item.folderId,
            source: result.source,
            accountId: item.account.id,
            origin,
            modifiedTime: item.modifiedTime,
            sizeBytes: item.sizeBytes,
          },
          result,
        ),
      );
      downloadedCount += 1;
    } catch (err) {
      errors.push({
        fileName: item.fileName,
        message: err instanceof Error ? err.message : 'Erro ao processar arquivo.',
      });
      if (cached) updatedFiles.push(cached);
    }
  }

  // Sincronização incremental da planilha de histórico legado (2019–2025)
  const existingLegacyFiles = existingFiles.filter((f) => f.origin === 'legacy_sheet');
  if (settings.legacySheetName?.trim()) {
    onProgress?.({
      phase: 'parsing',
      message: `Verificando planilha de histórico (${settings.legacySheetName})...`,
      current: discovered.length,
      total: Math.max(discovered.length, 1),
    });

    try {
      const legacyMeta = await findLegacySheetInFolder(
        accessToken,
        syncFolderId,
        settings.legacySheetName,
      );
      if (legacyMeta) {
        const upToDate =
          !forceReprocess &&
          existingLegacyFiles.length > 0 &&
          existingLegacyFiles.every((f) => f.modifiedTime === legacyMeta.modifiedTime);

        if (upToDate) {
          updatedFiles.push(...existingLegacyFiles);
          reusedCount += existingLegacyFiles.length;
        } else {
          const xlsxBuffer = await exportSheetAsXlsx(accessToken, legacyMeta.id);
          const parsedLegacy = parseLegacyXlsx(xlsxBuffer, {
            fileId: legacyMeta.id,
            fileName: legacyMeta.name,
            folderId: syncFolderId,
            modifiedTime: legacyMeta.modifiedTime,
            fiscalStartDay: settings.fiscalStartDay,
          });
          updatedFiles.push(...parsedLegacy);
          downloadedCount += parsedLegacy.length;
        }
      }
    } catch (err) {
      errors.push({
        fileName: settings.legacySheetName,
        message:
          err instanceof Error ? err.message : 'Erro ao ler planilha de histórico.',
      });
      if (existingLegacyFiles.length > 0) {
        updatedFiles.push(...existingLegacyFiles);
      }
    }
  }

  const syncedAt = new Date().toISOString();
  onProgress?.({
    phase: 'done',
    message: `Sincronizado (${downloadedCount} novos/atualizados, ${reusedCount} em cache).`,
    current: discovered.length,
    total: discovered.length,
  });

  return {
    files: updatedFiles,
    errors,
    downloadedCount,
    reusedCount,
    removedCount,
    syncFolderId,
    syncFileId,
    remoteState,
    remoteIsNewer,
    syncedAt,
  };
}

export function buildCachedFileRecord(
  meta: {
    fileId: string;
    fileName: string;
    folderId: string;
    source: TransactionSource;
    accountId?: string;
    origin?: DataOrigin;
    modifiedTime: string;
    sizeBytes?: number;
  },
  parsed: ParsedPdfResult,
): CachedParsedFile {
  const origin: DataOrigin = meta.origin ?? 'pdf';
  return {
    fileId: meta.fileId,
    fileName: meta.fileName,
    folderId: meta.folderId,
    source: parsed.source,
    accountId: meta.accountId,
    origin,
    modifiedTime: meta.modifiedTime,
    sizeBytes: meta.sizeBytes,
    referenceYear: parsed.referenceYear,
    referenceMonth: parsed.referenceMonth,
    billingMonth: parsed.billingMonth,
    openingBalance: parsed.openingBalance,
    closingBalance: parsed.closingBalance,
    checksum: parsed.checksum,
    transactions: parsed.transactions.map((tx) => ({
      ...tx,
      accountId: tx.accountId ?? meta.accountId,
      origin: tx.origin ?? origin,
      sourceFileId: meta.fileId,
      sourceFileName: meta.fileName,
    })),
    parserVersion: origin === 'legacy_sheet' ? undefined : CURRENT_PARSER_VERSION,
    parsedAt: new Date().toISOString(),
  };
}

export async function uploadAndStorePdf(
  accessToken: string,
  settings: UserSettings,
  fileName: string,
  fileBlob: Blob,
  parsed: ParsedPdfResult,
): Promise<CachedParsedFile> {
  const folderId = getFolderIdForSource(settings, parsed.source);
  const uploaded = await uploadPdfToFolder(accessToken, folderId, fileName, fileBlob);
  return buildCachedFileRecord(
    {
      fileId: uploaded.id,
      fileName: uploaded.name,
      folderId,
      source: parsed.source,
      accountId: parsed.source,
      origin: 'pdf',
      modifiedTime: uploaded.modifiedTime,
      sizeBytes: uploaded.size ? Number(uploaded.size) : fileBlob.size,
    },
    parsed,
  );
}

export async function uploadAndStoreStatement(
  accessToken: string,
  settings: UserSettings,
  account: FinancialAccount,
  fileName: string,
  fileBlob: Blob,
  parsed: ParsedPdfResult,
  origin: DataOrigin,
  mimeType: string,
): Promise<CachedParsedFile> {
  const folderId = getFolderIdForAccount(settings, account);
  if (!folderId) {
    throw new Error(`A conta "${account.name}" ainda não possui pasta configurada no Google Drive.`);
  }
  const uploaded = await uploadFileToFolder(accessToken, folderId, fileName, fileBlob, mimeType);
  return buildCachedFileRecord(
    {
      fileId: uploaded.id,
      fileName: uploaded.name,
      folderId,
      source: parsed.source,
      accountId: account.id,
      origin,
      modifiedTime: uploaded.modifiedTime,
      sizeBytes: uploaded.size ? Number(uploaded.size) : fileBlob.size,
    },
    parsed,
  );
}

export async function pushSyncStateToDrive(
  accessToken: string,
  settings: UserSettings,
  categoryRules: CategoryRule[],
  manualOverrides: Record<string, ManualTransactionOverride>,
  syncFolderId: string | null,
  syncFileId: string | null,
  goals: FinancialGoal[] = [],
  portfolio?: PortfolioState,
  homePlan?: HomePlanState,
): Promise<{ syncFolderId: string; syncFileId: string; updatedAt: string }> {
  const folderId =
    syncFolderId ?? (await findOrCreateSyncFolder(accessToken, settings.syncFolderName));
  const updatedAt = new Date().toISOString();
  const payload: SyncStateFile = {
    schemaVersion: '1.0.0',
    updatedAt,
    settings,
    categoryRules,
    manualOverrides,
    goals: pruneOldGoalTombstones(goals),
    portfolio,
    homePlan,
  };
  const fileId = await writeSyncStateFile(accessToken, folderId, syncFileId, payload);
  return { syncFolderId: folderId, syncFileId: fileId, updatedAt };
}
