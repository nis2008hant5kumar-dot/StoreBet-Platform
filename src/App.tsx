import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import {
  DEFAULT_PLAN_LABEL,
  DEFAULT_QUOTA_BYTES,
  type WorkspaceState,
  createEmptyWorkspace,
  loadUserWorkspace,
  revokeFileObjectUrls,
  saveUserWorkspace,
} from './utils/workspaceStorage';
import type {
  AccountOnboardingProfile,
  ActivityLog,
  DocumentBlock,
  DocumentRecord,
  FileItem,
  FolderItem,
  MediaAssetRecord,
  NavView,
  NoteItem,
  ToastMessage,
  UserProfile,
} from './types/storebet';
import { useTheme } from './hooks/useTheme';
import { calculateStorageBreakdown, inferCategoryFromMime } from './utils/formatters';
import {
  deleteMediaBlob,
  loadMediaBlob,
  PROFILE_AVATAR_ASSET_ID,
  saveMediaBlob,
} from './utils/mediaStore';
import {
  bulkDeleteFilesPermanentlyInWorkspace,
  bulkMoveFilesInWorkspace,
  bulkTrashFilesInWorkspace,
  collectOrphanedMediaAssetIds,
  computeDocumentByteSize,
  createDocumentInWorkspace,
  exportDocumentAsMarkdown,
  registerDocumentMediaAsset,
  updateDocumentInWorkspace,
} from './utils/workspaceOperations';
import {
  type AuthRoute,
  isAuthRoute,
  isOnboardingRoute,
  ONBOARDING_ROUTE,
  pathToNavView,
  sanitizeReturnTo,
  VIEW_TO_PATH,
} from './utils/routing';
import {
  getTodayLocalIsoDate,
  validateDateOfBirth,
  validateFullName,
  validateOccupation,
  validatePrimaryUses,
  validateUserCategory,
} from './utils/onboardingValidation';
import { AuthScreen } from './components/auth/AuthScreen';
import {
  OnboardingScreen,
  type OnboardingSubmissionPayload,
} from './components/onboarding/OnboardingScreen';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { MobileNav } from './components/layout/MobileNav';
import { OfflineBanner } from './components/pwa/OfflineBanner';
import { ToastContainer } from './components/common/Toast';
import { ConfirmDialog } from './components/common/ConfirmDialog';
import { FolderPickerModal } from './components/common/FolderPickerModal';
import { Modal } from './components/common/Modal';
import { FilePreviewModal } from './components/common/FilePreviewModal';
import { DocumentEditorView } from './components/editor/DocumentEditorView';
import { DashboardView } from './components/views/DashboardView';
import { FilesView } from './components/views/FilesView';
import { NotesView } from './components/views/NotesView';
import { PhotosView } from './components/views/PhotosView';
import { FavoritesView } from './components/views/FavoritesView';
import { SharedView } from './components/views/SharedView';
import { TrashView } from './components/views/TrashView';
import { SettingsView, type ProfileUpdatePayload } from './components/views/SettingsView';

const MAX_PREVIEW_FILE_BYTES = 100 * 1024 * 1024; // 100 MB validation limit

interface ConfirmActionState {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}

const UPLOAD_DEDUPE_WINDOW_MS = 1500;

function resolveProviderLabel(fbUser: User | null): string {
  if (!fbUser || !fbUser.providerData.length) return 'Email & Password';
  const ids = fbUser.providerData.map((p) => p.providerId);
  if (ids.includes('google.com')) return 'Google';
  if (ids.includes('password')) return 'Email & Password';
  return ids[0] || 'Firebase Auth';
}

function AppContent() {
  const { preference, resolvedTheme, setPreference, toggleTheme } = useTheme();
  const { status, firebaseUser, updateUserDisplayName, profileVersion, logout } = useAuth();

  const [locationPath, setLocationPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname || '/' : '/'
  );
  const [locationSearch, setLocationSearch] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.search || '' : ''
  );

  const navigateTo = useCallback((rawTarget: string, replace = false) => {
    if (typeof window === 'undefined') return;
    const parsed = new URL(rawTarget, window.location.origin);
    const nextPath = parsed.pathname || '/';
    const nextSearch = parsed.search || '';
    const fullUrl = `${nextPath}${nextSearch}${parsed.hash || ''}`;

    if (
      window.location.pathname === nextPath &&
      window.location.search === nextSearch
    ) {
      setLocationPath(nextPath);
      setLocationSearch(nextSearch);
      return;
    }

    if (replace) {
      window.history.replaceState(null, '', fullUrl);
    } else {
      window.history.pushState(null, '', fullUrl);
    }
    setLocationPath(nextPath);
    setLocationSearch(nextSearch);
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setLocationPath(window.location.pathname || '/');
      setLocationSearch(window.location.search || '');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const isAuthenticated = status === 'authenticated' && Boolean(firebaseUser);

  const [workspace, setWorkspace] = useState<WorkspaceState & { uid: string | null }>(() => ({
    uid: null,
    ...createEmptyWorkspace(),
  }));

  const isWorkspaceReady =
    isAuthenticated && firebaseUser !== null && workspace.uid === firebaseUser.uid;
  const hasCompletedOnboarding = Boolean(workspace.accountProfile?.onboardingCompleted);

  const [customAvatarUrl, setCustomAvatarUrl] = useState<string | null>(null);
  const [avatarVersion, setAvatarVersion] = useState(0);

  // Route guard based on auth status, workspace load, and onboarding completion:
  // loading -> wait (no redirect)
  // unverified -> /verify-email
  // signed-out -> /login (preserving valid private returnTo)
  // authenticated & !isWorkspaceReady -> wait for per-UID workspace profile resolution
  // authenticated & !hasCompletedOnboarding -> /onboarding (preserving safe returnTo)
  // authenticated & hasCompletedOnboarding -> intended returnTo or /dashboard (never loop to /login or /onboarding)
  useEffect(() => {
    if (status === 'loading') return;

    if (status === 'unverified') {
      if (locationPath !== '/verify-email') {
        navigateTo('/verify-email', true);
      }
      return;
    }

    if (status === 'signed-out') {
      if (!isAuthRoute(locationPath)) {
        const candidate = sanitizeReturnTo(`${locationPath}${locationSearch}`);
        const loginUrl =
          locationPath !== '/' && candidate !== '/dashboard'
            ? `/login?returnTo=${encodeURIComponent(candidate)}`
            : '/login';
        navigateTo(loginUrl, true);
      }
      return;
    }

    if (!isWorkspaceReady) return;

    const params = new URLSearchParams(locationSearch);

    if (!hasCompletedOnboarding) {
      const destination =
        isAuthRoute(locationPath) || isOnboardingRoute(locationPath) || locationPath === '/'
          ? sanitizeReturnTo(params.get('returnTo'))
          : sanitizeReturnTo(`${locationPath}${locationSearch}`);

      const targetUrl =
        destination !== '/dashboard'
          ? `${ONBOARDING_ROUTE}?returnTo=${encodeURIComponent(destination)}`
          : ONBOARDING_ROUTE;

      if (!isOnboardingRoute(locationPath)) {
        navigateTo(targetUrl, true);
      }
      return;
    }

    if (
      locationPath === '/' ||
      isAuthRoute(locationPath) ||
      isOnboardingRoute(locationPath) ||
      pathToNavView(locationPath) === null
    ) {
      const destination = sanitizeReturnTo(params.get('returnTo'));
      navigateTo(destination, true);
    }
  }, [
    status,
    isWorkspaceReady,
    hasCompletedOnboarding,
    locationPath,
    locationSearch,
    navigateTo,
  ]);

  const activeView: NavView = pathToNavView(locationPath) ?? 'dashboard';

  const user: UserProfile = useMemo(
    () => ({
      uid: firebaseUser?.uid ?? '',
      displayName:
        workspace.accountProfile?.fullName ||
        firebaseUser?.displayName ||
        (firebaseUser?.email ? firebaseUser.email.split('@')[0] : 'StoreBet User'),
      email: firebaseUser?.email ?? '',
      emailVerified: firebaseUser?.emailVerified ?? false,
      avatarUrl: customAvatarUrl || firebaseUser?.photoURL || '',
      planLabel: DEFAULT_PLAN_LABEL,
      quotaBytes: DEFAULT_QUOTA_BYTES,
      createdAt: firebaseUser?.metadata.creationTime,
      lastSignInAt: firebaseUser?.metadata.lastSignInTime,
      providerLabel: resolveProviderLabel(firebaseUser),
      onboardingProfile: workspace.accountProfile,
    }),
    [firebaseUser, workspace.accountProfile, customAvatarUrl, profileVersion]
  );

  const { folders, files, documents, mediaAssets, notes, shares, activityLogs } = workspace;

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [moveTargetFileIds, setMoveTargetFileIds] = useState<string[] | null>(null);
  const [newFolderModalOpen, setNewFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [confirmState, setConfirmState] = useState<ConfirmActionState>({
    open: false,
    title: '',
    message: '',
    confirmLabel: 'Confirm',
    onConfirm: () => {},
  });

  const activeSessionUidRef = useRef<string | null>(null);
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const filesRef = useRef<FileItem[]>(files);
  filesRef.current = files;
  const recentUploadFingerprintsRef = useRef<Map<string, number>>(new Map());

  // Load isolated workspace state for the authenticated UID, or reset to empty on sign-out.
  // Brand-new users always start with 0 bytes used and zero files, folders, notes, shares, or logs.
  useEffect(() => {
    const nextUid = isAuthenticated && firebaseUser ? firebaseUser.uid : null;
    if (activeSessionUidRef.current === nextUid) return;
    activeSessionUidRef.current = nextUid;

    revokeFileObjectUrls(filesRef.current);
    recentUploadFingerprintsRef.current.clear();

    const loaded = nextUid ? loadUserWorkspace(nextUid) : createEmptyWorkspace();
    const hydrated = { uid: nextUid, ...loaded };
    workspaceRef.current = hydrated;
    setWorkspace(hydrated);
    setCurrentFolderId(null);
    setSelectedNoteId(null);
    setSearchQuery('');
    setMobileMenuOpen(false);
    setPreviewFile(null);
    setMoveTargetFileIds(null);
    setNewFolderModalOpen(false);
    setNewFolderName('');
  }, [isAuthenticated, firebaseUser]);

  // Load user-uploaded profile avatar per authenticated UID from IndexedDB.
  useEffect(() => {
    if (!isAuthenticated || !firebaseUser?.uid) {
      setCustomAvatarUrl((prev) => {
        if (prev && prev.startsWith('blob:')) {
          URL.revokeObjectURL(prev);
        }
        return null;
      });
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    void loadMediaBlob(firebaseUser.uid, PROFILE_AVATAR_ASSET_ID)
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          setCustomAvatarUrl((prev) => {
            if (prev && prev.startsWith('blob:')) {
              URL.revokeObjectURL(prev);
            }
            return null;
          });
          return;
        }
        createdUrl = URL.createObjectURL(blob);
        setCustomAvatarUrl((prev) => {
          if (prev && prev.startsWith('blob:') && prev !== createdUrl) {
            URL.revokeObjectURL(prev);
          }
          return createdUrl;
        });
      })
      .catch(() => {
        if (!cancelled) {
          setCustomAvatarUrl(null);
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [isAuthenticated, firebaseUser?.uid, avatarVersion]);

  // Persist only the matching UID's own workspace state (never credentials or tokens)
  useEffect(() => {
    if (isAuthenticated && firebaseUser && workspace.uid === firebaseUser.uid) {
      saveUserWorkspace(firebaseUser.uid, {
        accountProfile: workspace.accountProfile,
        folders: workspace.folders,
        files: workspace.files,
        documents: workspace.documents,
        mediaAssets: workspace.mediaAssets,
        notes: workspace.notes,
        shares: workspace.shares,
        activityLogs: workspace.activityLogs,
      });
    }
  }, [isAuthenticated, firebaseUser, workspace]);

  const activeDocumentId = useMemo(() => {
    if (activeView !== 'files' || !locationPath.startsWith('/files/doc/')) return null;
    const rawId = locationPath.slice('/files/doc/'.length).trim();
    if (!rawId) return null;
    try {
      return decodeURIComponent(rawId);
    } catch {
      return rawId;
    }
  }, [activeView, locationPath]);

  const activeDocument: DocumentRecord | null = useMemo(() => {
    if (!activeDocumentId || !user.uid) return null;
    return (
      documents.find(
        (d) => d.id === activeDocumentId && d.ownerId === user.uid && !d.isTrashed
      ) ?? null
    );
  }, [activeDocumentId, documents, user.uid]);

  useEffect(() => {
    if (
      isAuthenticated &&
      workspace.uid === user.uid &&
      activeDocumentId &&
      !activeDocument
    ) {
      navigateTo('/files', true);
    }
  }, [isAuthenticated, workspace.uid, user.uid, activeDocumentId, activeDocument, navigateTo]);

  const authorizedImages = useMemo(
    () =>
      files.filter(
        (f) => f.ownerId === user.uid && !f.isTrashed && f.category === 'image'
      ),
    [files, user.uid]
  );

  const globalUploadRef = useRef<HTMLInputElement>(null);

  const handleSelectView = useCallback(
    (view: NavView) => {
      setMobileMenuOpen(false);
      navigateTo(VIEW_TO_PATH[view]);
    },
    [navigateTo]
  );

  const pushToast = useCallback(
    (title: string, description?: string, tone: ToastMessage['tone'] = 'info') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const makeActivityEntry = (
    action: ActivityLog['action'],
    targetName: string,
    targetType: ActivityLog['targetType']
  ): ActivityLog => ({
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    actorName: user.displayName,
    action,
    targetName,
    targetType,
    timestamp: new Date().toISOString(),
  });

  const totalUsedBytes = useMemo(
    () => calculateStorageBreakdown(files, mediaAssets).totalBytes,
    [files, mediaAssets]
  );

  const trashCount = useMemo(
    () =>
      folders.filter((f) => f.isTrashed).length +
      files.filter((f) => f.isTrashed).length +
      notes.filter((n) => n.isTrashed).length,
    [folders, files, notes]
  );

  const favoritesCount = useMemo(
    () =>
      folders.filter((f) => !f.isTrashed && f.isFavorite).length +
      files.filter((f) => !f.isTrashed && f.isFavorite).length +
      notes.filter((n) => !n.isTrashed && n.isFavorite).length,
    [folders, files, notes]
  );

  const handleUploadLocalFiles = (fileList: FileList, targetFolderId: string | null) => {
    if (!isAuthenticated || !user.uid) return;
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const nowMs = Date.now();
    for (const [key, ts] of recentUploadFingerprintsRef.current.entries()) {
      if (nowMs - ts > UPLOAD_DEDUPE_WINDOW_MS) {
        recentUploadFingerprintsRef.current.delete(key);
      }
    }

    const batchFingerprints = new Set<string>();
    const added: FileItem[] = [];
    let projectedTotalBytes = totalUsedBytes;

    for (const raw of incoming) {
      const fingerprint = `${user.uid}:${raw.name}:${raw.size}:${raw.lastModified}`;
      if (
        batchFingerprints.has(fingerprint) ||
        recentUploadFingerprintsRef.current.has(fingerprint)
      ) {
        continue;
      }

      if (raw.size > MAX_PREVIEW_FILE_BYTES) {
        pushToast(
          `Skipped ${raw.name}`,
          'Exceeds the 100 MB per-file validation limit.',
          'warning'
        );
        continue;
      }

      if (projectedTotalBytes + raw.size > user.quotaBytes) {
        pushToast(
          `Storage quota exceeded`,
          `Not enough remaining space to upload "${raw.name}".`,
          'error'
        );
        continue;
      }

      batchFingerprints.add(fingerprint);
      recentUploadFingerprintsRef.current.set(fingerprint, nowMs);

      const id = `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const ext = raw.name.includes('.') ? raw.name.split('.').pop() || '' : '';
      const category = inferCategoryFromMime(raw.type, raw.name);
      const isImage = category === 'image';
      const now = new Date().toISOString();

      added.push({
        id,
        ownerId: user.uid,
        folderId: targetFolderId,
        name: raw.name,
        extension: ext,
        mimeType: raw.type || 'application/octet-stream',
        category,
        kind: 'uploaded',
        mediaAssetId: id,
        sizeBytes: raw.size,
        storagePath: `users/${user.uid}/files/${id}`,
        thumbnailUrl: isImage ? URL.createObjectURL(raw) : undefined,
        album: isImage ? 'Uploads' : undefined,
        isFavorite: false,
        isShared: false,
        isTrashed: false,
        trashedAt: null,
        createdAt: now,
        updatedAt: now,
      });

      if (raw.size <= 50 * 1024 * 1024) {
        void saveMediaBlob(user.uid, id, raw, {
          name: raw.name,
          mimeType: raw.type || 'application/octet-stream',
          sizeBytes: raw.size,
        });
      }

      projectedTotalBytes += raw.size;
    }

    if (added.length > 0) {
      const logEntry = makeActivityEntry(
        'uploaded',
        added.length === 1 ? added[0].name : `${added.length} files`,
        'file'
      );
      setWorkspace((prev) => {
        if (prev.uid !== user.uid) return prev;
        return {
          ...prev,
          files: [...added, ...prev.files],
          activityLogs: [logEntry, ...prev.activityLogs],
        };
      });
      pushToast(
        `Uploaded ${added.length} ${added.length === 1 ? 'file' : 'files'}`,
        'Added to your personal StoreBet workspace.',
        'success'
      );
    }
  };

  const handleCreateDocument = (targetFolderId: string | null) => {
    if (!isAuthenticated || !user.uid) return;
    const latest = workspaceRef.current;
    if (latest.uid !== user.uid) return;

    const result = createDocumentInWorkspace(latest, user.uid, user.displayName, {
      folderId: targetFolderId,
      quotaBytes: user.quotaBytes,
    });

    if (!result.ok) {
      pushToast('Unable to create document', result.error, 'error');
      return;
    }

    const persisted = saveUserWorkspace(user.uid, result.nextState);
    if (!persisted.ok) {
      pushToast('Unable to create document', persisted.error, 'error');
      return;
    }

    const hydrated = { uid: user.uid, ...result.nextState };
    workspaceRef.current = hydrated;
    setWorkspace(hydrated);
    setCurrentFolderId(targetFolderId);
    navigateTo(`/files/doc/${encodeURIComponent(result.document.id)}`);
    pushToast('Document created', 'Ready to write and autosave.', 'success');
  };

  const handleOpenDocument = useCallback(
    (documentId: string) => {
      if (!user.uid) return;
      const doc = workspaceRef.current.documents.find(
        (d) => d.id === documentId && d.ownerId === user.uid && !d.isTrashed
      );
      if (!doc) {
        pushToast('Document unavailable', 'This document could not be opened.', 'error');
        return;
      }
      setCurrentFolderId(doc.folderId);
      navigateTo(`/files/doc/${encodeURIComponent(doc.id)}`);
    },
    [user.uid, navigateTo, pushToast]
  );

  const handleOpenFileOrDocument = useCallback(
    (file: FileItem) => {
      if (file.ownerId !== user.uid) {
        pushToast('Access denied', 'You do not own this file.', 'error');
        return;
      }
      if (file.kind === 'document' && file.documentId) {
        handleOpenDocument(file.documentId);
        return;
      }
      setPreviewFile(file);
    },
    [user.uid, handleOpenDocument, pushToast]
  );

  const handleSaveDocument = useCallback(
    (payload: {
      id: string;
      title: string;
      subtitle: string;
      folderId: string | null;
      blocks: DocumentBlock[];
      isFavorite?: boolean;
    }): { ok: true; document: DocumentRecord } | { ok: false; error: string } => {
      if (!isAuthenticated || !user.uid) {
        return { ok: false, error: 'Authentication required.' };
      }
      const latest = workspaceRef.current;
      if (latest.uid !== user.uid) {
        return { ok: false, error: 'Session mismatch. Please reload.' };
      }

      const result = updateDocumentInWorkspace(latest, user.uid, payload, user.quotaBytes);
      if (!result.ok) {
        return result;
      }

      const persisted = saveUserWorkspace(user.uid, result.nextState);
      if (!persisted.ok) {
        return { ok: false, error: persisted.error };
      }

      const hydrated = { uid: user.uid, ...result.nextState };
      workspaceRef.current = hydrated;
      setWorkspace(hydrated);

      for (const orphanId of result.orphanedAssetIds) {
        void deleteMediaBlob(user.uid, orphanId);
      }

      return { ok: true, document: result.document };
    },
    [isAuthenticated, user.uid, user.quotaBytes]
  );

  const handleRegisterMediaAsset = useCallback(
    (asset: MediaAssetRecord): { ok: true } | { ok: false; error: string } => {
      if (!isAuthenticated || !user.uid) {
        return { ok: false, error: 'Authentication required.' };
      }
      const latest = workspaceRef.current;
      if (latest.uid !== user.uid) {
        return { ok: false, error: 'Session mismatch. Please reload.' };
      }

      const result = registerDocumentMediaAsset(latest, user.uid, asset, user.quotaBytes);
      if (!result.ok) return result;

      const persisted = saveUserWorkspace(user.uid, result.nextState);
      if (!persisted.ok) {
        return { ok: false, error: persisted.error };
      }

      const hydrated = { uid: user.uid, ...result.nextState };
      workspaceRef.current = hydrated;
      setWorkspace(hydrated);
      return { ok: true };
    },
    [isAuthenticated, user.uid, user.quotaBytes]
  );

  const handleCreateFolder = (name: string, parentId: string | null) => {
    if (!isAuthenticated || !user.uid) return;
    const now = new Date().toISOString();
    const newFolder: FolderItem = {
      id: `fld-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      ownerId: user.uid,
      parentId,
      name,
      colorTone: 'blue',
      isFavorite: false,
      isTrashed: false,
      trashedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const logEntry = makeActivityEntry('created_folder', name, 'folder');
    setWorkspace((prev) => {
      if (prev.uid !== user.uid) return prev;
      return {
        ...prev,
        folders: [newFolder, ...prev.folders],
        activityLogs: [logEntry, ...prev.activityLogs],
      };
    });
    pushToast('Folder created', `"${name}" added to your workspace.`, 'success');
  };

  const handleCreateNote = () => {
    if (!isAuthenticated || !user.uid) return;
    const now = new Date().toISOString();
    const newNote: NoteItem = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      ownerId: user.uid,
      folderId: null,
      title: 'Untitled Note',
      content: '# New Note\n\nStart writing...',
      tags: ['draft'],
      isFavorite: false,
      isTrashed: false,
      trashedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const logEntry = makeActivityEntry('edited_note', newNote.title, 'note');
    setWorkspace((prev) => {
      if (prev.uid !== user.uid) return prev;
      return {
        ...prev,
        notes: [newNote, ...prev.notes],
        activityLogs: [logEntry, ...prev.activityLogs],
      };
    });
    setSelectedNoteId(newNote.id);
    handleSelectView('notes');
    pushToast('New note created', 'Added to your personal notes.', 'success');
  };

  const handleUpdateNote = (
    noteId: string,
    updates: Partial<Pick<NoteItem, 'title' | 'content' | 'tags'>>
  ) => {
    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === noteId ? { ...n, ...updates, updatedAt: new Date().toISOString() } : n
      ),
    }));
  };

  const handleToggleFileFavorite = (fileId: string) => {
    setWorkspace((prev) => {
      const target = prev.files.find((f) => f.id === fileId && f.ownerId === user.uid);
      if (!target) return prev;
      const nextFav = !target.isFavorite;
      return {
        ...prev,
        files: prev.files.map((f) => (f.id === fileId ? { ...f, isFavorite: nextFav } : f)),
        documents: target.documentId
          ? prev.documents.map((d) =>
              d.id === target.documentId ? { ...d, isFavorite: nextFav } : d
            )
          : prev.documents,
      };
    });
    setPreviewFile((prev) =>
      prev && prev.id === fileId ? { ...prev, isFavorite: !prev.isFavorite } : prev
    );
  };

  const handleToggleDocumentFavorite = (documentId: string) => {
    setWorkspace((prev) => {
      const target = prev.documents.find((d) => d.id === documentId && d.ownerId === user.uid);
      if (!target) return prev;
      const nextFav = !target.isFavorite;
      return {
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === documentId ? { ...d, isFavorite: nextFav } : d
        ),
        files: prev.files.map((f) =>
          f.documentId === documentId ? { ...f, isFavorite: nextFav } : f
        ),
      };
    });
  };

  const handleToggleFolderFavorite = (folderId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      folders: prev.folders.map((f) =>
        f.id === folderId ? { ...f, isFavorite: !f.isFavorite } : f
      ),
    }));
  };

  const handleToggleNoteFavorite = (noteId: string) => {
    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.map((n) => (n.id === noteId ? { ...n, isFavorite: !n.isFavorite } : n)),
    }));
  };

  const handleRenameFile = (fileId: string, newName: string) => {
    const now = new Date().toISOString();
    setWorkspace((prev) => {
      const target = prev.files.find((f) => f.id === fileId && f.ownerId === user.uid);
      if (!target) return prev;

      let nextDocuments = prev.documents;
      let nextDocSize = target.sizeBytes;
      if (target.kind === 'document' && target.documentId) {
        nextDocuments = prev.documents.map((d) => {
          if (d.id !== target.documentId) return d;
          const updated = { ...d, title: newName, updatedAt: now };
          nextDocSize = computeDocumentByteSize(updated);
          return updated;
        });
      }

      return {
        ...prev,
        documents: nextDocuments,
        files: prev.files.map((f) =>
          f.id === fileId
            ? { ...f, name: newName, sizeBytes: nextDocSize, updatedAt: now }
            : f
        ),
      };
    });
    pushToast('Renamed', `Updated name to "${newName}".`, 'success');
  };

  const requestTrashFile = (file: FileItem) => {
    if (file.ownerId !== user.uid) {
      pushToast('Access denied', 'You do not own this file.', 'error');
      return;
    }
    setConfirmState({
      open: true,
      title: `Move ${file.kind === 'document' ? 'document' : 'file'} to Recycle Bin?`,
      message: `"${file.name}" will be moved to the Recycle Bin. You can restore it anytime, and it continues counting toward your quota until permanently deleted.`,
      confirmLabel: 'Move to Bin',
      onConfirm: () => {
        const now = new Date().toISOString();
        const logEntry = makeActivityEntry(
          'moved_to_bin',
          file.name,
          file.kind === 'document' ? 'document' : 'file'
        );
        setWorkspace((prev) => ({
          ...prev,
          files: prev.files.map((f) =>
            f.id === file.id ? { ...f, isTrashed: true, trashedAt: now } : f
          ),
          documents: file.documentId
            ? prev.documents.map((d) =>
                d.id === file.documentId ? { ...d, isTrashed: true, trashedAt: now } : d
              )
            : prev.documents,
          activityLogs: [logEntry, ...prev.activityLogs],
        }));
        pushToast('Moved to Recycle Bin', file.name, 'info');
      },
    });
  };

  const handleTrashDocumentById = (documentId: string) => {
    const linkedFile = filesRef.current.find(
      (f) => f.documentId === documentId && f.ownerId === user.uid
    );
    const doc = workspaceRef.current.documents.find(
      (d) => d.id === documentId && d.ownerId === user.uid
    );
    if (!doc) return;
    setConfirmState({
      open: true,
      title: 'Move document to Recycle Bin?',
      message: `"${doc.title}" will be moved to the Recycle Bin. You can restore it later from Recycle Bin.`,
      confirmLabel: 'Move to Bin',
      onConfirm: () => {
        const now = new Date().toISOString();
        const logEntry = makeActivityEntry('moved_to_bin', doc.title, 'document');
        setWorkspace((prev) => ({
          ...prev,
          files: linkedFile
            ? prev.files.map((f) =>
                f.id === linkedFile.id ? { ...f, isTrashed: true, trashedAt: now } : f
              )
            : prev.files,
          documents: prev.documents.map((d) =>
            d.id === documentId ? { ...d, isTrashed: true, trashedAt: now } : d
          ),
          activityLogs: [logEntry, ...prev.activityLogs],
        }));
        navigateTo('/files');
        pushToast('Document moved to Recycle Bin', doc.title, 'info');
      },
    });
  };

  const requestTrashFolder = (folder: FolderItem) => {
    setConfirmState({
      open: true,
      title: 'Move folder to Recycle Bin?',
      message: `"${folder.name}" will be moved to the Recycle Bin. Any nested items remain hidden until restored.`,
      confirmLabel: 'Move to Bin',
      onConfirm: () => {
        const now = new Date().toISOString();
        const logEntry = makeActivityEntry('moved_to_bin', folder.name, 'folder');
        setWorkspace((prev) => ({
          ...prev,
          folders: prev.folders.map((f) =>
            f.id === folder.id ? { ...f, isTrashed: true, trashedAt: now } : f
          ),
          activityLogs: [logEntry, ...prev.activityLogs],
        }));
        if (currentFolderId === folder.id) {
          setCurrentFolderId(folder.parentId);
        }
        pushToast('Folder moved to Recycle Bin', folder.name, 'info');
      },
    });
  };

  const requestTrashNote = (note: NoteItem) => {
    setConfirmState({
      open: true,
      title: 'Move note to Recycle Bin?',
      message: `"${note.title}" will be moved to the Recycle Bin.`,
      confirmLabel: 'Move to Bin',
      onConfirm: () => {
        const now = new Date().toISOString();
        const logEntry = makeActivityEntry('moved_to_bin', note.title, 'note');
        setWorkspace((prev) => ({
          ...prev,
          notes: prev.notes.map((n) =>
            n.id === note.id ? { ...n, isTrashed: true, trashedAt: now } : n
          ),
          activityLogs: [logEntry, ...prev.activityLogs],
        }));
        pushToast('Note moved to Recycle Bin', note.title, 'info');
      },
    });
  };

  const handleRestoreFolder = (folderId: string) => {
    const target = folders.find((f) => f.id === folderId);
    setWorkspace((prev) => ({
      ...prev,
      folders: prev.folders.map((f) =>
        f.id === folderId ? { ...f, isTrashed: false, trashedAt: null } : f
      ),
      activityLogs: target
        ? [makeActivityEntry('restored', target.name, 'folder'), ...prev.activityLogs]
        : prev.activityLogs,
    }));
    if (target) {
      pushToast('Folder restored', target.name, 'success');
    }
  };

  const handleRestoreFile = (fileId: string) => {
    const target = files.find((f) => f.id === fileId && f.ownerId === user.uid);
    if (!target) return;
    setWorkspace((prev) => ({
      ...prev,
      files: prev.files.map((f) =>
        f.id === fileId ? { ...f, isTrashed: false, trashedAt: null } : f
      ),
      documents: target.documentId
        ? prev.documents.map((d) =>
            d.id === target.documentId ? { ...d, isTrashed: false, trashedAt: null } : d
          )
        : prev.documents,
      activityLogs: [makeActivityEntry('restored', target.name, 'file'), ...prev.activityLogs],
    }));
    pushToast('Restored', target.name, 'success');
  };

  const handleRestoreNote = (noteId: string) => {
    const target = notes.find((n) => n.id === noteId);
    setWorkspace((prev) => ({
      ...prev,
      notes: prev.notes.map((n) =>
        n.id === noteId ? { ...n, isTrashed: false, trashedAt: null } : n
      ),
      activityLogs: target
        ? [makeActivityEntry('restored', target.title, 'note'), ...prev.activityLogs]
        : prev.activityLogs,
    }));
    if (target) {
      pushToast('Note restored', target.title, 'success');
    }
  };

  const requestDeleteForever = (
    kind: 'folder' | 'file' | 'note',
    id: string,
    name: string
  ) => {
    setConfirmState({
      open: true,
      title: 'Permanently delete item?',
      message: `"${name}" will be permanently removed and cannot be recovered.`,
      confirmLabel: 'Delete Forever',
      onConfirm: () => {
        if (kind === 'file') {
          const result = bulkDeleteFilesPermanentlyInWorkspace(
            workspaceRef.current,
            user.uid,
            user.displayName,
            [id]
          );
          if (!result.ok && result.deletedFiles.length === 0) {
            pushToast('Delete failed', result.error || 'Unauthorized item.', 'error');
            return;
          }
          revokeFileObjectUrls(result.deletedFiles);
          const hydrated = { uid: user.uid, ...result.nextState };
          workspaceRef.current = hydrated;
          setWorkspace(hydrated);

          for (const deleted of result.deletedFiles) {
            void deleteMediaBlob(user.uid, deleted.mediaAssetId || deleted.id);
          }
          for (const orphanId of result.orphanedAssetIds) {
            void deleteMediaBlob(user.uid, orphanId);
          }
          pushToast('Permanently deleted', name, 'info');
          return;
        }
        setWorkspace((prev) => ({
          ...prev,
          folders: kind === 'folder' ? prev.folders.filter((f) => f.id !== id) : prev.folders,
          notes: kind === 'note' ? prev.notes.filter((n) => n.id !== id) : prev.notes,
        }));
        pushToast('Permanently deleted', name, 'info');
      },
    });
  };

  const requestEmptyTrash = () => {
    setConfirmState({
      open: true,
      title: 'Empty Recycle Bin?',
      message: 'All items currently in the Recycle Bin will be permanently deleted and their storage freed.',
      confirmLabel: 'Empty Bin',
      onConfirm: () => {
        const trashedFiles = filesRef.current.filter((f) => f.isTrashed && f.ownerId === user.uid);
        const trashedDocIds = new Set(
          trashedFiles.map((f) => f.documentId).filter((d): d is string => Boolean(d))
        );
        revokeFileObjectUrls(trashedFiles);

        setWorkspace((prev) => {
          const preliminary: WorkspaceState = {
            ...prev,
            folders: prev.folders.filter((f) => !f.isTrashed),
            files: prev.files.filter((f) => !f.isTrashed),
            documents: prev.documents.filter((d) => !d.isTrashed && !trashedDocIds.has(d.id)),
            notes: prev.notes.filter((n) => !n.isTrashed),
          };
          const orphanedIds = collectOrphanedMediaAssetIds(preliminary);
          const orphanedSet = new Set(orphanedIds);
          for (const file of trashedFiles) {
            void deleteMediaBlob(user.uid, file.mediaAssetId || file.id);
          }
          for (const orphanId of orphanedIds) {
            void deleteMediaBlob(user.uid, orphanId);
          }
          return {
            ...prev,
            ...preliminary,
            mediaAssets: prev.mediaAssets.filter((a) => !orphanedSet.has(a.id)),
          };
        });
        pushToast('Recycle Bin emptied', undefined, 'success');
      },
    });
  };

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const downloadSingleAuthorizedFile = async (
    file: FileItem
  ): Promise<{ ok: true } | { ok: false; reason: string }> => {
    if (!user.uid || file.ownerId !== user.uid || file.isTrashed) {
      return { ok: false, reason: 'Unauthorized or missing file.' };
    }

    if (file.kind === 'document' && file.documentId) {
      const doc = workspaceRef.current.documents.find(
        (d) => d.id === file.documentId && d.ownerId === user.uid
      );
      if (!doc) {
        return { ok: false, reason: `Document data missing for "${file.name}".` };
      }
      const md = exportDocumentAsMarkdown(doc);
      const safeName = `${doc.title.replace(/[^a-z0-9-_ ]/gi, '').trim() || 'document'}.md`;
      triggerBlobDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), safeName);
      return { ok: true };
    }

    const storedBlob = await loadMediaBlob(user.uid, file.mediaAssetId || file.id);
    if (storedBlob) {
      triggerBlobDownload(storedBlob, file.name);
      return { ok: true };
    }

    if (file.thumbnailUrl && file.thumbnailUrl.startsWith('blob:')) {
      try {
        const res = await fetch(file.thumbnailUrl);
        if (res.ok) {
          const blob = await res.blob();
          triggerBlobDownload(blob, file.name);
          return { ok: true };
        }
      } catch {
        // Fall through to unavailable error
      }
    }

    return {
      ok: false,
      reason: `Binary data for "${file.name}" is not stored in this browser session.`,
    };
  };

  const handleDownloadSingleFile = async (file: FileItem) => {
    const res = await downloadSingleAuthorizedFile(file);
    if (res.ok) {
      pushToast('Download started', file.name, 'success');
    } else {
      pushToast('Download failed', res.reason, 'error');
    }
  };

  const handleBulkDownloadFiles = async (fileIds: string[]) => {
    const uniqueIds = Array.from(new Set(fileIds));
    if (uniqueIds.length === 0) return;

    let succeeded = 0;
    const errors: string[] = [];

    for (let i = 0; i < uniqueIds.length; i += 1) {
      const target = filesRef.current.find((f) => f.id === uniqueIds[i]);
      if (!target || target.ownerId !== user.uid || target.isTrashed) {
        errors.push('Unauthorized or missing file');
        continue;
      }
      const res = await downloadSingleAuthorizedFile(target);
      if (res.ok) {
        succeeded += 1;
      } else {
        errors.push(res.reason);
      }
      if (uniqueIds.length > 1 && i < uniqueIds.length - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 120));
      }
    }

    if (succeeded > 0 && errors.length === 0) {
      pushToast(
        `Downloaded ${succeeded} ${succeeded === 1 ? 'file' : 'files'}`,
        undefined,
        'success'
      );
    } else if (succeeded > 0) {
      pushToast(
        `Downloaded ${succeeded} of ${uniqueIds.length} files`,
        errors[0],
        'warning'
      );
    } else {
      pushToast('Download failed', errors[0] || 'No files could be downloaded.', 'error');
    }
  };

  const handleBulkMoveFiles = (fileIds: string[]) => {
    if (fileIds.length === 0) return;
    setMoveTargetFileIds(fileIds);
  };

  const confirmBulkMoveFiles = (destinationFolderId: string | null) => {
    if (!moveTargetFileIds || moveTargetFileIds.length === 0) return;
    const result = bulkMoveFilesInWorkspace(
      workspaceRef.current,
      user.uid,
      user.displayName,
      moveTargetFileIds,
      destinationFolderId
    );
    setMoveTargetFileIds(null);

    if (result.movedCount === 0) {
      pushToast('Move failed', result.error || 'Could not move selected items.', 'error');
      return;
    }

    const hydrated = { uid: user.uid, ...result.nextState };
    workspaceRef.current = hydrated;
    setWorkspace(hydrated);

    if (result.rejectedCount > 0) {
      pushToast(
        `Moved ${result.movedCount} items`,
        `${result.rejectedCount} unauthorized or invalid items were skipped.`,
        'warning'
      );
    } else {
      pushToast(
        `Moved ${result.movedCount} ${result.movedCount === 1 ? 'item' : 'items'}`,
        undefined,
        'success'
      );
    }
  };

  const handleBulkTrashFiles = (fileIds: string[]) => {
    if (fileIds.length === 0) return;
    const count = fileIds.length;
    setConfirmState({
      open: true,
      title: `Move ${count} ${count === 1 ? 'item' : 'items'} to Recycle Bin?`,
      message: `${count} selected ${count === 1 ? 'item' : 'items'} will be moved to the Recycle Bin. You can restore them later; storage remains counted until permanently deleted.`,
      confirmLabel: 'Move to Bin',
      onConfirm: () => {
        const result = bulkTrashFilesInWorkspace(
          workspaceRef.current,
          user.uid,
          user.displayName,
          fileIds
        );
        if (result.trashedCount === 0) {
          pushToast('Action failed', result.error || 'No authorized items selected.', 'error');
          return;
        }
        const hydrated = { uid: user.uid, ...result.nextState };
        workspaceRef.current = hydrated;
        setWorkspace(hydrated);

        if (result.rejectedCount > 0) {
          pushToast(
            `Moved ${result.trashedCount} items to Recycle Bin`,
            `${result.rejectedCount} unauthorized items skipped.`,
            'warning'
          );
        } else {
          pushToast(
            `Moved ${result.trashedCount} ${result.trashedCount === 1 ? 'item' : 'items'} to Recycle Bin`,
            undefined,
            'info'
          );
        }
      },
    });
  };

  const handleBulkDeleteFilesForever = (fileIds: string[]) => {
    if (fileIds.length === 0) return;
    const count = fileIds.length;
    setConfirmState({
      open: true,
      title: `Permanently delete ${count} ${count === 1 ? 'item' : 'items'}?`,
      message: `This will permanently delete ${count} selected ${count === 1 ? 'item' : 'items'} and immediately free their storage quota. This action cannot be undone.`,
      confirmLabel: 'Delete Forever',
      onConfirm: () => {
        const result = bulkDeleteFilesPermanentlyInWorkspace(
          workspaceRef.current,
          user.uid,
          user.displayName,
          fileIds
        );
        if (result.deletedFiles.length === 0) {
          pushToast('Delete failed', result.error || 'No authorized items selected.', 'error');
          return;
        }
        revokeFileObjectUrls(result.deletedFiles);
        const hydrated = { uid: user.uid, ...result.nextState };
        workspaceRef.current = hydrated;
        setWorkspace(hydrated);

        for (const deleted of result.deletedFiles) {
          void deleteMediaBlob(user.uid, deleted.mediaAssetId || deleted.id);
        }
        for (const orphanId of result.orphanedAssetIds) {
          void deleteMediaBlob(user.uid, orphanId);
        }

        if (result.rejectedCount > 0) {
          pushToast(
            `Permanently deleted ${result.deletedFiles.length} items`,
            `${result.rejectedCount} unauthorized items skipped.`,
            'warning'
          );
        } else {
          pushToast(
            `Permanently deleted ${result.deletedFiles.length} ${result.deletedFiles.length === 1 ? 'item' : 'items'}`,
            'Storage quota updated.',
            'info'
          );
        }
      },
    });
  };

  const handleRevokeShare = (shareId: string) => {
    const target = shares.find((s) => s.id === shareId);
    setConfirmState({
      open: true,
      title: 'Revoke share link?',
      message: `Recipients using "${target?.recipientLabel ?? 'this link'}" will immediately lose access.`,
      confirmLabel: 'Revoke Access',
      onConfirm: () => {
        setWorkspace((prev) => ({
          ...prev,
          shares: prev.shares.map((s) => (s.id === shareId ? { ...s, revoked: true } : s)),
        }));
        pushToast('Share revoked', target?.resourceName, 'info');
      },
    });
  };

  const saveOnboardingAndProfile = useCallback(
    async (
      payload: OnboardingSubmissionPayload | ProfileUpdatePayload
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!isAuthenticated || !firebaseUser || workspaceRef.current.uid !== firebaseUser.uid) {
        return { ok: false, error: 'Your session is not active. Please sign in again.' };
      }

      const nameRes = validateFullName(payload.fullName);
      if (!nameRes.ok) return nameRes;

      const dobRes = validateDateOfBirth(payload.dateOfBirth, getTodayLocalIsoDate());
      if (!dobRes.ok) return dobRes;

      const catRes = validateUserCategory(payload.userCategory);
      if (!catRes.ok) return catRes;

      const occRes = validateOccupation(payload.occupation, payload.occupationCustom);
      if (!occRes.ok) return occRes;

      const usesRes = validatePrimaryUses(payload.primaryUses, payload.primaryUseCustom);
      if (!usesRes.ok) return usesRes;

      const uid = firebaseUser.uid;

      try {
        if (firebaseUser.displayName !== nameRes.value) {
          await updateUserDisplayName(nameRes.value);
        }

        let hasCustomAvatar = Boolean(workspaceRef.current.accountProfile?.hasCustomAvatar);
        if (payload.avatarFile) {
          await saveMediaBlob(uid, PROFILE_AVATAR_ASSET_ID, payload.avatarFile, {
            name: payload.avatarFile.name,
            mimeType: payload.avatarFile.type,
            sizeBytes: payload.avatarFile.size,
          });
          hasCustomAvatar = true;
          setAvatarVersion((v) => v + 1);
        } else if (payload.removeCustomAvatar) {
          await deleteMediaBlob(uid, PROFILE_AVATAR_ASSET_ID);
          hasCustomAvatar = false;
          setAvatarVersion((v) => v + 1);
        }

        const now = new Date().toISOString();
        const existingProfile = workspaceRef.current.accountProfile;
        const nextProfile: AccountOnboardingProfile = {
          ownerId: uid,
          onboardingCompleted: true,
          completedAt: existingProfile?.completedAt || now,
          fullName: nameRes.value,
          dateOfBirth: dobRes.value,
          hasCustomAvatar,
          userCategory: catRes.value,
          occupation: occRes.value,
          occupationCustom: occRes.custom,
          primaryUses: usesRes.values,
          primaryUseCustom: usesRes.custom,
          updatedAt: now,
        };

        const latest = workspaceRef.current;
        const nextWorkspaceState: WorkspaceState = {
          accountProfile: nextProfile,
          folders: latest.folders,
          files: latest.files,
          documents: latest.documents,
          mediaAssets: latest.mediaAssets,
          notes: latest.notes,
          shares: latest.shares,
          activityLogs: latest.activityLogs,
        };

        const persisted = saveUserWorkspace(uid, nextWorkspaceState);
        if (!persisted.ok) {
          return {
            ok: false,
            error:
              persisted.error ||
              'Unable to save your profile details locally. Please try again.',
          };
        }

        const hydrated = { uid, ...nextWorkspaceState };
        workspaceRef.current = hydrated;
        setWorkspace(hydrated);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to save your profile right now. Please try again.',
        };
      }
    },
    [isAuthenticated, firebaseUser, updateUserDisplayName]
  );

  const handleCompleteOnboarding = useCallback(
    async (
      payload: OnboardingSubmissionPayload
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      const result = await saveOnboardingAndProfile(payload);
      if (!result.ok) {
        return result;
      }

      const params = new URLSearchParams(window.location.search);
      const destination = sanitizeReturnTo(params.get('returnTo'));
      navigateTo(destination, true);
      pushToast('Welcome to StoreBet!', 'Your workspace has been personalized.', 'success');
      return { ok: true };
    },
    [saveOnboardingAndProfile, navigateTo, pushToast]
  );

  const handleUpdateProfile = useCallback(
    async (
      payload: ProfileUpdatePayload
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      const result = await saveOnboardingAndProfile(payload);
      if (result.ok) {
        pushToast('Profile updated', 'Your personal details have been saved.', 'success');
      }
      return result;
    },
    [saveOnboardingAndProfile, pushToast]
  );

  const handleLogout = async () => {
    try {
      revokeFileObjectUrls(filesRef.current);
      setCustomAvatarUrl((prev) => {
        if (prev && prev.startsWith('blob:')) {
          URL.revokeObjectURL(prev);
        }
        return null;
      });
      await logout();
      setSearchQuery('');
      setMobileMenuOpen(false);
      setPreviewFile(null);
      navigateTo('/login', true);
    } catch {
      pushToast('Unable to sign out', 'Please try again.', 'error');
    }
  };

  const handleNavigateAuth = useCallback(
    (nextRoute: AuthRoute) => {
      const params = new URLSearchParams(locationSearch);
      const returnTo = params.get('returnTo');
      const query =
        returnTo && (nextRoute === '/login' || nextRoute === '/register')
          ? `?returnTo=${encodeURIComponent(sanitizeReturnTo(returnTo))}`
          : '';
      navigateTo(`${nextRoute}${query}`);
    },
    [locationSearch, navigateTo]
  );

  const handleAuthenticatedRedirect = useCallback(() => {
    const params = new URLSearchParams(window.location.search);
    const destination = sanitizeReturnTo(params.get('returnTo'));
    navigateTo(destination, true);
  }, [navigateTo]);

  // 1. StoreBet-branded auth resolution loading screen (never redirect to /login while restoring session)
  if (status === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-4 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="4" y="11" width="16" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
          </span>
          <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            StoreBet
          </span>
        </div>
        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>Checking your session...</span>
        </div>
      </div>
    );
  }

  // 2. Full-screen dedicated authentication pages for signed-out or unverified users
  if (!isAuthenticated) {
    const authRoute: AuthRoute =
      status === 'unverified'
        ? '/verify-email'
        : isAuthRoute(locationPath)
          ? locationPath
          : '/login';
    return (
      <AuthScreen
        route={authRoute}
        onNavigateAuth={handleNavigateAuth}
        onAuthenticatedRedirect={handleAuthenticatedRedirect}
        resolvedTheme={resolvedTheme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  // 3. Wait until per-UID workspace & onboarding state has loaded before rendering onboarding or dashboard
  if (!isWorkspaceReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-4 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="4" y="11" width="16" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
          </span>
          <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            StoreBet
          </span>
        </div>
        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>Loading your workspace...</span>
        </div>
      </div>
    );
  }

  // 4. Mandatory first-time user onboarding before showing dashboard or any private workspace views
  if (!hasCompletedOnboarding) {
    if (!isOnboardingRoute(locationPath)) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-4 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
        </div>
      );
    }

    return (
      <OnboardingScreen
        initialDisplayName={
          firebaseUser?.displayName ||
          (firebaseUser?.email ? firebaseUser.email.split('@')[0] : '')
        }
        email={user.email}
        googlePhotoUrl={firebaseUser?.photoURL ?? ''}
        resolvedTheme={resolvedTheme}
        onToggleTheme={toggleTheme}
        onLogout={handleLogout}
        onCompleteOnboarding={handleCompleteOnboarding}
      />
    );
  }

  // 5. Wait briefly during history redirect if completed user lands on /, /onboarding, or an auth route
  if (
    locationPath === '/' ||
    isAuthRoute(locationPath) ||
    isOnboardingRoute(locationPath) ||
    pathToNavView(locationPath) === null
  ) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 px-4 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <Loader2 className="h-5 w-5 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Hidden Global Upload Input */}
      <input
        ref={globalUploadRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleUploadLocalFiles(e.target.files, currentFolderId);
            e.target.value = '';
          }
        }}
      />

      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        onTriggerUpload={() => globalUploadRef.current?.click()}
        onLogout={handleLogout}
        totalUsedBytes={totalUsedBytes}
        quotaBytes={user.quotaBytes}
        trashCount={trashCount}
        favoritesCount={favoritesCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
        <TopBar
          activeView={activeView}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          resolvedTheme={resolvedTheme}
          onToggleTheme={toggleTheme}
          user={user}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onSelectView={handleSelectView}
          onLogout={handleLogout}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {activeView === 'dashboard' && (
            <DashboardView
              user={user}
              files={files}
              mediaAssets={mediaAssets}
              folders={folders}
              notes={notes}
              shares={shares}
              activityLogs={activityLogs}
              searchQuery={searchQuery}
              onNavigate={handleSelectView}
              onOpenFilePreview={handleOpenFileOrDocument}
              onOpenNote={(noteId) => {
                setSelectedNoteId(noteId);
                handleSelectView('notes');
              }}
              onToggleFileFavorite={handleToggleFileFavorite}
              onTriggerUpload={() => globalUploadRef.current?.click()}
              onTriggerNewFolder={() => setNewFolderModalOpen(true)}
              onTriggerNewNote={handleCreateNote}
            />
          )}

          {activeView === 'files' &&
            (activeDocument ? (
              <DocumentEditorView
                uid={user.uid}
                document={activeDocument}
                folders={folders}
                authorizedImages={authorizedImages}
                onSaveDocument={handleSaveDocument}
                onRegisterMediaAsset={handleRegisterMediaAsset}
                onToggleFavorite={handleToggleDocumentFavorite}
                onTrashDocument={handleTrashDocumentById}
                onBack={() => navigateTo('/files')}
              />
            ) : (
              <FilesView
                folders={folders}
                files={files}
                documents={documents}
                currentFolderId={currentFolderId}
                onSelectFolder={setCurrentFolderId}
                searchQuery={searchQuery}
                onOpenFilePreview={setPreviewFile}
                onOpenDocument={handleOpenDocument}
                onCreateDocument={handleCreateDocument}
                onToggleFileFavorite={handleToggleFileFavorite}
                onToggleFolderFavorite={handleToggleFolderFavorite}
                onTrashFile={requestTrashFile}
                onTrashFolder={requestTrashFolder}
                onRenameFile={handleRenameFile}
                onCreateFolder={handleCreateFolder}
                onUploadLocalFiles={handleUploadLocalFiles}
                onBulkMoveFiles={handleBulkMoveFiles}
                onBulkDownloadFiles={handleBulkDownloadFiles}
                onBulkTrashFiles={handleBulkTrashFiles}
                onBulkDeleteFilesForever={handleBulkDeleteFilesForever}
                onDownloadSingleFile={handleDownloadSingleFile}
              />
            ))}

          {activeView === 'notes' && (
            <NotesView
              notes={notes}
              selectedNoteId={selectedNoteId}
              onSelectNote={setSelectedNoteId}
              onCreateNote={handleCreateNote}
              onUpdateNote={handleUpdateNote}
              onToggleFavorite={handleToggleNoteFavorite}
              onTrashNote={requestTrashNote}
              searchQuery={searchQuery}
            />
          )}

          {activeView === 'photos' && (
            <PhotosView
              uid={user.uid}
              files={files}
              searchQuery={searchQuery}
              onToggleFavorite={handleToggleFileFavorite}
              onTriggerUpload={() => globalUploadRef.current?.click()}
            />
          )}

          {activeView === 'favorites' && (
            <FavoritesView
              folders={folders}
              files={files}
              notes={notes}
              searchQuery={searchQuery}
              onOpenFolder={(folderId) => {
                setCurrentFolderId(folderId);
                handleSelectView('files');
              }}
              onOpenFile={handleOpenFileOrDocument}
              onOpenNote={(noteId) => {
                setSelectedNoteId(noteId);
                handleSelectView('notes');
              }}
              onToggleFolderFavorite={handleToggleFolderFavorite}
              onToggleFileFavorite={handleToggleFileFavorite}
              onToggleNoteFavorite={handleToggleNoteFavorite}
            />
          )}

          {activeView === 'shared' && (
            <SharedView
              shares={shares}
              searchQuery={searchQuery}
              onRevokeShare={handleRevokeShare}
            />
          )}

          {activeView === 'trash' && (
            <TrashView
              folders={folders}
              files={files}
              notes={notes}
              onRestoreFolder={handleRestoreFolder}
              onRestoreFile={handleRestoreFile}
              onRestoreNote={handleRestoreNote}
              onDeleteForever={requestDeleteForever}
              onEmptyTrash={requestEmptyTrash}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              user={user}
              themePreference={preference}
              onChangeTheme={setPreference}
              onUpdateProfile={handleUpdateProfile}
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>

      <MobileNav activeView={activeView} onSelectView={handleSelectView} />
      <OfflineBanner />

      {/* New Folder Modal (triggered from Dashboard quick action) */}
      <Modal
        open={newFolderModalOpen}
        onClose={() => setNewFolderModalOpen(false)}
        title="Create New Folder"
        description="Folders organize files and nested directories inside My Files."
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = newFolderName.trim();
            if (!trimmed) return;
            handleCreateFolder(trimmed, currentFolderId);
            setNewFolderName('');
            setNewFolderModalOpen(false);
            handleSelectView('files');
          }}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="quick-new-folder-name"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              Folder Name
            </label>
            <input
              id="quick-new-folder-name"
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="e.g. Project Deliverables"
              autoFocus
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setNewFolderModalOpen(false)}
              className="min-h-10 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-10 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Create Folder
            </button>
          </div>
        </form>
      </Modal>

      <FolderPickerModal
        open={Boolean(moveTargetFileIds && moveTargetFileIds.length > 0)}
        onClose={() => setMoveTargetFileIds(null)}
        title={`Move ${moveTargetFileIds?.length ?? 0} ${(moveTargetFileIds?.length ?? 0) === 1 ? 'item' : 'items'}`}
        description="Choose a destination folder inside your private StoreBet workspace."
        confirmLabel="Move Here"
        folders={folders}
        initialFolderId={currentFolderId}
        onConfirm={confirmBulkMoveFiles}
      />

      <FilePreviewModal
        uid={user.uid}
        file={previewFile}
        onClose={() => setPreviewFile(null)}
        onToggleFavorite={handleToggleFileFavorite}
        onTrashFile={requestTrashFile}
        onPreviewDownload={(file) => {
          void handleDownloadSingleFile(file);
        }}
      />

      <ConfirmDialog
        open={confirmState.open}
        onClose={() => setConfirmState((prev) => ({ ...prev, open: false }))}
        onConfirm={confirmState.onConfirm}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
