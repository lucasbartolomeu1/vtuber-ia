import {
  DEFAULT_SAFETY_SETTINGS,
  type SafetySettings,
} from './safety';
import {
  MAX_MEMORY_STORED_CHARS,
  normalizeViewerLogin,
  validateMemoryContent,
  type MemoryItem,
  type MemorySource,
  type MemoryType,
} from './memorySafety';

const MEMORY_DB_NAME = 'vtuber-ia-memories';
const MEMORY_DB_VERSION = 1;
const MEMORIES_STORE = 'memories';
const PENDING_SUMMARIES_STORE = 'pending_summaries';

export const PENDING_UNLOAD_STAGING_KEY = 'vtuber-ia-pending-session-unload-v1';

export interface SessionTranscriptTurn {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  source?: string;
  authorName?: string;
  authorLogin?: string;
}

export interface PendingSessionSummary {
  id: string;
  personalityId: string;
  personalityName: string;
  createdAt: number;
  lastAttemptAt?: number;
  lastError?: string;
  turns: SessionTranscriptTurn[];
}

export interface MemoryExportPayload {
  version: 1;
  exportedAt: string;
  personalityId: string;
  personalityName?: string;
  memories: MemoryItem[];
}

export interface MemoryImportResult {
  importedCount: number;
  skippedDuplicateCount: number;
  rejectedCount: number;
  rejectedReasons: string[];
  items: MemoryItem[];
}

export interface MemoryStoreBackend {
  listMemories(personalityId: string): Promise<MemoryItem[]>;
  listAllMemories(): Promise<MemoryItem[]>;
  putMemory(item: MemoryItem): Promise<void>;
  deleteMemory(id: string): Promise<void>;
  deleteViewerMemories(
    viewerLogin: string,
    personalityId?: string,
  ): Promise<number>;
  clearPersonalityMemories(personalityId: string): Promise<number>;
  listPendingSummaries(personalityId?: string): Promise<PendingSessionSummary[]>;
  putPendingSummary(pending: PendingSessionSummary): Promise<void>;
  deletePendingSummary(id: string): Promise<void>;
}

export function createMemoryId(prefix = 'mem'): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${randomPart}`;
}

function normalizeForDedupe(item: {
  personalityId: string;
  type: MemoryType;
  viewerLogin?: string;
  text: string;
}): string {
  const normalizedText = item.text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  const viewer = item.type === 'viewer' ? normalizeViewerLogin(item.viewerLogin) : '';
  return `${item.personalityId}|${item.type}|${viewer}|${normalizedText}`;
}

const cachedDatabases = new Map<string, Promise<IDBDatabase>>();

export function resetMemoryDatabaseCacheForTests(): void {
  for (const promise of cachedDatabases.values()) {
    void promise
      .then((db) => {
        try {
          db.close();
        } catch {
          // Ignore close errors in tests
        }
      })
      .catch(() => {
        // Ignore rejected open promises
      });
  }
  cachedDatabases.clear();
}

function openMemoryDatabase(dbName = MEMORY_DB_NAME): Promise<IDBDatabase> {
  const existing = cachedDatabases.get(dbName);
  if (existing) {
    return existing;
  }

  const openPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador.'));
      return;
    }

    const request = indexedDB.open(dbName, MEMORY_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MEMORIES_STORE)) {
        const store = db.createObjectStore(MEMORIES_STORE, { keyPath: 'id' });
        store.createIndex('by_personality', 'personalityId', { unique: false });
      }
      if (!db.objectStoreNames.contains(PENDING_SUMMARIES_STORE)) {
        const store = db.createObjectStore(PENDING_SUMMARIES_STORE, {
          keyPath: 'id',
        });
        store.createIndex('by_personality', 'personalityId', { unique: false });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        cachedDatabases.delete(dbName);
      };
      db.onversionchange = () => {
        cachedDatabases.delete(dbName);
        db.close();
      };
      resolve(db);
    };
    request.onerror = () => {
      cachedDatabases.delete(dbName);
      reject(
        request.error ?? new Error('Falha ao abrir o banco local de memórias.'),
      );
    };
  });

  cachedDatabases.set(dbName, openPromise);
  return openPromise;
}

export function createIndexedDbMemoryBackend(): MemoryStoreBackend {
  return {
    async listMemories(personalityId: string): Promise<MemoryItem[]> {
      const db = await openMemoryDatabase();
      return new Promise<MemoryItem[]>((resolve, reject) => {
        const tx = db.transaction(MEMORIES_STORE, 'readonly');
        const store = tx.objectStore(MEMORIES_STORE);
        const index = store.index('by_personality');
        const request = index.getAll(personalityId);
        request.onsuccess = () => {
          const items = ((request.result as MemoryItem[]) ?? []).sort(
            (a, b) => b.updatedAt - a.updatedAt,
          );
          resolve(items);
        };
        request.onerror = () =>
          reject(request.error ?? new Error('Erro ao listar memórias.'));
      });
    },

    async listAllMemories(): Promise<MemoryItem[]> {
      const db = await openMemoryDatabase();
      return new Promise<MemoryItem[]>((resolve, reject) => {
        const tx = db.transaction(MEMORIES_STORE, 'readonly');
        const store = tx.objectStore(MEMORIES_STORE);
        const request = store.getAll();
        request.onsuccess = () => {
          const items = ((request.result as MemoryItem[]) ?? []).sort(
            (a, b) => b.updatedAt - a.updatedAt,
          );
          resolve(items);
        };
        request.onerror = () =>
          reject(request.error ?? new Error('Erro ao listar memórias.'));
      });
    },

    async putMemory(item: MemoryItem): Promise<void> {
      const db = await openMemoryDatabase();
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction(MEMORIES_STORE, 'readwrite');
        const store = tx.objectStore(MEMORIES_STORE);
        const request = store.put(item);
        request.onsuccess = () => resolve();
        request.onerror = () =>
          reject(request.error ?? new Error('Erro ao salvar memória.'));
      });
    },

    async deleteMemory(id: string): Promise<void> {
      const db = await openMemoryDatabase();
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction(MEMORIES_STORE, 'readwrite');
        const store = tx.objectStore(MEMORIES_STORE);
        const request = store.delete(id);
        request.onsuccess = () => resolve();
        request.onerror = () =>
          reject(request.error ?? new Error('Erro ao apagar memória.'));
      });
    },

    async deleteViewerMemories(
      viewerLogin: string,
      personalityId?: string,
    ): Promise<number> {
      const normalized = normalizeViewerLogin(viewerLogin);
      if (!normalized) return 0;
      const items = personalityId
        ? await this.listMemories(personalityId)
        : await this.listAllMemories();
      const matching = items.filter(
        (item) =>
          item.type === 'viewer' &&
          normalizeViewerLogin(item.viewerLogin) === normalized,
      );
      if (matching.length === 0) return 0;

      const db = await openMemoryDatabase();
      return new Promise<number>((resolve, reject) => {
        const tx = db.transaction(MEMORIES_STORE, 'readwrite');
        const store = tx.objectStore(MEMORIES_STORE);
        for (const item of matching) {
          store.delete(item.id);
        }
        tx.oncomplete = () => {
          resolve(matching.length);
        };
        tx.onerror = () => {
          reject(tx.error ?? new Error('Erro ao apagar memórias do viewer.'));
        };
        tx.onabort = () => {
          reject(tx.error ?? new Error('Operação cancelada.'));
        };
      });
    },

    async clearPersonalityMemories(personalityId: string): Promise<number> {
      const items = await this.listMemories(personalityId);
      if (items.length === 0) return 0;

      const db = await openMemoryDatabase();
      return new Promise<number>((resolve, reject) => {
        const tx = db.transaction(MEMORIES_STORE, 'readwrite');
        const store = tx.objectStore(MEMORIES_STORE);
        for (const item of items) {
          store.delete(item.id);
        }
        tx.oncomplete = () => {
          resolve(items.length);
        };
        tx.onerror = () => {
          reject(tx.error ?? new Error('Erro ao limpar memórias.'));
        };
        tx.onabort = () => {
          reject(tx.error ?? new Error('Operação cancelada.'));
        };
      });
    },

    async listPendingSummaries(
      personalityId?: string,
    ): Promise<PendingSessionSummary[]> {
      const db = await openMemoryDatabase();
      return new Promise<PendingSessionSummary[]>((resolve, reject) => {
        const tx = db.transaction(PENDING_SUMMARIES_STORE, 'readonly');
        const store = tx.objectStore(PENDING_SUMMARIES_STORE);
        const request = personalityId
          ? store.index('by_personality').getAll(personalityId)
          : store.getAll();
        request.onsuccess = () => {
          const items = ((request.result as PendingSessionSummary[]) ?? []).sort(
            (a, b) => a.createdAt - b.createdAt,
          );
          resolve(items);
        };
        request.onerror = () =>
          reject(
            request.error ?? new Error('Erro ao listar resumos pendentes.'),
          );
      });
    },

    async putPendingSummary(pending: PendingSessionSummary): Promise<void> {
      const db = await openMemoryDatabase();
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction(PENDING_SUMMARIES_STORE, 'readwrite');
        const store = tx.objectStore(PENDING_SUMMARIES_STORE);
        const request = store.put(pending);
        request.onsuccess = () => resolve();
        request.onerror = () =>
          reject(
            request.error ?? new Error('Erro ao salvar resumo pendente.'),
          );
      });
    },

    async deletePendingSummary(id: string): Promise<void> {
      const db = await openMemoryDatabase();
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction(PENDING_SUMMARIES_STORE, 'readwrite');
        const store = tx.objectStore(PENDING_SUMMARIES_STORE);
        const request = store.delete(id);
        request.onsuccess = () => resolve();
        request.onerror = () =>
          reject(
            request.error ?? new Error('Erro ao remover resumo pendente.'),
          );
      });
    },
  };
}

export interface InMemoryBackendSnapshot {
  memories: MemoryItem[];
  pendingSummaries: PendingSessionSummary[];
}

/**
 * In-memory backend that mirrors the IndexedDB store semantics.
 * Supports snapshotting/restoring to simulate full app restarts in automated tests
 * and serves as a graceful fallback if IndexedDB is unavailable.
 */
export function createInMemoryBackend(
  initial?: InMemoryBackendSnapshot,
): MemoryStoreBackend & { getSnapshot(): InMemoryBackendSnapshot } {
  const memories = new Map<string, MemoryItem>(
    (initial?.memories ?? []).map((item) => [item.id, { ...item }]),
  );
  const pendingSummaries = new Map<string, PendingSessionSummary>(
    (initial?.pendingSummaries ?? []).map((item) => [
      item.id,
      { ...item, turns: [...item.turns] },
    ]),
  );

  return {
    getSnapshot(): InMemoryBackendSnapshot {
      return {
        memories: Array.from(memories.values()).map((item) => ({ ...item })),
        pendingSummaries: Array.from(pendingSummaries.values()).map((item) => ({
          ...item,
          turns: item.turns.map((t) => ({ ...t })),
        })),
      };
    },

    async listMemories(personalityId: string): Promise<MemoryItem[]> {
      return Array.from(memories.values())
        .filter((item) => item.personalityId === personalityId)
        .sort((a, b) => b.updatedAt - a.updatedAt);
    },

    async listAllMemories(): Promise<MemoryItem[]> {
      return Array.from(memories.values()).sort(
        (a, b) => b.updatedAt - a.updatedAt,
      );
    },

    async putMemory(item: MemoryItem): Promise<void> {
      memories.set(item.id, { ...item });
    },

    async deleteMemory(id: string): Promise<void> {
      memories.delete(id);
    },

    async deleteViewerMemories(
      viewerLogin: string,
      personalityId?: string,
    ): Promise<number> {
      const normalized = normalizeViewerLogin(viewerLogin);
      if (!normalized) return 0;
      let removed = 0;
      for (const [id, item] of memories.entries()) {
        if (personalityId && item.personalityId !== personalityId) continue;
        if (
          item.type === 'viewer' &&
          normalizeViewerLogin(item.viewerLogin) === normalized
        ) {
          memories.delete(id);
          removed += 1;
        }
      }
      return removed;
    },

    async clearPersonalityMemories(personalityId: string): Promise<number> {
      let removed = 0;
      for (const [id, item] of memories.entries()) {
        if (item.personalityId === personalityId) {
          memories.delete(id);
          removed += 1;
        }
      }
      return removed;
    },

    async listPendingSummaries(
      personalityId?: string,
    ): Promise<PendingSessionSummary[]> {
      return Array.from(pendingSummaries.values())
        .filter((item) =>
          personalityId ? item.personalityId === personalityId : true,
        )
        .sort((a, b) => a.createdAt - b.createdAt);
    },

    async putPendingSummary(pending: PendingSessionSummary): Promise<void> {
      pendingSummaries.set(pending.id, {
        ...pending,
        turns: pending.turns.map((t) => ({ ...t })),
      });
    },

    async deletePendingSummary(id: string): Promise<void> {
      pendingSummaries.delete(id);
    },
  };
}

let defaultBackend: MemoryStoreBackend | null = null;

export function getDefaultMemoryBackend(): MemoryStoreBackend {
  if (!defaultBackend) {
    defaultBackend =
      typeof indexedDB !== 'undefined'
        ? createIndexedDbMemoryBackend()
        : createInMemoryBackend();
  }
  return defaultBackend;
}

export interface AddMemoryParams {
  personalityId: string;
  type: MemoryType;
  viewerLogin?: string;
  text: string;
  source: MemorySource;
  safetySettings?: SafetySettings;
  knownSecrets?: readonly string[];
  now?: number;
}

export interface AddMemoryOutcome {
  saved: boolean;
  duplicate?: boolean;
  item?: MemoryItem;
  reason?: string;
}

export async function addValidatedMemory(
  backend: MemoryStoreBackend,
  params: AddMemoryParams,
): Promise<AddMemoryOutcome> {
  const validation = validateMemoryContent({
    text: params.text,
    type: params.type,
    viewerLogin: params.viewerLogin,
    safetySettings: params.safetySettings,
    knownSecrets: params.knownSecrets,
  });

  if (!validation.allowed) {
    return {
      saved: false,
      reason: validation.reason ?? 'Memória bloqueada pela validação de segurança.',
    };
  }

  const existing = await backend.listMemories(params.personalityId);
  const candidateKey = normalizeForDedupe({
    personalityId: params.personalityId,
    type: params.type,
    viewerLogin: validation.normalizedViewerLogin,
    text: validation.sanitizedText,
  });

  if (existing.some((item) => normalizeForDedupe(item) === candidateKey)) {
    return {
      saved: false,
      duplicate: true,
      reason: 'Esta memória já existe para esta personalidade.',
    };
  }

  const timestamp = params.now ?? Date.now();
  const item: MemoryItem = {
    id: createMemoryId('mem'),
    personalityId: params.personalityId,
    type: params.type,
    ...(params.type === 'viewer' && {
      viewerLogin: validation.normalizedViewerLogin,
    }),
    text: validation.sanitizedText,
    createdAt: timestamp,
    updatedAt: timestamp,
    source: params.source,
  };

  await backend.putMemory(item);
  return { saved: true, item };
}

export async function updateValidatedMemory(
  backend: MemoryStoreBackend,
  existingItem: MemoryItem,
  updates: {
    text: string;
    type?: MemoryType;
    viewerLogin?: string;
  },
  safetySettings?: SafetySettings,
  knownSecrets?: readonly string[],
  now = Date.now(),
): Promise<AddMemoryOutcome> {
  const nextType = updates.type ?? existingItem.type;
  const nextViewer =
    nextType === 'viewer'
      ? updates.viewerLogin ?? existingItem.viewerLogin
      : undefined;

  const validation = validateMemoryContent({
    text: updates.text,
    type: nextType,
    viewerLogin: nextViewer,
    safetySettings,
    knownSecrets,
  });

  if (!validation.allowed) {
    return {
      saved: false,
      reason: validation.reason ?? 'Memória bloqueada pela validação de segurança.',
    };
  }

  const updated: MemoryItem = {
    ...existingItem,
    type: nextType,
    viewerLogin:
      nextType === 'viewer' ? validation.normalizedViewerLogin : undefined,
    text: validation.sanitizedText,
    updatedAt: now,
  };

  await backend.putMemory(updated);
  return { saved: true, item: updated };
}

export function exportMemoriesToJson(
  personalityId: string,
  memories: readonly MemoryItem[],
  personalityName?: string,
): string {
  const payload: MemoryExportPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    personalityId,
    ...(personalityName ? { personalityName } : {}),
    memories: memories.map((item) => ({ ...item })),
  };
  return JSON.stringify(payload, null, 2);
}

export async function importMemoriesFromJson(
  backend: MemoryStoreBackend,
  rawJson: string,
  targetPersonalityId: string,
  safetySettings: SafetySettings = DEFAULT_SAFETY_SETTINGS,
  knownSecrets: readonly string[] = [],
  now = Date.now(),
): Promise<MemoryImportResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Arquivo JSON inválido. Verifique o formato e tente novamente.');
  }

  const rawList = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { memories?: unknown }).memories)
      ? (parsed as { memories: unknown[] }).memories
      : null;

  if (!rawList) {
    throw new Error(
      'Formato não reconhecido. O JSON deve conter uma lista "memories" válida.',
    );
  }

  const existingItems = await backend.listMemories(targetPersonalityId);
  const existingKeys = new Set<string>(
    existingItems.map((item) => normalizeForDedupe(item)),
  );

  let importedCount = 0;
  let skippedDuplicateCount = 0;
  let rejectedCount = 0;
  const rejectedReasons: string[] = [];
  const savedItems: MemoryItem[] = [];

  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      rejectedCount += 1;
      continue;
    }
    const candidate = entry as Partial<MemoryItem>;
    const type: MemoryType =
      candidate.type === 'streamer' ||
      candidate.type === 'viewer' ||
      candidate.type === 'moment'
        ? candidate.type
        : 'moment';
    const rawText =
      typeof candidate.text === 'string'
        ? candidate.text.trim().slice(0, MAX_MEMORY_STORED_CHARS + 50)
        : '';

    const validation = validateMemoryContent({
      text: rawText,
      type,
      viewerLogin:
        typeof candidate.viewerLogin === 'string'
          ? candidate.viewerLogin
          : undefined,
      safetySettings,
      knownSecrets,
    });

    if (!validation.allowed) {
      rejectedCount += 1;
      if (validation.reason && rejectedReasons.length < 5) {
        rejectedReasons.push(validation.reason);
      }
      continue;
    }

    const dedupeKey = normalizeForDedupe({
      personalityId: targetPersonalityId,
      type,
      viewerLogin: validation.normalizedViewerLogin,
      text: validation.sanitizedText,
    });

    if (existingKeys.has(dedupeKey)) {
      skippedDuplicateCount += 1;
      continue;
    }

    const timestamp =
      typeof candidate.createdAt === 'number' &&
      Number.isFinite(candidate.createdAt)
        ? candidate.createdAt
        : now;

    const item: MemoryItem = {
      id: createMemoryId('mem'),
      personalityId: targetPersonalityId,
      type,
      ...(type === 'viewer' && {
        viewerLogin: validation.normalizedViewerLogin,
      }),
      text: validation.sanitizedText,
      createdAt: timestamp,
      updatedAt: timestamp,
      source: 'import',
    };

    await backend.putMemory(item);
    existingKeys.add(dedupeKey);
    importedCount += 1;
    savedItems.push(item);
  }

  return {
    importedCount,
    skippedDuplicateCount,
    rejectedCount,
    rejectedReasons,
    items: savedItems,
  };
}

/**
 * Synchronously stages an unsummarized session transcript to localStorage during
 * `beforeunload` / `pagehide` so it is never lost when the user closes the tab/app.
 */
export function stagePendingSessionOnUnload(
  pending: PendingSessionSummary,
): void {
  if (pending.turns.length === 0) return;
  try {
    const raw = localStorage.getItem(PENDING_UNLOAD_STAGING_KEY);
    const existing: PendingSessionSummary[] = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(existing) ? existing : [];
    list.push(pending);
    localStorage.setItem(
      PENDING_UNLOAD_STAGING_KEY,
      JSON.stringify(list.slice(-10)),
    );
  } catch {
    // Ignore storage errors during unload
  }
}

/**
 * Reads and clears any pending sessions staged during a previous tab/app close.
 */
export function consumeStagedSessionsFromStorage(): PendingSessionSummary[] {
  try {
    const raw = localStorage.getItem(PENDING_UNLOAD_STAGING_KEY);
    if (!raw) return [];
    localStorage.removeItem(PENDING_UNLOAD_STAGING_KEY);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingSessionSummary =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.personalityId === 'string' &&
        Array.isArray(item.turns) &&
        item.turns.length > 0,
    );
  } catch {
    return [];
  }
}

export interface PurgePendingSummariesResult {
  updatedCount: number;
  deletedCount: number;
  removedTurnsCount: number;
}

/**
 * Removes all turns belonging to `viewerLogin` from persisted pending summaries.
 * Any pending summary left with zero turns is deleted entirely.
 */
export async function purgeViewerFromPendingSummaries(
  backend: MemoryStoreBackend,
  viewerLogin: string,
): Promise<PurgePendingSummariesResult> {
  const normalized = normalizeViewerLogin(viewerLogin);
  if (!normalized) {
    return { updatedCount: 0, deletedCount: 0, removedTurnsCount: 0 };
  }

  const pendingList = await backend.listPendingSummaries();
  let updatedCount = 0;
  let deletedCount = 0;
  let removedTurnsCount = 0;

  for (const pending of pendingList) {
    const filteredTurns = pending.turns.filter((turn) => {
      const turnLogin = normalizeViewerLogin(
        turn.authorLogin || turn.authorName,
      );
      return turnLogin !== normalized;
    });

    if (filteredTurns.length === pending.turns.length) {
      continue;
    }

    removedTurnsCount += pending.turns.length - filteredTurns.length;
    if (filteredTurns.length === 0) {
      await backend.deletePendingSummary(pending.id);
      deletedCount += 1;
    } else {
      await backend.putPendingSummary({
        ...pending,
        turns: filteredTurns,
      });
      updatedCount += 1;
    }
  }

  return { updatedCount, deletedCount, removedTurnsCount };
}

/**
 * Removes all turns belonging to `viewerLogin` from any staged unload sessions
 * in localStorage (`PENDING_UNLOAD_STAGING_KEY`).
 */
export function purgeViewerFromStagedSessions(viewerLogin: string): number {
  const normalized = normalizeViewerLogin(viewerLogin);
  if (!normalized) return 0;

  try {
    const raw = localStorage.getItem(PENDING_UNLOAD_STAGING_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return 0;

    let removedTurnsCount = 0;
    const nextList: PendingSessionSummary[] = [];

    for (const item of parsed) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof (item as PendingSessionSummary).id !== 'string' ||
        typeof (item as PendingSessionSummary).personalityId !== 'string' ||
        !Array.isArray((item as PendingSessionSummary).turns)
      ) {
        continue;
      }

      const pending = item as PendingSessionSummary;
      const filteredTurns = pending.turns.filter((turn) => {
        const turnLogin = normalizeViewerLogin(
          turn.authorLogin || turn.authorName,
        );
        return turnLogin !== normalized;
      });
      removedTurnsCount += pending.turns.length - filteredTurns.length;

      if (filteredTurns.length > 0) {
        nextList.push({
          ...pending,
          turns: filteredTurns,
        });
      }
    }

    if (nextList.length === 0) {
      localStorage.removeItem(PENDING_UNLOAD_STAGING_KEY);
    } else {
      localStorage.setItem(
        PENDING_UNLOAD_STAGING_KEY,
        JSON.stringify(nextList),
      );
    }

    return removedTurnsCount;
  } catch {
    return 0;
  }
}
