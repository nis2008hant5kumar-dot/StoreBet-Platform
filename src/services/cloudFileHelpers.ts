import type { DocumentRecord, FileItem } from '../types/storebet';
import { inferCategoryFromMime } from '../utils/formatters';
import { sanitizeWebUrl } from '../utils/sanitize';
import { computeDocumentByteSize } from '../utils/workspaceOperations';

export const MAX_CLOUD_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB per-file safety limit
export const MAX_FIRESTORE_DOC_BYTES = 900 * 1024; // Guard below Firestore's 1 MiB document limit
export const UPLOAD_STALL_TIMEOUT_MS = 25_000;

export function sanitizeStorageFileName(rawName: string): string {
  const cleaned = rawName
    .replace(/[\0\r\n]/g, '')
    .replace(/[/\\]+/g, '_')
    .replace(/\.{2,}/g, '.')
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

export function buildDocumentAssetStoragePath(
  uid: string,
  assetId: string,
  originalFileName: string
): string {
  if (!uid || !uid.trim()) {
    throw new Error('Authenticated user UID is required for Storage paths.');
  }
  if (!assetId || !assetId.trim()) {
    throw new Error('A unique asset ID is required.');
  }
  const safeName = sanitizeStorageFileName(originalFileName);
  return `user_uploads/${uid}/document_assets/${assetId}-${safeName}`;
}

export function buildProfileAvatarStoragePath(
  uid: string,
  originalFileName: string
): string {
  if (!uid || !uid.trim()) {
    throw new Error('Authenticated user UID is required for Storage paths.');
  }
  const safeName = sanitizeStorageFileName(originalFileName);
  return `user_uploads/${uid}/profile/avatar-${safeName}`;
}

export function isOwnedStoragePath(uid: string, storagePath: string): boolean {
  if (!uid || !storagePath || typeof storagePath !== 'string') return false;
  if (storagePath.includes('..')) return false;
  return (
    storagePath.startsWith(`user_uploads/${uid}/`) &&
    storagePath.length > `user_uploads/${uid}/`.length
  );
}

export function extractFirebaseErrorDetails(err: unknown): {
  code: string;
  message: string;
  serverResponse: string;
  httpStatus: number | null;
} {
  if (typeof err !== 'object' || err === null) {
    return {
      code: '',
      message: typeof err === 'string' ? err : '',
      serverResponse: '',
      httpStatus: null,
    };
  }

  const record = err as {
    code?: unknown;
    message?: unknown;
    serverResponse?: unknown;
    status?: unknown;
    customData?: { serverResponse?: unknown };
  };

  const code = typeof record.code === 'string' ? record.code : '';
  const message =
    err instanceof Error
      ? err.message
      : typeof record.message === 'string'
        ? record.message
        : '';
  const serverResponse =
    typeof record.serverResponse === 'string'
      ? record.serverResponse
      : typeof record.customData?.serverResponse === 'string'
        ? record.customData.serverResponse
        : '';
  const httpStatus =
    typeof record.status === 'number' && Number.isFinite(record.status)
      ? record.status
      : null;

  return { code, message, serverResponse, httpStatus };
}

export function mapFirebaseFileError(
  err: unknown,
  context: 'upload' | 'metadata' | 'download' | 'delete' | 'listen' | 'sync'
): string {
  const { code, message: rawMessage, serverResponse, httpStatus } =
    extractFirebaseErrorDetails(err);
  const combinedLower = `${rawMessage} ${serverResponse}`.toLowerCase();

  if (code === 'storage/canceled') {
    return 'Upload was canceled before completion.';
  }
  if (code === 'storage/stall-timeout') {
    return 'Upload stalled without progress for 25 seconds. Please verify your internet connection and that Firebase Storage is enabled for this project.';
  }
  if (code === 'storage/app-check-token-is-invalid') {
    return 'Firebase App Check rejected the Storage request. Check your App Check configuration in Firebase Console.';
  }
  if (
    code === 'storage/unauthorized' ||
    code === 'storage/unauthenticated' ||
    httpStatus === 401 ||
    httpStatus === 403
  ) {
    return 'Storage permission denied. Please verify you are signed in and Firebase Storage rules allow writes to your user_uploads folder.';
  }
  if (code === 'storage/bucket-not-found' && rawMessage) {
    return rawMessage;
  }
  if (
    code === 'storage/bucket-not-found' ||
    (code === 'storage/unknown' &&
      (combinedLower.includes('404') || combinedLower.includes('not found'))) ||
    httpStatus === 404
  ) {
    return 'Firebase Storage bucket returned HTTP 404 (Not Found). Please enable Firebase Storage and confirm the configured bucket in Firebase Console.';
  }
  if (code === 'permission-denied' || code === 'PERMISSION_DENIED') {
    return 'Cloud Firestore permission denied. Please verify you are signed in and your Firestore security rules allow access to this workspace collection.';
  }
  if (code === 'unauthenticated' || code === 'UNAUTHENTICATED') {
    return 'Your session expired. Please sign in again to access your private cloud workspace.';
  }
  if (code === 'storage/object-not-found') {
    return 'The requested file could not be found in Firebase Storage.';
  }
  if (code === 'storage/quota-exceeded') {
    return 'Firebase Storage quota has been exceeded for this project.';
  }
  if (code === 'failed-precondition' || code === 'FAILED_PRECONDITION') {
    return 'Cloud Firestore could not complete the request because of a missing index or precondition.';
  }
  if (
    code === 'storage/retry-limit-exceeded' ||
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    combinedLower.includes('network') ||
    combinedLower.includes('offline')
  ) {
    return 'Connection to Firebase timed out or was interrupted. Please check your internet connection and Firebase Storage configuration.';
  }

  if (rawMessage && !rawMessage.toLowerCase().includes('firebase:')) {
    return rawMessage;
  }

  switch (context) {
    case 'upload':
      return 'Unable to upload file to Firebase Storage. Please check Storage configuration and try again.';
    case 'metadata':
      return 'File upload completed, but saving metadata to Cloud Firestore failed.';
    case 'download':
      return 'Unable to download this file right now. Please try again.';
    case 'delete':
      return 'Unable to delete this file. No partial changes were confirmed.';
    case 'listen':
      return 'Unable to synchronize your files from Cloud Firestore.';
    case 'sync':
      return 'Unable to synchronize your workspace data with Cloud Firestore.';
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
  const updatedAt = data.updatedAt ? resolveTimestampIso(data.updatedAt) : createdAt;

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
    updatedAt,
  };
}

export function documentRecordToFileItem(doc: DocumentRecord): FileItem {
  const title = (doc.title || '').trim() || 'Untitled Document';
  return {
    id: `sbdoc:${doc.id}`,
    ownerId: doc.ownerId,
    folderId: doc.folderId ?? null,
    name: title,
    extension: 'sbdoc',
    mimeType: 'application/vnd.storebet.document+json',
    category: 'document',
    kind: 'document',
    documentId: doc.id,
    sizeBytes: computeDocumentByteSize(doc),
    storagePath: `users/${doc.ownerId}/documents/${doc.id}`,
    isFavorite: Boolean(doc.isFavorite),
    isShared: false,
    isTrashed: Boolean(doc.isTrashed),
    trashedAt: doc.trashedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function computeSerializedUtf8Bytes(value: unknown): number {
  const json = JSON.stringify(value);
  return new TextEncoder().encode(json).length;
}

export function shouldMigrateRecord(
  localUpdatedAt: string | undefined | null,
  cloudUpdatedAt: string | undefined | null
): boolean {
  if (!cloudUpdatedAt) return true;
  if (!localUpdatedAt) return false;
  const localMs = Date.parse(localUpdatedAt);
  const cloudMs = Date.parse(cloudUpdatedAt);
  if (!Number.isFinite(localMs)) return false;
  if (!Number.isFinite(cloudMs)) return true;
  return localMs > cloudMs;
}
