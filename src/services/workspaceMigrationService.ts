import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  formatFirestoreUiError,
  handleFirestoreError,
  OperationType,
} from '../lib/firestoreErrors';
import type {
  AccountOnboardingProfile,
  DocumentBlock,
  DocumentRecord,
} from '../types/storebet';
import { loadMediaBlob, PROFILE_AVATAR_ASSET_ID } from '../utils/mediaStore';
import { sanitizeLoadedAccountProfile } from '../utils/onboardingValidation';
import { loadUserWorkspace, type WorkspaceState } from '../utils/workspaceStorage';
import {
  MAX_FIRESTORE_DOC_BYTES,
  computeSerializedUtf8Bytes,
  mapFirebaseFileError,
  resolveTimestampIso,
  shouldMigrateRecord,
} from './cloudFileHelpers';
import {
  uploadDocumentImageAsset,
  uploadUserProfileAvatar,
} from './cloudFilesService';

const MIGRATION_CHECKPOINT_PREFIX = 'storebet:migration:v1:';

async function withFirestoreContext<T>(
  operationType: OperationType,
  path: string,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    handleFirestoreError(err, operationType, path);
  }
}

export type MigrationStatus = 'idle' | 'running' | 'completed' | 'partial' | 'error';

export interface WorkspaceMigrationResult {
  status: Exclude<MigrationStatus, 'idle' | 'running'>;
  migratedCount: number;
  skippedCount: number;
  failedCount: number;
  warnings: string[];
  error: string | null;
}

interface MigrationCheckpoint {
  version: number;
  completedAt: string;
  signature: string;
}

export function computeLocalWorkspaceSignature(state: WorkspaceState): string {
  const parts = [
    state.accountProfile?.updatedAt || '',
    ...state.folders.map((f) => `${f.id}:${f.updatedAt}:${f.isTrashed}:${f.isFavorite}`),
    ...state.notes.map((n) => `${n.id}:${n.updatedAt}:${n.isTrashed}:${n.isFavorite}`),
    ...state.documents.map((d) => `${d.id}:${d.updatedAt}:${d.isTrashed}:${d.isFavorite}`),
  ];
  return parts.join('|');
}

function readCheckpoint(uid: string): MigrationCheckpoint | null {
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${MIGRATION_CHECKPOINT_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MigrationCheckpoint>;
    if (
      parsed &&
      parsed.version === 1 &&
      typeof parsed.completedAt === 'string' &&
      typeof parsed.signature === 'string'
    ) {
      return {
        version: 1,
        completedAt: parsed.completedAt,
        signature: parsed.signature,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeCheckpoint(uid: string, checkpoint: MigrationCheckpoint): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${MIGRATION_CHECKPOINT_PREFIX}${uid}`,
      JSON.stringify(checkpoint)
    );
  } catch {
    // Non-fatal checkpoint storage failure
  }
}

export function hasLocalWorkspaceData(state: WorkspaceState): boolean {
  return Boolean(
    state.accountProfile ||
      state.folders.length > 0 ||
      state.notes.length > 0 ||
      state.documents.length > 0 ||
      state.activityLogs.length > 0
  );
}

export async function migrateLocalWorkspaceToCloud(
  uid: string,
  options?: { force?: boolean }
): Promise<WorkspaceMigrationResult> {
  const currentUser = auth.currentUser;
  if (!currentUser || !uid || currentUser.uid !== uid) {
    return {
      status: 'error',
      migratedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      warnings: [],
      error: 'Authentication required to migrate local workspace data.',
    };
  }

  const localState = loadUserWorkspace(uid);
  if (!hasLocalWorkspaceData(localState)) {
    return {
      status: 'completed',
      migratedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      warnings: [],
      error: null,
    };
  }

  const signature = computeLocalWorkspaceSignature(localState);
  const existingCheckpoint = readCheckpoint(uid);
  if (!options?.force && existingCheckpoint && existingCheckpoint.signature === signature) {
    return {
      status: 'completed',
      migratedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      warnings: [],
      error: null,
    };
  }

  let migratedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let hasPartialStorageFailure = false;
  const warnings: string[] = [];

  try {
    // 1. Migrate Account Onboarding Profile -> users/{uid}
    if (localState.accountProfile && localState.accountProfile.ownerId === uid) {
      const userPath = `users/${uid}`;
      const userRef = doc(db, 'users', uid);
      const userSnap = await withFirestoreContext(OperationType.GET, userPath, () =>
        getDoc(userRef)
      );
      const cloudProfile = userSnap.exists()
        ? sanitizeLoadedAccountProfile(
            (userSnap.data() as Record<string, unknown>).accountProfile,
            uid
          )
        : null;

      if (shouldMigrateRecord(localState.accountProfile.updatedAt, cloudProfile?.updatedAt)) {
        let nextProfile: AccountOnboardingProfile = {
          ...localState.accountProfile,
          ownerId: uid,
        };

        if (nextProfile.hasCustomAvatar && !nextProfile.customAvatarUrl) {
          try {
            const avatarBlob = await loadMediaBlob(uid, PROFILE_AVATAR_ASSET_ID);
            if (avatarBlob) {
              const avatarFile = new File([avatarBlob], 'avatar.png', {
                type: avatarBlob.type || 'image/png',
              });
              const uploaded = await uploadUserProfileAvatar(uid, avatarFile);
              nextProfile = {
                ...nextProfile,
                customAvatarUrl: uploaded.downloadURL,
                customAvatarStoragePath: uploaded.storagePath,
              };
            }
          } catch (err) {
            hasPartialStorageFailure = true;
            warnings.push(
              err instanceof Error
                ? `Profile avatar upload deferred: ${err.message}`
                : 'Profile avatar upload to Firebase Storage deferred.'
            );
          }
        }

        await withFirestoreContext(OperationType.WRITE, userPath, () =>
          setDoc(
            userRef,
            {
              ownerId: uid,
              accountProfile: nextProfile,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          )
        );
        migratedCount += 1;
      } else {
        skippedCount += 1;
      }
    }

    // 2. Migrate Folders -> users/{uid}/folders/{folderId}
    for (const folder of localState.folders) {
      if (folder.ownerId !== uid) continue;
      const folderPath = `users/${uid}/folders/${folder.id}`;
      const folderRef = doc(db, 'users', uid, 'folders', folder.id);
      const existingSnap = await withFirestoreContext(OperationType.GET, folderPath, () =>
        getDoc(folderRef)
      );
      const cloudUpdatedAt = existingSnap.exists()
        ? resolveTimestampIso((existingSnap.data() as Record<string, unknown>).updatedAt)
        : undefined;

      if (shouldMigrateRecord(folder.updatedAt, cloudUpdatedAt)) {
        await withFirestoreContext(OperationType.WRITE, folderPath, () =>
          setDoc(folderRef, { ...folder, ownerId: uid })
        );
        migratedCount += 1;
      } else {
        skippedCount += 1;
      }
    }

    // 3. Migrate Notes -> users/{uid}/notes/{noteId}
    for (const note of localState.notes) {
      if (note.ownerId !== uid) continue;
      const payload = { ...note, ownerId: uid };
      if (computeSerializedUtf8Bytes(payload) > MAX_FIRESTORE_DOC_BYTES) {
        failedCount += 1;
        warnings.push(`Note "${note.title}" exceeds Firestore 1 MB document limit and stayed local.`);
        continue;
      }

      const notePath = `users/${uid}/notes/${note.id}`;
      const noteRef = doc(db, 'users', uid, 'notes', note.id);
      const existingSnap = await withFirestoreContext(OperationType.GET, notePath, () =>
        getDoc(noteRef)
      );
      const cloudUpdatedAt = existingSnap.exists()
        ? resolveTimestampIso((existingSnap.data() as Record<string, unknown>).updatedAt)
        : undefined;

      if (shouldMigrateRecord(note.updatedAt, cloudUpdatedAt)) {
        await withFirestoreContext(OperationType.WRITE, notePath, () => setDoc(noteRef, payload));
        migratedCount += 1;
      } else {
        skippedCount += 1;
      }
    }

    // 4. Migrate StoreBet Rich Documents -> users/{uid}/documents/{documentId}
    for (const documentItem of localState.documents) {
      if (documentItem.ownerId !== uid) continue;

      const docPath = `users/${uid}/documents/${documentItem.id}`;
      const docRef = doc(db, 'users', uid, 'documents', documentItem.id);
      const existingSnap = await withFirestoreContext(OperationType.GET, docPath, () =>
        getDoc(docRef)
      );
      const cloudUpdatedAt = existingSnap.exists()
        ? resolveTimestampIso((existingSnap.data() as Record<string, unknown>).updatedAt)
        : undefined;

      if (!shouldMigrateRecord(documentItem.updatedAt, cloudUpdatedAt)) {
        skippedCount += 1;
        continue;
      }

      const nextBlocks: DocumentBlock[] = [];
      for (const block of documentItem.blocks) {
        if (block.type === 'image' && !block.downloadURL && block.assetId) {
          try {
            const blob = await loadMediaBlob(uid, block.assetId);
            if (blob) {
              const uploaded = await uploadDocumentImageAsset(
                uid,
                block.assetId,
                blob,
                block.fileName || `${block.assetId}.png`,
                blob.type || 'image/png'
              );
              nextBlocks.push({
                ...block,
                downloadURL: uploaded.downloadURL,
                storagePath: uploaded.storagePath,
              });
              continue;
            }
          } catch (err) {
            hasPartialStorageFailure = true;
            warnings.push(
              `Embedded image "${block.fileName}" in "${documentItem.title}" could not upload to Firebase Storage yet (${
                err instanceof Error ? err.message : 'Storage unavailable'
              }).`
            );
          }
        }
        nextBlocks.push(block);
      }

      const payload: DocumentRecord = {
        ...documentItem,
        ownerId: uid,
        blocks: nextBlocks,
      };

      if (computeSerializedUtf8Bytes(payload) > MAX_FIRESTORE_DOC_BYTES) {
        failedCount += 1;
        warnings.push(
          `Document "${documentItem.title}" exceeds Firestore 1 MB document limit and stayed local.`
        );
        continue;
      }

      await withFirestoreContext(OperationType.WRITE, docPath, () => setDoc(docRef, payload));
      migratedCount += 1;
    }

    // 5. Migrate recent local activity logs (up to 25 entries, create-if-missing)
    for (const logEntry of localState.activityLogs.slice(0, 25)) {
      const logPath = `users/${uid}/activityLogs/${logEntry.id}`;
      const logRef = doc(db, 'users', uid, 'activityLogs', logEntry.id);
      const snap = await withFirestoreContext(OperationType.GET, logPath, () => getDoc(logRef));
      if (!snap.exists()) {
        await withFirestoreContext(OperationType.CREATE, logPath, () =>
          setDoc(logRef, { ...logEntry, ownerId: uid })
        );
      }
    }

    if (failedCount === 0 && !hasPartialStorageFailure) {
      const completedAt = new Date().toISOString();
      writeCheckpoint(uid, {
        version: 1,
        completedAt,
        signature,
      });
      await withFirestoreContext(OperationType.WRITE, `users/${uid}`, () =>
        setDoc(
          doc(db, 'users', uid),
          {
            ownerId: uid,
            migration: {
              version: 1,
              completedAt,
              status: 'completed',
            },
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        )
      );
      return {
        status: 'completed',
        migratedCount,
        skippedCount,
        failedCount,
        warnings,
        error: null,
      };
    }

    return {
      status: 'partial',
      migratedCount,
      skippedCount,
      failedCount,
      warnings,
      error: null,
    };
  } catch (err) {
    return {
      status: 'error',
      migratedCount,
      skippedCount,
      failedCount,
      warnings,
      error: formatFirestoreUiError(
        err,
        mapFirebaseFileError(err, 'sync'),
        'sync'
      ),
    };
  }
}
