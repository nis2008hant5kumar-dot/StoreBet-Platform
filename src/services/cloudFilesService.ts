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
import type { FileItem } from '../types/storebet';
import { sanitizeWebUrl } from '../utils/sanitize';
import {
  MAX_CLOUD_UPLOAD_BYTES,
  buildCloudStoragePath,
  isOwnedStoragePath,
  mapFirebaseFileError,
  mapFirestoreDocToFileItem,
  sanitizeStorageFileName,
} from './cloudFileHelpers';

export {
  MAX_CLOUD_UPLOAD_BYTES,
  buildCloudStoragePath,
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
    }
  );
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
  const storageRef = ref(storage, storagePath);
  const contentType = file.type || 'application/octet-stream';

  onPhaseChange?.('uploading');
  onProgress?.(0);

  const uploadTask = uploadBytesResumable(storageRef, file, { contentType });
  onTaskCreated?.(uploadTask);

  try {
    await new Promise<void>((resolve, reject) => {
      uploadTask.on(
        'state_changed',
        (snapshot) => {
          if (snapshot.totalBytes > 0) {
            const pct = Math.min(
              100,
              Math.max(0, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100))
            );
            onProgress?.(pct);
          } else {
            onProgress?.(100);
          }
        },
        (uploadErr) => {
          reject(uploadErr);
        },
        () => {
          onProgress?.(100);
          resolve();
        }
      );
    });
  } catch (err) {
    throw new Error(mapFirebaseFileError(err, 'upload'));
  }

  onPhaseChange?.('saving_metadata');

  let downloadURL = '';
  try {
    downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
  } catch (err) {
    await deleteObject(storageRef).catch(() => undefined);
    throw new Error(mapFirebaseFileError(err, 'upload'));
  }

  try {
    await setDoc(fileDocRef, {
      name: file.name,
      storagePath,
      downloadURL,
      size: file.size,
      type: contentType,
      folderId: folderId ?? null,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    await deleteObject(storageRef).catch(() => undefined);
    throw new Error(mapFirebaseFileError(err, 'metadata'));
  }

  return { fileId, storagePath, downloadURL };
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
    throw new Error(mapFirebaseFileError(err, 'delete'));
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
    throw new Error(mapFirebaseFileError(err, 'delete'));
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

  try {
    await updateDoc(fileDocRef, updatePayload);
  } catch (err) {
    throw new Error(mapFirebaseFileError(err, 'metadata'));
  }
}
