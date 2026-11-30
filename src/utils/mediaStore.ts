const DB_NAME = 'storebet-media-v1';
const DB_VERSION = 1;
const STORE_NAME = 'assets';

export const ALLOWED_DOCUMENT_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export const MAX_DOCUMENT_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB per embedded image
export const MAX_AVATAR_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB per profile picture
export const PROFILE_AVATAR_ASSET_ID = 'profile-avatar';

interface StoredMediaRecord {
  key: string;
  ownerUid: string;
  assetId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  createdAt: string;
}

const memoryFallbackStore = new Map<string, StoredMediaRecord>();

function makeMediaKey(ownerUid: string, assetId: string): string {
  return `${ownerUid}:${assetId}`;
}

function openMediaDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function validateDocumentImageFile(
  file: File
): { ok: true } | { ok: false; error: string } {
  if (!ALLOWED_DOCUMENT_IMAGE_TYPES.has(file.type)) {
    return {
      ok: false,
      error: 'Unsupported image format. Please choose a PNG, JPG, WebP, or GIF image.',
    };
  }
  if (file.size <= 0) {
    return {
      ok: false,
      error: 'Selected image file is empty.',
    };
  }
  if (file.size > MAX_DOCUMENT_IMAGE_BYTES) {
    return {
      ok: false,
      error: 'Image exceeds the 10 MB per-image limit.',
    };
  }
  return { ok: true };
}

export function validateAvatarImageFile(
  file: File
): { ok: true } | { ok: false; error: string } {
  if (!ALLOWED_DOCUMENT_IMAGE_TYPES.has(file.type)) {
    return {
      ok: false,
      error: 'Unsupported image format. Choose PNG, JPG, WebP, or GIF.',
    };
  }
  if (file.size <= 0) {
    return {
      ok: false,
      error: 'Selected image file is empty.',
    };
  }
  if (file.size > MAX_AVATAR_IMAGE_BYTES) {
    return {
      ok: false,
      error: 'Profile picture exceeds the 5 MB size limit.',
    };
  }
  return { ok: true };
}

export async function saveMediaBlob(
  ownerUid: string,
  assetId: string,
  blob: Blob,
  meta: { name: string; mimeType: string; sizeBytes: number }
): Promise<void> {
  if (!ownerUid || !assetId) {
    throw new Error('Unauthorized media write');
  }

  const record: StoredMediaRecord = {
    key: makeMediaKey(ownerUid, assetId),
    ownerUid,
    assetId,
    name: meta.name,
    mimeType: meta.mimeType,
    sizeBytes: meta.sizeBytes,
    blob,
    createdAt: new Date().toISOString(),
  };

  memoryFallbackStore.set(record.key, record);

  const db = await openMediaDatabase();
  if (!db) return;

  await new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('Failed to store media asset'));
      };
    } catch (err) {
      db.close();
      reject(err);
    }
  });
}

export async function loadMediaBlob(
  ownerUid: string,
  assetId: string
): Promise<Blob | null> {
  if (!ownerUid || !assetId) return null;
  const key = makeMediaKey(ownerUid, assetId);

  const memHit = memoryFallbackStore.get(key);
  if (memHit && memHit.ownerUid === ownerUid) {
    return memHit.blob;
  }

  const db = await openMediaDatabase();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const record = req.result as StoredMediaRecord | undefined;
        db.close();
        if (!record || record.ownerUid !== ownerUid) {
          resolve(null);
          return;
        }
        memoryFallbackStore.set(key, record);
        resolve(record.blob);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteMediaBlob(
  ownerUid: string,
  assetId: string
): Promise<void> {
  if (!ownerUid || !assetId) return;
  const key = makeMediaKey(ownerUid, assetId);
  memoryFallbackStore.delete(key);

  const db = await openMediaDatabase();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(key);
      getReq.onsuccess = () => {
        const record = getReq.result as StoredMediaRecord | undefined;
        if (record && record.ownerUid === ownerUid) {
          store.delete(key);
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
