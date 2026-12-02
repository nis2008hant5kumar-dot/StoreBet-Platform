import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import type {
  AccountOnboardingProfile,
  ActivityLog,
  DocumentBlock,
  DocumentRecord,
  FolderItem,
  NoteItem,
} from '../types/storebet';
import { sanitizeLoadedAccountProfile } from '../utils/onboardingValidation';
import { sanitizeDocumentBlocks } from '../utils/workspaceStorage';
import {
  MAX_FIRESTORE_DOC_BYTES,
  computeSerializedUtf8Bytes,
  mapFirebaseFileError,
  resolveTimestampIso,
} from './cloudFileHelpers';

function assertAuthenticatedUid(uid: string): void {
  const currentUser = auth.currentUser;
  if (!currentUser || !uid || currentUser.uid !== uid) {
    throw new Error('Authentication session mismatch. Please sign in again.');
  }
}

function assertDocSizeLimit(payload: unknown, label: string): void {
  const bytes = computeSerializedUtf8Bytes(payload);
  if (bytes > MAX_FIRESTORE_DOC_BYTES) {
    throw new Error(
      `${label} exceeds Cloud Firestore’s 1 MB per-document limit. Split large content or upload large assets as files.`
    );
  }
}

function mapSnapshotFolder(docId: string, uid: string, data: Record<string, unknown>): FolderItem | null {
  if (typeof data.ownerId === 'string' && data.ownerId !== uid) return null;
  const colorTone =
    data.colorTone === 'blue' ||
    data.colorTone === 'slate' ||
    data.colorTone === 'emerald' ||
    data.colorTone === 'amber'
      ? data.colorTone
      : 'blue';

  return {
    id: docId,
    ownerId: uid,
    parentId: typeof data.parentId === 'string' && data.parentId.trim() ? data.parentId : null,
    name: typeof data.name === 'string' && data.name.trim() ? data.name : 'Untitled Folder',
    colorTone,
    isFavorite: Boolean(data.isFavorite),
    isTrashed: Boolean(data.isTrashed),
    trashedAt: typeof data.trashedAt === 'string' ? data.trashedAt : null,
    createdAt: resolveTimestampIso(data.createdAt),
    updatedAt: resolveTimestampIso(data.updatedAt ?? data.createdAt),
  };
}

function mapSnapshotNote(docId: string, uid: string, data: Record<string, unknown>): NoteItem | null {
  if (typeof data.ownerId === 'string' && data.ownerId !== uid) return null;
  const tags = Array.isArray(data.tags)
    ? data.tags.filter((t): t is string => typeof t === 'string')
    : [];

  return {
    id: docId,
    ownerId: uid,
    folderId: typeof data.folderId === 'string' && data.folderId.trim() ? data.folderId : null,
    title: typeof data.title === 'string' ? data.title : 'Untitled Note',
    content: typeof data.content === 'string' ? data.content : '',
    tags,
    isFavorite: Boolean(data.isFavorite),
    isTrashed: Boolean(data.isTrashed),
    trashedAt: typeof data.trashedAt === 'string' ? data.trashedAt : null,
    createdAt: resolveTimestampIso(data.createdAt),
    updatedAt: resolveTimestampIso(data.updatedAt ?? data.createdAt),
  };
}

function mapSnapshotDocument(
  docId: string,
  uid: string,
  data: Record<string, unknown>
): DocumentRecord | null {
  if (typeof data.ownerId === 'string' && data.ownerId !== uid) return null;
  const blocks = sanitizeDocumentBlocks(
    Array.isArray(data.blocks) ? (data.blocks as DocumentBlock[]) : []
  );

  return {
    id: docId,
    ownerId: uid,
    folderId: typeof data.folderId === 'string' && data.folderId.trim() ? data.folderId : null,
    title: typeof data.title === 'string' && data.title.trim() ? data.title : 'Untitled Document',
    subtitle: typeof data.subtitle === 'string' ? data.subtitle : '',
    blocks:
      blocks.length > 0
        ? blocks
        : [{ id: `blk-${docId}`, type: 'rich-text', html: '<p></p>' }],
    isFavorite: Boolean(data.isFavorite),
    isTrashed: Boolean(data.isTrashed),
    trashedAt: typeof data.trashedAt === 'string' ? data.trashedAt : null,
    createdAt: resolveTimestampIso(data.createdAt),
    updatedAt: resolveTimestampIso(data.updatedAt ?? data.createdAt),
  };
}

function mapSnapshotActivity(docId: string, data: Record<string, unknown>): ActivityLog | null {
  if (typeof data.action !== 'string' || typeof data.targetName !== 'string') return null;
  return {
    id: docId,
    actorName: typeof data.actorName === 'string' ? data.actorName : 'StoreBet User',
    action: data.action as ActivityLog['action'],
    targetName: data.targetName,
    targetType:
      data.targetType === 'file' ||
      data.targetType === 'folder' ||
      data.targetType === 'note' ||
      data.targetType === 'document' ||
      data.targetType === 'share'
        ? data.targetType
        : 'file',
    timestamp: resolveTimestampIso(data.timestamp),
  };
}

export function subscribeToUserAccountProfile(
  uid: string,
  onData: (result: { exists: boolean; accountProfile: AccountOnboardingProfile | null }) => void,
  onError: (message: string, code?: string) => void
): Unsubscribe {
  if (!uid) {
    onData({ exists: false, accountProfile: null });
    return () => {};
  }

  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  return onSnapshot(
    userRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData({ exists: false, accountProfile: null });
        return;
      }
      const raw = snapshot.data() as Record<string, unknown>;
      const profile = sanitizeLoadedAccountProfile(raw.accountProfile, uid);
      onData({ exists: true, accountProfile: profile });
    },
    (error) => {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : '';
      onError(mapFirebaseFileError(error, 'sync'), code);
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  );
}

export async function saveUserAccountProfile(
  uid: string,
  accountProfile: AccountOnboardingProfile
): Promise<void> {
  assertAuthenticatedUid(uid);
  const clean = sanitizeLoadedAccountProfile({ ...accountProfile, ownerId: uid }, uid);
  if (!clean) {
    throw new Error('Invalid profile data.');
  }
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const payload = {
    ownerId: uid,
    accountProfile: clean,
    updatedAt: serverTimestamp(),
  };
  assertDocSizeLimit(clean, 'Account profile');
  try {
    await setDoc(userRef, payload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export function subscribeToUserFolders(
  uid: string,
  onFolders: (folders: FolderItem[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  if (!uid) {
    onFolders([]);
    return () => {};
  }
  const foldersPath = `users/${uid}/folders`;
  const foldersQuery = query(
    collection(db, 'users', uid, 'folders'),
    orderBy('updatedAt', 'desc')
  );
  return onSnapshot(
    foldersQuery,
    (snapshot) => {
      const list = snapshot.docs
        .map((snap) => mapSnapshotFolder(snap.id, uid, snap.data() as Record<string, unknown>))
        .filter((item): item is FolderItem => item !== null);
      onFolders(list);
    },
    (error) => {
      onError(mapFirebaseFileError(error, 'sync'));
      handleFirestoreError(error, OperationType.LIST, foldersPath);
    }
  );
}

export async function saveUserFolder(uid: string, folder: FolderItem): Promise<void> {
  assertAuthenticatedUid(uid);
  const payload: FolderItem = {
    ...folder,
    ownerId: uid,
  };
  try {
    await setDoc(doc(db, 'users', uid, 'folders', folder.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/folders/${folder.id}`);
  }
}

export async function updateUserFolder(
  uid: string,
  folderId: string,
  patch: Partial<Pick<FolderItem, 'name' | 'parentId' | 'isFavorite' | 'isTrashed' | 'trashedAt' | 'updatedAt'>>
): Promise<void> {
  assertAuthenticatedUid(uid);
  try {
    await updateDoc(doc(db, 'users', uid, 'folders', folderId), {
      ...patch,
      updatedAt: patch.updatedAt || new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/folders/${folderId}`);
  }
}

export async function deleteUserFolderForever(uid: string, folderId: string): Promise<void> {
  assertAuthenticatedUid(uid);
  try {
    await deleteDoc(doc(db, 'users', uid, 'folders', folderId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/folders/${folderId}`);
  }
}

export function subscribeToUserNotes(
  uid: string,
  onNotes: (notes: NoteItem[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  if (!uid) {
    onNotes([]);
    return () => {};
  }
  const notesPath = `users/${uid}/notes`;
  const notesQuery = query(
    collection(db, 'users', uid, 'notes'),
    orderBy('updatedAt', 'desc')
  );
  return onSnapshot(
    notesQuery,
    (snapshot) => {
      const list = snapshot.docs
        .map((snap) => mapSnapshotNote(snap.id, uid, snap.data() as Record<string, unknown>))
        .filter((item): item is NoteItem => item !== null);
      onNotes(list);
    },
    (error) => {
      onError(mapFirebaseFileError(error, 'sync'));
      handleFirestoreError(error, OperationType.LIST, notesPath);
    }
  );
}

export async function saveUserNote(uid: string, note: NoteItem): Promise<void> {
  assertAuthenticatedUid(uid);
  const payload: NoteItem = {
    ...note,
    ownerId: uid,
  };
  assertDocSizeLimit(payload, `Note "${payload.title}"`);
  try {
    await setDoc(doc(db, 'users', uid, 'notes', note.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/notes/${note.id}`);
  }
}

export async function updateUserNote(
  uid: string,
  noteId: string,
  patch: Partial<Pick<NoteItem, 'title' | 'content' | 'tags' | 'folderId' | 'isFavorite' | 'isTrashed' | 'trashedAt' | 'updatedAt'>>
): Promise<void> {
  assertAuthenticatedUid(uid);
  const updatePayload = {
    ...patch,
    updatedAt: patch.updatedAt || new Date().toISOString(),
  };
  assertDocSizeLimit(updatePayload, 'Note update');
  try {
    await updateDoc(doc(db, 'users', uid, 'notes', noteId), updatePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notes/${noteId}`);
  }
}

export async function deleteUserNoteForever(uid: string, noteId: string): Promise<void> {
  assertAuthenticatedUid(uid);
  try {
    await deleteDoc(doc(db, 'users', uid, 'notes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/notes/${noteId}`);
  }
}

export function subscribeToUserDocuments(
  uid: string,
  onDocuments: (docs: DocumentRecord[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  if (!uid) {
    onDocuments([]);
    return () => {};
  }
  const docsPath = `users/${uid}/documents`;
  const docsQuery = query(
    collection(db, 'users', uid, 'documents'),
    orderBy('updatedAt', 'desc')
  );
  return onSnapshot(
    docsQuery,
    (snapshot) => {
      const list = snapshot.docs
        .map((snap) => mapSnapshotDocument(snap.id, uid, snap.data() as Record<string, unknown>))
        .filter((item): item is DocumentRecord => item !== null);
      onDocuments(list);
    },
    (error) => {
      onError(mapFirebaseFileError(error, 'sync'));
      handleFirestoreError(error, OperationType.LIST, docsPath);
    }
  );
}

export async function saveUserDocument(
  uid: string,
  documentRecord: DocumentRecord
): Promise<DocumentRecord> {
  assertAuthenticatedUid(uid);
  const cleanBlocks = sanitizeDocumentBlocks(documentRecord.blocks);
  const payload: DocumentRecord = {
    ...documentRecord,
    ownerId: uid,
    title: (documentRecord.title || '').trim() || 'Untitled Document',
    blocks:
      cleanBlocks.length > 0
        ? cleanBlocks
        : [{ id: `blk-${documentRecord.id}`, type: 'rich-text', html: '<p></p>' }],
  };
  assertDocSizeLimit(payload, `Document "${payload.title}"`);
  try {
    await setDoc(doc(db, 'users', uid, 'documents', payload.id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/documents/${payload.id}`);
  }
}

export async function updateUserDocumentFields(
  uid: string,
  documentId: string,
  patch: Partial<
    Pick<
      DocumentRecord,
      'title' | 'subtitle' | 'folderId' | 'blocks' | 'isFavorite' | 'isTrashed' | 'trashedAt' | 'updatedAt'
    >
  >
): Promise<void> {
  assertAuthenticatedUid(uid);
  const nextPatch: Record<string, unknown> = {
    ...patch,
    updatedAt: patch.updatedAt || new Date().toISOString(),
  };
  if (patch.blocks) {
    nextPatch.blocks = sanitizeDocumentBlocks(patch.blocks);
  }
  assertDocSizeLimit(nextPatch, 'Document update');
  try {
    await updateDoc(doc(db, 'users', uid, 'documents', documentId), nextPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/documents/${documentId}`);
  }
}

export async function deleteUserDocumentForever(uid: string, documentId: string): Promise<void> {
  assertAuthenticatedUid(uid);
  try {
    await deleteDoc(doc(db, 'users', uid, 'documents', documentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/documents/${documentId}`);
  }
}

export async function batchUpdateUserDocuments(
  uid: string,
  updates: Array<{
    documentId: string;
    patch: Partial<Pick<DocumentRecord, 'folderId' | 'isTrashed' | 'trashedAt' | 'updatedAt'>>;
  }>
): Promise<void> {
  assertAuthenticatedUid(uid);
  if (updates.length === 0) return;
  const batch = writeBatch(db);
  for (const entry of updates) {
    batch.update(doc(db, 'users', uid, 'documents', entry.documentId), {
      ...entry.patch,
      updatedAt: entry.patch.updatedAt || new Date().toISOString(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/documents`);
  }
}

export async function batchDeleteUserDocumentsForever(
  uid: string,
  documentIds: string[]
): Promise<void> {
  assertAuthenticatedUid(uid);
  if (documentIds.length === 0) return;
  const batch = writeBatch(db);
  for (const documentId of documentIds) {
    batch.delete(doc(db, 'users', uid, 'documents', documentId));
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/documents`);
  }
}

export function subscribeToUserActivityLogs(
  uid: string,
  onLogs: (logs: ActivityLog[]) => void,
  onError?: (message: string) => void
): Unsubscribe {
  if (!uid) {
    onLogs([]);
    return () => {};
  }
  const logsPath = `users/${uid}/activityLogs`;
  const logsQuery = query(
    collection(db, 'users', uid, 'activityLogs'),
    orderBy('timestamp', 'desc'),
    limit(50)
  );
  return onSnapshot(
    logsQuery,
    (snapshot) => {
      const list = snapshot.docs
        .map((snap) => mapSnapshotActivity(snap.id, snap.data() as Record<string, unknown>))
        .filter((item): item is ActivityLog => item !== null);
      onLogs(list);
    },
    (error) => {
      onError?.(mapFirebaseFileError(error, 'sync'));
      handleFirestoreError(error, OperationType.LIST, logsPath);
    }
  );
}

export async function appendUserActivityLog(uid: string, entry: ActivityLog): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const logPath = `users/${uid}/activityLogs/${entry.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'activityLogs', entry.id), {
      ...entry,
      ownerId: uid,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, logPath);
  }
}
