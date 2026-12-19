import {
  DEFAULT_AVATAR_ID,
  DEFAULT_BUILT_IN_AVATAR,
  getBuiltInAvatarUrl,
  isBuiltInAvatarId,
} from './defaultAvatars';

export { DEFAULT_AVATAR_ID };
export const DEFAULT_AVATAR_NAME = DEFAULT_BUILT_IN_AVATAR.name;
export const DEFAULT_AVATAR_URL = getBuiltInAvatarUrl(DEFAULT_BUILT_IN_AVATAR);

const AVATAR_DB_NAME = 'vtuber-ia-avatars';
const AVATAR_DB_VERSION = 1;
const AVATAR_STORE_NAME = 'avatars';

export interface StoredAvatarMetadata {
  id: string;
  name: string;
  fileName: string;
  size: number;
  updatedAt: number;
}

interface StoredAvatarRecord extends StoredAvatarMetadata {
  blob: Blob;
}

export function isValidVrmFileName(fileName: string): boolean {
  return /\.vrm$/i.test(fileName.trim());
}

/**
 * Every VRM (0.x and 1.0) file is a binary glTF (GLB) container whose first
 * 4 bytes are ASCII "glTF" (0x67, 0x6c, 0x54, 0x46).
 */
export function hasGlbMagicHeader(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 12) return false;
  const bytes = new Uint8Array(buffer, 0, 4);
  return (
    bytes[0] === 0x67 &&
    bytes[1] === 0x6c &&
    bytes[2] === 0x54 &&
    bytes[3] === 0x46
  );
}

export function deriveAvatarNameFromFileName(fileName: string): string {
  const cleaned = fileName
    .trim()
    .replace(/\.vrm$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return cleaned || 'Avatar importado';
}

export function formatAvatarFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function openAvatarDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador.'));
      return;
    }

    const request = indexedDB.open(AVATAR_DB_NAME, AVATAR_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(AVATAR_STORE_NAME)) {
        db.createObjectStore(AVATAR_STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        request.error ?? new Error('Falha ao abrir o banco local de avatares.'),
      );
  });
}

function createAvatarId(): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `vrm-${Date.now()}-${randomPart}`;
}

export async function listStoredAvatars(): Promise<StoredAvatarMetadata[]> {
  try {
    const db = await openAvatarDatabase();
    return await new Promise<StoredAvatarMetadata[]>((resolve, reject) => {
      const tx = db.transaction(AVATAR_STORE_NAME, 'readonly');
      const store = tx.objectStore(AVATAR_STORE_NAME);
      const request = store.getAll();
      request.onsuccess = () => {
        const records = (request.result as StoredAvatarRecord[]) ?? [];
        const metadata = records
          .map(({ id, name, fileName, size, updatedAt }) => ({
            id,
            name,
            fileName,
            size,
            updatedAt,
          }))
          .sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(metadata);
      };
      request.onerror = () =>
        reject(request.error ?? new Error('Erro ao listar avatares salvos.'));
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    });
  } catch (error) {
    console.warn('Não foi possível listar avatares salvos no IndexedDB:', error);
    return [];
  }
}

export async function saveStoredAvatar(
  file: File,
  customName?: string,
): Promise<StoredAvatarMetadata> {
  if (!isValidVrmFileName(file.name)) {
    throw new Error('Escolha um arquivo com extensão .vrm.');
  }

  const headerSlice = await file.slice(0, 12).arrayBuffer();
  if (!hasGlbMagicHeader(headerSlice)) {
    throw new Error(
      'Este arquivo não parece ser um modelo VRM/GLB válido. Escolha outro arquivo .vrm.',
    );
  }

  const record: StoredAvatarRecord = {
    id: createAvatarId(),
    name: customName?.trim() || deriveAvatarNameFromFileName(file.name),
    fileName: file.name,
    size: file.size,
    updatedAt: Date.now(),
    blob: file,
  };

  const db = await openAvatarDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AVATAR_STORE_NAME, 'readwrite');
    const store = tx.objectStore(AVATAR_STORE_NAME);
    const request = store.put(record);
    request.onsuccess = () => resolve();
    request.onerror = () =>
      reject(request.error ?? new Error('Erro ao salvar o arquivo .vrm.'));
    tx.oncomplete = () => db.close();
    tx.onabort = () => db.close();
  });

  return {
    id: record.id,
    name: record.name,
    fileName: record.fileName,
    size: record.size,
    updatedAt: record.updatedAt,
  };
}

export async function getStoredAvatarRecord(
  id: string,
): Promise<StoredAvatarRecord | null> {
  if (!id || isBuiltInAvatarId(id)) return null;
  try {
    const db = await openAvatarDatabase();
    return await new Promise<StoredAvatarRecord | null>((resolve, reject) => {
      const tx = db.transaction(AVATAR_STORE_NAME, 'readonly');
      const store = tx.objectStore(AVATAR_STORE_NAME);
      const request = store.get(id);
      request.onsuccess = () => {
        const result = request.result as StoredAvatarRecord | undefined;
        resolve(result ?? null);
      };
      request.onerror = () =>
        reject(request.error ?? new Error('Erro ao ler o avatar salvo.'));
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    });
  } catch (error) {
    console.warn('Não foi possível ler o avatar salvo no IndexedDB:', error);
    return null;
  }
}

export async function deleteStoredAvatar(id: string): Promise<void> {
  if (!id || isBuiltInAvatarId(id)) return;
  const db = await openAvatarDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AVATAR_STORE_NAME, 'readwrite');
    const store = tx.objectStore(AVATAR_STORE_NAME);
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () =>
      reject(request.error ?? new Error('Erro ao remover o avatar salvo.'));
    tx.oncomplete = () => db.close();
    tx.onabort = () => db.close();
  });
}
