import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { auth } from './lib/firebase';
import {
  SAMPLE_ACTIVITY_LOGS,
  SAMPLE_FILES,
  SAMPLE_FOLDERS,
  SAMPLE_NOTES,
  SAMPLE_SHARES,
  SAMPLE_USER,
} from './data/sampleData';
import type {
  ActivityLog,
  FileItem,
  FolderItem,
  NavView,
  NoteItem,
  ShareRecord,
  ToastMessage,
  UserProfile,
} from './types/storebet';
import { useTheme } from './hooks/useTheme';
import { inferCategoryFromMime } from './utils/formatters';
import {
  type AuthRoute,
  isAuthRoute,
  pathToNavView,
  sanitizeReturnTo,
  VIEW_TO_PATH,
} from './utils/routing';
import { AuthScreen, type VerificationState } from './components/auth/AuthScreen';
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

function buildScopedFolders(uid: string): FolderItem[] {
  return SAMPLE_FOLDERS.map((folder) => ({ ...folder, ownerId: uid }));
}

function buildScopedFiles(uid: string): FileItem[] {
  return SAMPLE_FILES.map((file) => ({
    ...file,
    ownerId: uid,
    storagePath: `users/${uid}/files/${file.id}`,
  }));
}

function buildScopedNotes(uid: string): NoteItem[] {
  return SAMPLE_NOTES.map((note) => ({ ...note, ownerId: uid }));
}

function buildScopedShares(uid: string): ShareRecord[] {
  return SAMPLE_SHARES.map((share) => ({ ...share, ownerId: uid }));
}

function resolveProviderLabel(fbUser: User | null): string {
  if (!fbUser || !fbUser.providerData.length) return 'Email & Password';
  const ids = fbUser.providerData.map((p) => p.providerId);
  if (ids.includes('google.com')) return 'Google';
  if (ids.includes('password')) return 'Email & Password';
  return ids[0] || 'Firebase Auth';
}

export default function App() {
  const { preference, resolvedTheme, setPreference, toggleTheme } = useTheme();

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

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authFlowBusy, setAuthFlowBusy] = useState(false);
  const [verificationState, setVerificationState] = useState<VerificationState>({
    email: '',
    sent: false,
    error: null,
    reason: 'direct',
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Enforce email verification for stale unverified sessions outside active signup/login checks
  useEffect(() => {
    if (authLoading || authFlowBusy) return;
    if (firebaseUser && !firebaseUser.emailVerified) {
      const unverifiedEmail = firebaseUser.email || '';
      setVerificationState((prev) => ({
        email: unverifiedEmail || prev.email,
        sent: prev.email === unverifiedEmail ? prev.sent : false,
        error: prev.error,
        reason: prev.reason === 'registered' ? 'registered' : 'unverified-login',
      }));
      void signOut(auth);
      navigateTo('/verify-email', true);
    }
  }, [authLoading, authFlowBusy, firebaseUser, navigateTo]);

  const isAuthenticated =
    !authLoading &&
    !authFlowBusy &&
    Boolean(firebaseUser) &&
    Boolean(firebaseUser?.emailVerified);

  // Mandatory route protection: redirect signed-out/unverified users to /login?returnTo=...,
  // and redirect authenticated users away from / or auth routes to returnTo or /dashboard.
  useEffect(() => {
    if (authLoading || authFlowBusy) return;

    if (!isAuthenticated) {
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
  }, [authLoading, authFlowBusy, isAuthenticated, locationPath, locationSearch, navigateTo]);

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
      planLabel: SAMPLE_USER.planLabel,
      quotaBytes: SAMPLE_USER.quotaBytes,
      createdAt: firebaseUser?.metadata.creationTime,
      lastSignInAt: firebaseUser?.metadata.lastSignInTime,
      providerLabel: resolveProviderLabel(firebaseUser),
    }),
    [firebaseUser]
  );

  const [folders, setFolders] = useState<FolderItem[]>(() => buildScopedFolders(''));
  const [files, setFiles] = useState<FileItem[]>(() => buildScopedFiles(''));
  const [notes, setNotes] = useState<NoteItem[]>(() => buildScopedNotes(''));
  const [shares, setShares] = useState<ShareRecord[]>(() => buildScopedShares(''));
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>(SAMPLE_ACTIVITY_LOGS);

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(SAMPLE_NOTES[0]?.id ?? null);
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

  // Reset in-memory workspace state whenever the authenticated user UID changes or signs out
  useEffect(() => {
    const nextUid = isAuthenticated && firebaseUser ? firebaseUser.uid : null;
    if (activeSessionUidRef.current === nextUid) return;
    activeSessionUidRef.current = nextUid;

    const ownerUid = nextUid ?? '';
    setFolders(buildScopedFolders(ownerUid));
    setFiles(buildScopedFiles(ownerUid));
    setNotes(buildScopedNotes(ownerUid));
    setShares(buildScopedShares(ownerUid));
    setActivityLogs(SAMPLE_ACTIVITY_LOGS);
    setCurrentFolderId(null);
    setSelectedNoteId(SAMPLE_NOTES[0]?.id ?? null);
    setSearchQuery('');
    setMobileMenuOpen(false);
    setPreviewFile(null);
    setNewFolderModalOpen(false);
    setNewFolderName('');
  }, [isAuthenticated, firebaseUser]);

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

  const logActivity = (
    action: ActivityLog['action'],
    targetName: string,
    targetType: ActivityLog['targetType']
  ) => {
    const entry: ActivityLog = {
      id: `act-${Date.now()}`,
      actorName: user.displayName,
      action,
      targetName,
      targetType,
      timestamp: new Date().toISOString(),
    };
    setActivityLogs((prev) => [entry, ...prev]);
  };

  const totalUsedBytes = useMemo(
    () => files.filter((f) => !f.isTrashed).reduce((acc, f) => acc + f.sizeBytes, 0),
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
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const added: FileItem[] = [];
    for (const raw of incoming) {
      if (raw.size > MAX_PREVIEW_FILE_BYTES) {
        pushToast(
          `Skipped ${raw.name}`,
          'Exceeds the 100 MB per-file validation limit.',
          'warning'
        );
        continue;
      }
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
    }

    if (added.length > 0) {
      setFiles((prev) => [...added, ...prev]);
      logActivity('uploaded', added[0].name, 'file');
      pushToast(
        `Added ${added.length} ${added.length === 1 ? 'file' : 'files'} to preview`,
        'Stored in local browser state for Phase 1. Cloud Storage sync arrives in Phase 3.',
        'success'
      );
    }
  };

  const handleCreateFolder = (name: string, parentId: string | null) => {
    const now = new Date().toISOString();
    const newFolder: FolderItem = {
      id: `fld-${Date.now()}`,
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
    setFolders((prev) => [newFolder, ...prev]);
    logActivity('created_folder', name, 'folder');
    pushToast('Folder created', `"${name}" added to your workspace preview.`, 'success');
  };

  const handleCreateNote = () => {
    const now = new Date().toISOString();
    const newNote: NoteItem = {
      id: `note-${Date.now()}`,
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
    setNotes((prev) => [newNote, ...prev]);
    setSelectedNoteId(newNote.id);
    handleSelectView('notes');
    logActivity('edited_note', newNote.title, 'note');
    pushToast('New note created', 'Editing in Phase 1 local preview.', 'success');
  };

  const handleUpdateNote = (
    noteId: string,
    updates: Partial<Pick<NoteItem, 'title' | 'content' | 'tags'>>
  ) => {
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId ? { ...n, ...updates, updatedAt: new Date().toISOString() } : n
      )
    );
  };

  const handleToggleFileFavorite = (fileId: string) => {
    setFiles((prev) =>
      prev.map((f) => (f.id === fileId ? { ...f, isFavorite: !f.isFavorite } : f))
    );
    setPreviewFile((prev) =>
      prev && prev.id === fileId ? { ...prev, isFavorite: !prev.isFavorite } : prev
    );
  };

  const handleToggleFolderFavorite = (folderId: string) => {
    setFolders((prev) =>
      prev.map((f) => (f.id === folderId ? { ...f, isFavorite: !f.isFavorite } : f))
    );
  };

  const handleToggleNoteFavorite = (noteId: string) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, isFavorite: !n.isFavorite } : n))
    );
  };

  const handleRenameFile = (fileId: string, newName: string) => {
    setFiles((prev) =>
      prev.map((f) =>
        f.id === fileId ? { ...f, name: newName, updatedAt: new Date().toISOString() } : f
      )
    );
    pushToast('File renamed', `Updated name to "${newName}".`, 'success');
  };

  const requestTrashFile = (file: FileItem) => {
    setConfirmState({
      open: true,
      title: 'Move file to Recycle Bin?',
      message: `"${file.name}" will be moved to the Recycle Bin and can be restored before permanent deletion.`,
      confirmLabel: 'Move to Bin',
      onConfirm: () => {
        const now = new Date().toISOString();
        setFiles((prev) =>
          prev.map((f) =>
            f.id === file.id ? { ...f, isTrashed: true, trashedAt: now } : f
          )
        );
        logActivity('moved_to_bin', file.name, 'file');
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
        setFolders((prev) =>
          prev.map((f) =>
            f.id === folder.id ? { ...f, isTrashed: true, trashedAt: now } : f
          )
        );
        if (currentFolderId === folder.id) {
          setCurrentFolderId(folder.parentId);
        }
        logActivity('moved_to_bin', folder.name, 'folder');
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
        setNotes((prev) =>
          prev.map((n) =>
            n.id === note.id ? { ...n, isTrashed: true, trashedAt: now } : n
          )
        );
        logActivity('moved_to_bin', note.title, 'note');
        pushToast('Note moved to Recycle Bin', note.title, 'info');
      },
    });
  };

  const handleRestoreFolder = (folderId: string) => {
    const target = folders.find((f) => f.id === folderId);
    setFolders((prev) =>
      prev.map((f) => (f.id === folderId ? { ...f, isTrashed: false, trashedAt: null } : f))
    );
    if (target) {
      logActivity('restored', target.name, 'folder');
      pushToast('Folder restored', target.name, 'success');
    }
  };

  const handleRestoreFile = (fileId: string) => {
    const target = files.find((f) => f.id === fileId);
    setFiles((prev) =>
      prev.map((f) => (f.id === fileId ? { ...f, isTrashed: false, trashedAt: null } : f))
    );
    if (target) {
      logActivity('restored', target.name, 'file');
      pushToast('File restored', target.name, 'success');
    }
  };

  const handleRestoreNote = (noteId: string) => {
    const target = notes.find((n) => n.id === noteId);
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, isTrashed: false, trashedAt: null } : n))
    );
    if (target) {
      logActivity('restored', target.title, 'note');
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
      message: `"${name}" will be permanently removed from this preview workspace and cannot be recovered.`,
      confirmLabel: 'Delete Forever',
      onConfirm: () => {
        if (kind === 'folder') setFolders((prev) => prev.filter((f) => f.id !== id));
        if (kind === 'file') setFiles((prev) => prev.filter((f) => f.id !== id));
        if (kind === 'note') setNotes((prev) => prev.filter((n) => n.id !== id));
        pushToast('Permanently deleted', name, 'info');
      },
    });
  };

  const requestEmptyTrash = () => {
    setConfirmState({
      open: true,
      title: 'Empty Recycle Bin?',
      message: 'All items currently in the Recycle Bin will be permanently deleted.',
      confirmLabel: 'Empty Bin',
      onConfirm: () => {
        setFolders((prev) => prev.filter((f) => !f.isTrashed));
        setFiles((prev) => prev.filter((f) => !f.isTrashed));
        setNotes((prev) => prev.filter((n) => !n.isTrashed));
        pushToast('Recycle Bin emptied', undefined, 'success');
      },
    });
  };

  const handleRevokeShare = (shareId: string) => {
    const target = shares.find((s) => s.id === shareId);
    setConfirmState({
      open: true,
      title: 'Revoke share link?',
      message: `Recipients using "${target?.recipientLabel ?? 'this link'}" will immediately lose access once server share enforcement is active.`,
      confirmLabel: 'Revoke Access',
      onConfirm: () => {
        setShares((prev) =>
          prev.map((s) => (s.id === shareId ? { ...s, revoked: true } : s))
        );
        pushToast('Share revoked', target?.resourceName, 'info');
      },
    });
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setVerificationState({ email: '', sent: false, error: null, reason: 'direct' });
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

  // 1. StoreBet-branded auth resolution loading screen (prevents flashing private routes)
  if (authLoading || (authFlowBusy && Boolean(firebaseUser))) {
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
    const authRoute: AuthRoute = isAuthRoute(locationPath) ? locationPath : '/login';
    return (
      <AuthScreen
        route={authRoute}
        onNavigateAuth={handleNavigateAuth}
        resolvedTheme={resolvedTheme}
        onToggleTheme={toggleTheme}
        onSetAuthFlowBusy={setAuthFlowBusy}
        verificationState={verificationState}
        onUpdateVerificationState={setVerificationState}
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
