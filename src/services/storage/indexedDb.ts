import { DEFAULT_HOME_PLAN_STATE, DEFAULT_PORTFOLIO_STATE } from '@/config/appConfig';
import { DEFAULT_CATEGORY_RULES } from '@/services/categorizer/defaultRules';
import type {
  CachedParsedFile,
  CategoryRule,
  FinancialGoal,
  HomePlanState,
  ManualTransactionOverride,
  PortfolioState,
} from '@/types/schemas';

const DB_NAME = 'mf_pro_cache_v1';
const DB_VERSION = 2;
const STORE_FILES = 'parsedFiles';
const STORE_META = 'meta';
const STORE_GOAL_IMAGES = 'goalImages';

export interface LocalFinanceMeta {
  categoryRules: CategoryRule[];
  manualOverrides: Record<string, ManualTransactionOverride>;
  goals: FinancialGoal[];
  portfolio: PortfolioState;
  homePlan: HomePlanState;
  goalImagesFolderId: string | null;
  lastSyncedAt: string | null;
  syncFolderId: string | null;
  syncFileId: string | null;
  syncUpdatedAt: string | null;
}

export const DEFAULT_LOCAL_META: LocalFinanceMeta = {
  categoryRules: DEFAULT_CATEGORY_RULES,
  manualOverrides: {},
  goals: [],
  portfolio: DEFAULT_PORTFOLIO_STATE,
  homePlan: DEFAULT_HOME_PLAN_STATE,
  goalImagesFolderId: null,
  lastSyncedAt: null,
  syncFolderId: null,
  syncFileId: null,
  syncUpdatedAt: null,
};

// Fallback em memória caso IndexedDB não esteja disponível (ex.: jsdom ou aba anônima restrita)
const memoryFiles = new Map<string, CachedParsedFile>();
const memoryGoalImages = new Map<string, Blob>();
let memoryMeta: LocalFinanceMeta = { ...DEFAULT_LOCAL_META };

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES, { keyPath: 'fileId' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
      if (!db.objectStoreNames.contains(STORE_GOAL_IMAGES)) {
        db.createObjectStore(STORE_GOAL_IMAGES, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Erro ao abrir cache local IndexedDB.'));
  });
}

export async function loadAllParsedFiles(): Promise<CachedParsedFile[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryFiles.values());
  }
  const db = await openDatabase();
  try {
    return await new Promise<CachedParsedFile[]>((resolve, reject) => {
      const tx = db.transaction(STORE_FILES, 'readonly');
      const store = tx.objectStore(STORE_FILES);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as CachedParsedFile[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function saveParsedFile(file: CachedParsedFile): Promise<void> {
  if (!hasIndexedDb()) {
    memoryFiles.set(file.fileId, file);
    return;
  }
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_FILES, 'readwrite');
      tx.objectStore(STORE_FILES).put(file);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function deleteParsedFile(fileId: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryFiles.delete(fileId);
    return;
  }
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_FILES, 'readwrite');
      tx.objectStore(STORE_FILES).delete(fileId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function replaceAllParsedFiles(files: CachedParsedFile[]): Promise<void> {
  if (!hasIndexedDb()) {
    memoryFiles.clear();
    files.forEach((f) => memoryFiles.set(f.fileId, f));
    return;
  }
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_FILES, 'readwrite');
      const store = tx.objectStore(STORE_FILES);
      store.clear();
      files.forEach((f) => store.put(f));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function loadLocalMeta(): Promise<LocalFinanceMeta> {
  if (!hasIndexedDb()) {
    return {
      ...memoryMeta,
      goals: Array.isArray(memoryMeta.goals) ? memoryMeta.goals : [],
      portfolio: memoryMeta.portfolio ?? DEFAULT_PORTFOLIO_STATE,
      homePlan: memoryMeta.homePlan ?? DEFAULT_HOME_PLAN_STATE,
    };
  }
  const db = await openDatabase();
  try {
    const raw = await new Promise<Partial<LocalFinanceMeta> | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('state');
      req.onsuccess = () => resolve(req.result as Partial<LocalFinanceMeta> | undefined);
      req.onerror = () => reject(req.error);
    });

    if (!raw) return { ...DEFAULT_LOCAL_META };
    return {
      ...DEFAULT_LOCAL_META,
      ...raw,
      categoryRules: Array.isArray(raw.categoryRules) ? raw.categoryRules : DEFAULT_CATEGORY_RULES,
      manualOverrides: raw.manualOverrides ?? {},
      goals: Array.isArray(raw.goals) ? raw.goals : [],
      portfolio: raw.portfolio ?? DEFAULT_PORTFOLIO_STATE,
      homePlan: raw.homePlan ?? DEFAULT_HOME_PLAN_STATE,
      goalImagesFolderId: raw.goalImagesFolderId ?? null,
    };
  } finally {
    db.close();
  }
}

export async function saveLocalMeta(meta: LocalFinanceMeta): Promise<void> {
  if (!hasIndexedDb()) {
    memoryMeta = { ...meta };
    return;
  }
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put(meta, 'state');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveGoalImageBlob(key: string, blob: Blob): Promise<void> {
  if (!hasIndexedDb()) {
    memoryGoalImages.set(key, blob);
    return;
  }
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_GOAL_IMAGES, 'readwrite');
      tx.objectStore(STORE_GOAL_IMAGES).put({ key, blob });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function loadGoalImageBlob(key: string): Promise<Blob | null> {
  if (!hasIndexedDb()) {
    return memoryGoalImages.get(key) ?? null;
  }
  const db = await openDatabase();
  try {
    const entry = await new Promise<{ key: string; blob: Blob } | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_GOAL_IMAGES, 'readonly');
      const req = tx.objectStore(STORE_GOAL_IMAGES).get(key);
      req.onsuccess = () => resolve(req.result as { key: string; blob: Blob } | undefined);
      req.onerror = () => reject(req.error);
    });
    return entry?.blob ?? null;
  } finally {
    db.close();
  }
}

export async function deleteGoalImageBlob(key: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryGoalImages.delete(key);
    return;
  }
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_GOAL_IMAGES, 'readwrite');
      tx.objectStore(STORE_GOAL_IMAGES).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
