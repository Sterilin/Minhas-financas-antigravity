import {
  downloadFileArrayBuffer,
  exportSheetAsXlsx,
  findLegacySheetInFolder,
  findOrCreateSyncFolder,
  listPdfFilesInFolder,
  readSyncStateFile,
  uploadPdfToFolder,
  writeSyncStateFile,
} from '@/services/drive/driveClient';
import { parseLegacyXlsx } from '@/services/legacy/xlsxParser';
import { parsePdfBuffer, type ParsedPdfResult } from '@/services/pdf';
import type {
  CachedParsedFile,
  CategoryRule,
  FinancialGoal,
  ManualTransactionOverride,
  SyncProgress,
  SyncStateFile,
  TransactionSource,
  UserSettings,
} from '@/types/schemas';

export function getFolderIdForSource(
  settings: UserSettings,
  source: TransactionSource,
): string {
  if (source === 'bradesco') return settings.driveFolders.bradesco;
  if (source === 'santander_account') return settings.driveFolders.santanderAccount;
  return settings.driveFolders.santanderCard;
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
    message: 'Listando PDFs nas suas 3 pastas do Google Drive...',
    current: 0,
    total: 3,
  });

  const folderEntries: Array<{ source: TransactionSource; folderId: string }> = [
    { source: 'bradesco', folderId: settings.driveFolders.bradesco },
    { source: 'santander_account', folderId: settings.driveFolders.santanderAccount },
    { source: 'santander_card', folderId: settings.driveFolders.santanderCard },
  ];

  const existingById = new Map<string, CachedParsedFile>(
    existingFiles.map((file) => [file.fileId, file]),
  );
  const discovered: Array<{
    source: TransactionSource;
    folderId: string;
    fileId: string;
    fileName: string;
    modifiedTime: string;
    sizeBytes?: number;
  }> = [];

  for (let i = 0; i < folderEntries.length; i += 1) {
    const entry = folderEntries[i];
    if (!entry.folderId) continue;
    try {
      const files = await listPdfFilesInFolder(accessToken, entry.folderId);
      for (const f of files) {
        discovered.push({
          source: entry.source,
          folderId: entry.folderId,
          fileId: f.id,
          fileName: f.name,
          modifiedTime: f.modifiedTime,
          sizeBytes: f.size ? Number(f.size) : undefined,
        });
      }
    } catch (err) {
      errors.push({
        fileName: entry.source,
        message: err instanceof Error ? err.message : 'Erro ao listar pasta do Drive.',
      });
    }
    onProgress?.({
      phase: 'listing',
      message: 'Listando PDFs nas suas 3 pastas do Google Drive...',
      current: i + 1,
      total: 3,
    });
  }

  const existingPdfFiles = existingFiles.filter((f) => f.origin !== 'legacy_sheet');
  const seenIds = new Set(discovered.map((d) => d.fileId));
  const removedCount = existingPdfFiles.filter((f) => !seenIds.has(f.fileId)).length;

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
      cached.source === item.source
    ) {
      updatedFiles.push({ ...cached, origin: 'pdf' });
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
      const { result } = await parsePdfBuffer(buffer, item.source);
      updatedFiles.push(buildCachedFileRecord(item, result));
      downloadedCount += 1;
    } catch (err) {
      errors.push({
        fileName: item.fileName,
        message: err instanceof Error ? err.message : 'Erro ao processar PDF.',
      });
      if (cached) updatedFiles.push(cached);
    }
  }

  // Sincronização incremental da planilha de histórico legado (2019–2025)
  const existingLegacyFiles = existingFiles.filter((f) => f.origin === 'legacy_sheet');
  if (settings.legacySheetName?.trim()) {
    onProgress?.({
      phase: 'parsing',
      message: `Verificando histórico legado (${settings.legacySheetName})...`,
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
          err instanceof Error ? err.message : 'Erro ao ler planilha de histórico legado.',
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
    modifiedTime: string;
    sizeBytes?: number;
  },
  parsed: ParsedPdfResult,
): CachedParsedFile {
  return {
    fileId: meta.fileId,
    fileName: meta.fileName,
    folderId: meta.folderId,
    source: parsed.source,
    origin: 'pdf',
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
      sourceFileId: meta.fileId,
      sourceFileName: meta.fileName,
    })),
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
  };
  const fileId = await writeSyncStateFile(accessToken, folderId, syncFileId, payload);
  return { syncFolderId: folderId, syncFileId: fileId, updatedAt };
}
