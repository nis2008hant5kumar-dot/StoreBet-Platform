import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
  type UploadTask,
} from 'firebase/storage';
import { auth, db, storage } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import type { FileItem } from '../types/storebet';
import { sanitizeWebUrl } from '../utils/sanitize';
import {
  MAX_CLOUD_UPLOAD_BYTES,
  UPLOAD_STALL_TIMEOUT_MS,
  buildCloudStoragePath,
  buildDocumentAssetStoragePath,
  buildProfileAvatarStoragePath,
  isOwnedStoragePath,
  mapFirebaseFileError,
  mapFirestoreDocToFileItem,
  sanitizeStorageFileName,
} from './cloudFileHelpers';

export {
  MAX_CLOUD_UPLOAD_BYTES,
  buildCloudStoragePath,
  buildDocumentAssetStoragePath,
  buildProfileAvatarStoragePath,
  isOwnedStoragePath,
  mapFirebaseFileError,
  mapFirestoreDocToFileItem,
  sanitizeStorageFileName,
};

export type CloudUploadPhase = 'uploading' | 'saving_metadata';

export interface UploadCloudFileParams {
  uid: string;
  file: File;
  folderId: string | null;
  quotaBytes: number;
  currentUsedBytes: number;
  onProgress?: (percent: number) => void;
  onPhaseChange?: (phase: CloudUploadPhase) => void;
  onTaskCreated?: (task: UploadTask) => void;
}

export interface UploadCloudFileResult {
  fileId: string;
  storagePath: string;
  downloadURL: string;
}

export function subscribeToUserCloudFiles(
  uid: string,
  onFiles: (files: FileItem[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  if (!uid) {
    onFiles([]);
    return () => {};
  }

  const path = `users/${uid}/files`;
  const filesCollection = collection(db, 'users', uid, 'files');
  const filesQuery = query(filesCollection, orderBy('createdAt', 'desc'));

  return onSnapshot(
    filesQuery,
    (snapshot) => {
      const items = snapshot.docs.map((snap) =>
        mapFirestoreDocToFileItem(snap.id, uid, snap.data() as Record<string, unknown>)
      );
      onFiles(items);
    },
    (error) => {
      onError(mapFirebaseFileError(error, 'listen'));
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

async function probeStorageBucketAvailability(): Promise<void> {
  const bucket = storage.app.options.storageBucket?.trim();
  const projectId = storage.app.options.projectId?.trim() || 'your Firebase project';
  if (!bucket) {
    throw new Error(
      `Firebase Storage bucket is not configured for ${projectId}.`
    );
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(
      `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o?maxResults=1`,
      { method: 'GET', signal: controller.signal }
    );
    if (res.status === 404) {
      throw {
        code: 'storage/bucket-not-found',
        status: 404,
        message: `Firebase Storage bucket "${bucket}" is not initialized yet (HTTP 404). Open Firebase Console -> Storage for project "${projectId}", click "Get started" to create the default bucket, and deploy storage.rules.`,
      };
    }
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: unknown }).code === 'storage/bucket-not-found'
    ) {
      throw new Error(mapFirebaseFileError(err, 'upload'));
    }
    // Non-404 network/timeout errors during the optional probe fall through to the Storage SDK upload.
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function executeResumableStorageUpload(params: {
  uid: string;
  storagePath: string;
  blob: Blob;
  contentType: string;
  onProgress?: (percent: number) => void;
  onTaskCreated?: (task: UploadTask) => void;
}): Promise<{ downloadURL: string; storageRef: ReturnType<typeof ref> }> {
  const { uid, storagePath, blob, contentType, onProgress, onTaskCreated } = params;

  const currentUser = auth.currentUser;
  if (!currentUser || !uid || currentUser.uid !== uid) {
    throw new Error('You must be signed in before uploading files.');
  }
  if (!isOwnedStoragePath(uid, storagePath)) {
    throw new Error('Refused upload: target storage path is outside your personal directory.');
  }

  await probeStorageBucketAvailability();

  const storageRef = ref(storage, storagePath);
  const uploadTask = uploadBytesResumable(storageRef, blob, { contentType });
  onTaskCreated?.(uploadTask);

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let lastBytesTransferred = -1;
      let stallTimer: ReturnType<typeof setTimeout> | null = null;
      let unsubscribeAuth: Unsubscribe | null = null;

      const cleanup = () => {
        if (stallTimer !== null) {
          clearTimeout(stallTimer);
          stallTimer = null;
        }
        if (unsubscribeAuth) {
          unsubscribeAuth();
          unsubscribeAuth = null;
        }
      };

      const failOnce = (reason: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(reason);
      };

      const resetStallTimer = () => {
        if (stallTimer !== null) {
          clearTimeout(stallTimer);
        }
        stallTimer = setTimeout(() => {
          if (settled) return;
          try {
            uploadTask.cancel();
          } catch {
            // Ignore cancel failure if task already ended
          }
          failOnce({
            code: 'storage/stall-timeout',
            message: 'Upload stalled without progress.',
          });
        }, UPLOAD_STALL_TIMEOUT_MS);
      };

      unsubscribeAuth = onAuthStateChanged(auth, (fbUser) => {
        if (!fbUser || fbUser.uid !== uid) {
          try {
            uploadTask.cancel();
          } catch {
            // Ignore cancel error
          }
          failOnce(new Error('Upload aborted because your authentication session changed.'));
        }
      });

      resetStallTimer();

      uploadTask.on(
        'state_changed',
        (snapshot) => {
          if (settled) return;
          if (snapshot.bytesTransferred > lastBytesTransferred) {
            lastBytesTransferred = snapshot.bytesTransferred;
            resetStallTimer();
          }
          if (blob.size > 0 && snapshot.totalBytes > 0) {
            const rawPct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
            // Keep at <=99% until Firebase completion handler fires 100%
            onProgress?.(Math.min(99, Math.max(0, rawPct)));
          }
        },
        (uploadErr) => {
          failOnce(uploadErr);
        },
        () => {
          if (settled) return;
          settled = true;
          cleanup();
          onProgress?.(100);
          resolve();
        }
      );
    });
  } catch (err) {
    throw new Error(mapFirebaseFileError(err, 'upload'));
  }

  let downloadURL = '';
  try {
    downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
  } catch (err) {
    await deleteObject(storageRef).catch(() => undefined);
    throw new Error(mapFirebaseFileError(err, 'upload'));
  }

  return { downloadURL, storageRef };
}

export async function uploadUserCloudFile(
  params: UploadCloudFileParams
): Promise<UploadCloudFileResult> {
  const {
    uid,
    file,
    folderId,
    quotaBytes,
    currentUsedBytes,
    onProgress,
    onPhaseChange,
    onTaskCreated,
  } = params;

  const currentUser = auth.currentUser;
  if (!currentUser || !uid || currentUser.uid !== uid) {
    throw new Error('You must be signed in before uploading files.');
  }
  if (!file) {
    throw new Error('Please select a file to upload.');
  }
  if (file.size > MAX_CLOUD_UPLOAD_BYTES) {
    throw new Error('Selected file exceeds the 100 MB per-file upload limit.');
  }
  if (currentUsedBytes + file.size > quotaBytes) {
    throw new Error('Uploading this file would exceed your 15 GB storage quota.');
  }

  const fileDocRef = doc(collection(db, 'users', uid, 'files'));
  const fileId = fileDocRef.id;
  const storagePath = buildCloudStoragePath(uid, fileId, file.name);
  const contentType = file.type || 'application/octet-stream';

  onPhaseChange?.('uploading');
  onProgress?.(0);

  const { downloadURL, storageRef } = await executeResumableStorageUpload({
    uid,
    storagePath,
    blob: file,
    contentType,
    onProgress,
    onTaskCreated,
  });

  onPhaseChange?.('saving_metadata');

  try {
    await setDoc(fileDocRef, {
      name: file.name,
      storagePath,
      downloadURL,
      size: file.size,
      type: contentType,
      folderId: folderId ?? null,
      isFavorite: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    await deleteObject(storageRef).catch(() => undefined);
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/files/${fileId}`);
  }

  return { fileId, storagePath, downloadURL };
}

export async function uploadDocumentImageAsset(
  uid: string,
  assetId: string,
  blob: Blob,
  fileName: string,
  mimeType: string,
  onProgress?: (percent: number) => void
): Promise<{ storagePath: string; downloadURL: string }> {
  const storagePath = buildDocumentAssetStoragePath(uid, assetId, fileName);
  const { downloadURL } = await executeResumableStorageUpload({
    uid,
    storagePath,
    blob,
    contentType: mimeType || 'image/png',
    onProgress,
  });
  return { storagePath, downloadURL };
}

export async function uploadUserProfileAvatar(
  uid: string,
  file: File
): Promise<{ storagePath: string; downloadURL: string }> {
  const storagePath = buildProfileAvatarStoragePath(
    uid,
    `${Date.now()}-${file.name || 'avatar.png'}`
  );
  const { downloadURL } = await executeResumableStorageUpload({
    uid,
    storagePath,
    blob: file,
    contentType: file.type || 'image/png',
  });
  return { storagePath, downloadURL };
}

export async function deleteUserStorageObjectIfOwned(
  uid: string,
  storagePath: string | undefined | null
): Promise<void> {
  if (!uid || !storagePath || !isOwnedStoragePath(uid, storagePath)) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code !== 'storage/object-not-found') {
      throw new Error(mapFirebaseFileError(err, 'delete'));
    }
  }
}

export async function resolveOwnedStorageDownloadUrl(
  uid: string,
  storagePath: string
): Promise<string | null> {
  if (!uid || !isOwnedStoragePath(uid, storagePath)) return null;
  try {
    const freshUrl = await getDownloadURL(ref(storage, storagePath));
    return sanitizeWebUrl(freshUrl);
  } catch {
    return null;
  }
}

function triggerAnchorDownload(href: string, fileName: string, openInNewTab: boolean): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  if (openInNewTab) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export async function downloadUserCloudFile(
  file: FileItem,
  currentUid: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUid || currentUser.uid !== currentUid) {
    throw new Error('You must be signed in to download private files.');
  }
  if (file.ownerId !== currentUid) {
    throw new Error('Access denied. You can only download your own files.');
  }

  let safeUrl = sanitizeWebUrl(file.downloadURL);
  if (!safeUrl && isOwnedStoragePath(currentUid, file.storagePath)) {
    try {
      const freshUrl = await getDownloadURL(ref(storage, file.storagePath));
      safeUrl = sanitizeWebUrl(freshUrl);
    } catch (err) {
      throw new Error(mapFirebaseFileError(err, 'download'));
    }
  }

  if (!safeUrl) {
    throw new Error(`No valid download URL is available for "${file.name}".`);
  }

  try {
    const response = await fetch(safeUrl);
    if (!response.ok) {
      if (response.status === 403 || response.status === 401) {
        throw new Error('Permission denied while downloading this file.');
      }
      if (response.status === 404) {
        throw new Error('The file no longer exists in Firebase Storage.');
      }
      throw new Error(`Download failed with status ${response.status}.`);
    }
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    triggerAnchorDownload(blobUrl, file.name, false);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
  } catch (err) {
    // If CORS blocks programmatic fetch on the Storage bucket, safely fall back to direct download link
    if (err instanceof TypeError) {
      triggerAnchorDownload(safeUrl, file.name, true);
      return;
    }
    throw new Error(mapFirebaseFileError(err, 'download'));
  }
}

export async function deleteUserCloudFile(
  file: FileItem,
  currentUid: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUid || currentUser.uid !== currentUid) {
    throw new Error('You must be signed in to delete files.');
  }
  if (file.ownerId !== currentUid) {
    throw new Error('Access denied. You cannot delete another user’s file.');
  }

  const fileDocPath = `users/${currentUid}/files/${file.id}`;
  const fileDocRef = doc(db, 'users', currentUid, 'files', file.id);
  let resolvedStoragePath = file.storagePath;

  try {
    const docSnap = await getDoc(fileDocRef);
    if (docSnap.exists()) {
      const data = docSnap.data() as Record<string, unknown>;
      if (typeof data.storagePath === 'string' && data.storagePath.trim()) {
        resolvedStoragePath = data.storagePath;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, fileDocPath);
  }

  if (!isOwnedStoragePath(currentUid, resolvedStoragePath)) {
    throw new Error('Refused deletion: file storage path is outside your personal directory.');
  }

  try {
    await deleteObject(ref(storage, resolvedStoragePath));
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    // Only proceed with Firestore metadata cleanup if the Storage object was already missing.
    if (code !== 'storage/object-not-found') {
      throw new Error(mapFirebaseFileError(err, 'delete'));
    }
  }

  try {
    await deleteDoc(fileDocRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, fileDocPath);
  }
}

export async function updateUserCloudFileMetadata(
  uid: string,
  fileId: string,
  patch: {
    name?: string;
    folderId?: string | null;
    isFavorite?: boolean;
  }
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !uid || currentUser.uid !== uid) {
    throw new Error('You must be signed in to update file details.');
  }

  const fileDocRef = doc(db, 'users', uid, 'files', fileId);
  const updatePayload: Record<string, unknown> = {};
  if (typeof patch.name === 'string') {
    const trimmed = patch.name.trim();
    if (!trimmed) throw new Error('File name cannot be empty.');
    updatePayload.name = trimmed;
  }
  if ('folderId' in patch) {
    updatePayload.folderId = patch.folderId ?? null;
  }
  if (typeof patch.isFavorite === 'boolean') {
    updatePayload.isFavorite = patch.isFavorite;
  }

  if (Object.keys(updatePayload).length === 0) return;
  updatePayload.updatedAt = serverTimestamp();

  try {
    await updateDoc(fileDocRef, updatePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/files/${fileId}`);
  }
}
