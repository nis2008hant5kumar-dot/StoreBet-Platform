import type { FileItem } from '../types/storebet';
import { inferCategoryFromMime } from '../utils/formatters';
import { sanitizeWebUrl } from '../utils/sanitize';

export const MAX_CLOUD_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB per-file safety limit

export function sanitizeStorageFileName(rawName: string): string {
  const cleaned = rawName
    .replace(/[\0\r\n]/g, '')
    .replace(/[/\\]+/g, '_')
    .trim();
  if (!cleaned || /^\.+$/.test(cleaned)) {
    return 'file';
  }
  return cleaned;
}

export function buildCloudStoragePath(
  uid: string,
  fileId: string,
  originalFileName: string
): string {
  if (!uid || !uid.trim()) {
    throw new Error('Authenticated user UID is required for Storage paths.');
  }
  if (!fileId || !fileId.trim()) {
    throw new Error('A unique file ID is required.');
  }
  const safeName = sanitizeStorageFileName(originalFileName);
  return `user_uploads/${uid}/${fileId}-${safeName}`;
}

export function isOwnedStoragePath(uid: string, storagePath: string): boolean {
  if (!uid || !storagePath || typeof storagePath !== 'string') return false;
  if (storagePath.includes('..')) return false;
  return (
    storagePath.startsWith(`user_uploads/${uid}/`) &&
    storagePath.length > `user_uploads/${uid}/`.length
  );
}

export function mapFirebaseFileError(
  err: unknown,
  context: 'upload' | 'metadata' | 'download' | 'delete' | 'listen'
): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMessage =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';

  if (code === 'storage/canceled') {
    return 'Upload was canceled before completion.';
  }
  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
    return 'Storage permission denied. Please verify you are signed in and authorized for your user_uploads folder.';
  }
  if (code === 'permission-denied' || code === 'PERMISSION_DENIED') {
    return 'Firestore permission denied. Please check your Firebase security rules and authentication session.';
  }
  if (code === 'unauthenticated' || code === 'UNAUTHENTICATED') {
    return 'Your session expired. Please sign in again to access your private files.';
  }
  if (code === 'storage/object-not-found') {
    return 'The requested file could not be found in Firebase Storage.';
  }
  if (code === 'storage/quota-exceeded') {
    return 'Firebase Storage quota has been exceeded for this project.';
  }
  if (
    code === 'storage/retry-limit-exceeded' ||
    code === 'unavailable' ||
    rawMessage.toLowerCase().includes('network') ||
    rawMessage.toLowerCase().includes('offline')
  ) {
    return 'Network connection interrupted. Please check your internet connection and try again.';
  }

  if (rawMessage && !rawMessage.toLowerCase().includes('firebase:')) {
    return rawMessage;
  }

  switch (context) {
    case 'upload':
      return 'Unable to upload file to Firebase Storage. Please try again.';
    case 'metadata':
      return 'File upload completed, but saving metadata to Cloud Firestore failed.';
    case 'download':
      return 'Unable to download this file right now. Please try again.';
    case 'delete':
      return 'Unable to delete this file. No partial changes were confirmed.';
    case 'listen':
      return 'Unable to synchronize your files from Cloud Firestore.';
  }
}

export function resolveTimestampIso(rawCreatedAt: unknown): string {
  if (
    typeof rawCreatedAt === 'object' &&
    rawCreatedAt !== null &&
    'toDate' in rawCreatedAt &&
    typeof (rawCreatedAt as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      return (rawCreatedAt as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  if (typeof rawCreatedAt === 'string' && !Number.isNaN(Date.parse(rawCreatedAt))) {
    return rawCreatedAt;
  }
  return new Date().toISOString();
}

export function mapFirestoreDocToFileItem(
  docId: string,
  uid: string,
  data: Record<string, unknown>
): FileItem {
  const name =
    typeof data.name === 'string' && data.name.trim() ? data.name : 'Untitled File';
  const mimeType =
    typeof data.type === 'string' && data.type.trim()
      ? data.type
      : 'application/octet-stream';
  const sizeBytes =
    typeof data.size === 'number' && Number.isFinite(data.size) && data.size >= 0
      ? data.size
      : 0;
  const rawStoragePath = typeof data.storagePath === 'string' ? data.storagePath : '';
  const storagePath = isOwnedStoragePath(uid, rawStoragePath) ? rawStoragePath : '';
  const rawDownloadUrl = typeof data.downloadURL === 'string' ? data.downloadURL : '';
  const safeDownloadUrl = sanitizeWebUrl(rawDownloadUrl) ?? undefined;
  const folderId =
    typeof data.folderId === 'string' && data.folderId.trim() ? data.folderId : null;
  const category = inferCategoryFromMime(mimeType, name);
  const ext = name.includes('.') ? name.split('.').pop() || '' : '';
  const createdAt = resolveTimestampIso(data.createdAt);

  return {
    id: docId,
    ownerId: uid,
    folderId,
    name,
    extension: ext,
    mimeType,
    category,
    kind: 'uploaded',
    sizeBytes,
    storagePath,
    downloadURL: safeDownloadUrl,
    thumbnailUrl: category === 'image' ? safeDownloadUrl : undefined,
    album: category === 'image' ? 'Uploads' : undefined,
    isFavorite: Boolean(data.isFavorite),
    isShared: false,
    isTrashed: false,
    trashedAt: null,
    createdAt,
    updatedAt: createdAt,
  };
}
