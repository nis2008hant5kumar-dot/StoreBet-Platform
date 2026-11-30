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
  ActivityLog,
  FileItem,
  FolderItem,
  NavView,
  NoteItem,
  ToastMessage,
  UserProfile,
} from './types/storebet';
import { useTheme } from './hooks/useTheme';
import { calculateStorageBreakdown, inferCategoryFromMime } from './utils/formatters';
import {
  type AuthRoute,
  isAuthRoute,
  pathToNavView,
  sanitizeReturnTo,
  VIEW_TO_PATH,
} from './utils/routing';
import { AuthScreen } from './components/auth/AuthScreen';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { MobileNav } from './components/layout/MobileNav';
import { OfflineBanner } from './components/pwa/OfflineBanner';
import { ToastContainer } from './components/common/Toast';
import { ConfirmDialog } from './components/common/ConfirmDialog';
import { Modal } from './components/common/Modal';
import { FilePreviewModal } from './components/common/FilePreviewModal';
import { DashboardView } from './components/views/DashboardView';
import { FilesView } from './components/views/FilesView';
import { NotesView } from './components/views/NotesView';
import { PhotosView } from './components/views/PhotosView';
import { FavoritesView } from './components/views/FavoritesView';
import { SharedView } from './components/views/SharedView';
import { TrashView } from './components/views/TrashView';
import { SettingsView } from './components/views/SettingsView';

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
  const { status, firebaseUser, logout } = useAuth();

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

  // Route guard based on the 4 explicit auth states:
  // loading -> wait (no redirect)
  // unverified -> /verify-email
  // signed-out -> /login (preserving valid private returnTo)
  // authenticated -> intended returnTo or /dashboard (never loop back to /login)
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

    if (locationPath === '/' || isAuthRoute(locationPath)) {
      const params = new URLSearchParams(locationSearch);
      const destination = sanitizeReturnTo(params.get('returnTo'));
      navigateTo(destination, true);
      return;
    }

    if (pathToNavView(locationPath) === null) {
      navigateTo('/dashboard', true);
    }
  }, [status, locationPath, locationSearch, navigateTo]);

  const activeView: NavView = pathToNavView(locationPath) ?? 'dashboard';

  const user: UserProfile = useMemo(
    () => ({
      uid: firebaseUser?.uid ?? '',
      displayName:
        firebaseUser?.displayName ||
        (firebaseUser?.email ? firebaseUser.email.split('@')[0] : 'StoreBet User'),
      email: firebaseUser?.email ?? '',
      emailVerified: firebaseUser?.emailVerified ?? false,
      avatarUrl: firebaseUser?.photoURL ?? '',
      planLabel: DEFAULT_PLAN_LABEL,
      quotaBytes: DEFAULT_QUOTA_BYTES,
      createdAt: firebaseUser?.metadata.creationTime,
      lastSignInAt: firebaseUser?.metadata.lastSignInTime,
      providerLabel: resolveProviderLabel(firebaseUser),
    }),
    [firebaseUser]
  );

  const [workspace, setWorkspace] = useState<WorkspaceState & { uid: string | null }>(() => ({
    uid: null,
    ...createEmptyWorkspace(),
  }));

  const { folders, files, notes, shares, activityLogs } = workspace;

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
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
    setWorkspace({ uid: nextUid, ...loaded });
    setCurrentFolderId(null);
    setSelectedNoteId(null);
    setSearchQuery('');
    setMobileMenuOpen(false);
    setPreviewFile(null);
    setNewFolderModalOpen(false);
    setNewFolderName('');
  }, [isAuthenticated, firebaseUser]);

  // Persist only the matching UID's own workspace state (never credentials or tokens)
  useEffect(() => {
    if (isAuthenticated && firebaseUser && workspace.uid === firebaseUser.uid) {
      saveUserWorkspace(firebaseUser.uid, {
        folders: workspace.folders,
        files: workspace.files,
        notes: workspace.notes,
        shares: workspace.shares,
        activityLogs: workspace.activityLogs,
      });
    }
  }, [isAuthenticated, firebaseUser, workspace]);

  const globalUploadRef = useRef<HTMLInputElement>(null);

  const handleSelectView = useCallback(
    (view: NavView) => {
      setMobileMenuOpen(false);
      navigateTo(VIEW_TO_PATH[view]);
    },
    [navigateTo]
  );

  const pushToast = (
    title: string,
    description?: string,
    tone: ToastMessage['tone'] = 'info'
  ) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, title, description, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  };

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
    () => calculateStorageBreakdown(files).totalBytes,
    [files]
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
    setWorkspace((prev) => ({
      ...prev,
      files: prev.files.map((f) => (f.id === fileId ? { ...f, isFavorite: !f.isFavorite } : f)),
    }));
    setPreviewFile((prev) =>
      prev && prev.id === fileId ? { ...prev, isFavorite: !prev.isFavorite } : prev
    );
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
    setWorkspace((prev) => ({
      ...prev,
      files: prev.files.map((f) =>
        f.id === fileId ? { ...f, name: newName, updatedAt: new Date().toISOString() } : f
      ),
    }));
    pushToast('File renamed', `Updated name to "${newName}".`, 'success');
  };

  const requestTrashFile = (file: FileItem) => {
    setConfirmState({
      open: true,
      title: 'Move file to Recycle Bin?',
      message: `"${file.name}" will be moved to the Recycle Bin. It will still count toward your storage quota until permanently deleted.`,
      confirmLabel: 'Move to Bin',
      onConfirm: () => {
        const now = new Date().toISOString();
        const logEntry = makeActivityEntry('moved_to_bin', file.name, 'file');
        setWorkspace((prev) => ({
          ...prev,
          files: prev.files.map((f) =>
            f.id === file.id ? { ...f, isTrashed: true, trashedAt: now } : f
          ),
          activityLogs: [logEntry, ...prev.activityLogs],
        }));
        pushToast('Moved to Recycle Bin', file.name, 'info');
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
    const target = files.find((f) => f.id === fileId);
    setWorkspace((prev) => ({
      ...prev,
      files: prev.files.map((f) =>
        f.id === fileId ? { ...f, isTrashed: false, trashedAt: null } : f
      ),
      activityLogs: target
        ? [makeActivityEntry('restored', target.name, 'file'), ...prev.activityLogs]
        : prev.activityLogs,
    }));
    if (target) {
      pushToast('File restored', target.name, 'success');
    }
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
          const target = filesRef.current.find((f) => f.id === id);
          if (target) revokeFileObjectUrls([target]);
        }
        setWorkspace((prev) => ({
          ...prev,
          folders: kind === 'folder' ? prev.folders.filter((f) => f.id !== id) : prev.folders,
          files: kind === 'file' ? prev.files.filter((f) => f.id !== id) : prev.files,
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
        revokeFileObjectUrls(filesRef.current.filter((f) => f.isTrashed));
        setWorkspace((prev) => ({
          ...prev,
          folders: prev.folders.filter((f) => !f.isTrashed),
          files: prev.files.filter((f) => !f.isTrashed),
          notes: prev.notes.filter((n) => !n.isTrashed),
        }));
        pushToast('Recycle Bin emptied', undefined, 'success');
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

  const handleLogout = async () => {
    try {
      revokeFileObjectUrls(filesRef.current);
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

  // 3. Wait briefly during history redirect if authenticated user lands on / or an auth route
  if (locationPath === '/' || isAuthRoute(locationPath) || pathToNavView(locationPath) === null) {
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
              folders={folders}
              notes={notes}
              shares={shares}
              activityLogs={activityLogs}
              searchQuery={searchQuery}
              onNavigate={handleSelectView}
              onOpenFilePreview={setPreviewFile}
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

          {activeView === 'files' && (
            <FilesView
              folders={folders}
              files={files}
              currentFolderId={currentFolderId}
              onSelectFolder={setCurrentFolderId}
              searchQuery={searchQuery}
              onOpenFilePreview={setPreviewFile}
              onToggleFileFavorite={handleToggleFileFavorite}
              onToggleFolderFavorite={handleToggleFolderFavorite}
              onTrashFile={requestTrashFile}
              onTrashFolder={requestTrashFolder}
              onRenameFile={handleRenameFile}
              onCreateFolder={handleCreateFolder}
              onUploadLocalFiles={handleUploadLocalFiles}
            />
          )}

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
              onOpenFile={setPreviewFile}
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

      <FilePreviewModal
        file={previewFile}
        onClose={() => setPreviewFile(null)}
        onToggleFavorite={handleToggleFileFavorite}
        onTrashFile={requestTrashFile}
        onPreviewDownload={(file) => {
          pushToast(
            'Download requires Cloud Storage (Phase 3–4)',
            `Preview metadata inspected for "${file.name}".`,
            'info'
          );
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
