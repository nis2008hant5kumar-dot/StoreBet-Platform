import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { formatFirestoreUiError } from './lib/firestoreErrors';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import {
  DEFAULT_PLAN_LABEL,
  DEFAULT_QUOTA_BYTES,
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
  ShareRecord,
  ToastMessage,
  UserProfile,
} from './types/storebet';
import { useTheme } from './hooks/useTheme';
import { calculateStorageBreakdown } from './utils/formatters';
import {
  deleteMediaBlob,
  loadMediaBlob,
  PROFILE_AVATAR_ASSET_ID,
  saveMediaBlob,
} from './utils/mediaStore';
import {
  computeDocumentByteSize,
  exportDocumentAsMarkdown,
} from './utils/workspaceOperations';
import { documentRecordToFileItem } from './services/cloudFileHelpers';
import {
  deleteUserCloudFile,
  deleteUserStorageObjectIfOwned,
  downloadUserCloudFile,
  subscribeToUserCloudFiles,
  updateUserCloudFileMetadata,
  uploadUserCloudFile,
  uploadUserProfileAvatar,
} from './services/cloudFilesService';
import {
  appendUserActivityLog,
  batchDeleteUserDocumentsForever,
  batchUpdateUserDocuments,
  deleteUserDocumentForever,
  deleteUserFolderForever,
  deleteUserNoteForever,
  saveUserAccountProfile,
  saveUserDocument,
  saveUserFolder,
  saveUserNote,
  subscribeToUserAccountProfile,
  subscribeToUserActivityLogs,
  subscribeToUserDocuments,
  subscribeToUserFolders,
  subscribeToUserNotes,
  updateUserDocumentFields,
  updateUserFolder,
  updateUserNote,
} from './services/cloudWorkspaceService';
import {
  type MigrationStatus,
  migrateLocalWorkspaceToCloud,
} from './services/workspaceMigrationService';
import { sanitizeDocumentBlocks } from './utils/workspaceStorage';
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
import { STOREBET_FIELD_CLASS } from './utils/inputStyles';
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
import {
  UploadFileModal,
  type UploadModalSubmitParams,
} from './components/common/UploadFileModal';
import { DocumentEditorView } from './components/editor/DocumentEditorView';
import { DashboardView } from './components/views/DashboardView';
import { FilesView } from './components/views/FilesView';
import { NotesView } from './components/views/NotesView';
import { PhotosView } from './components/views/PhotosView';
import { FavoritesView } from './components/views/FavoritesView';
import { SharedView } from './components/views/SharedView';
import { TrashView } from './components/views/TrashView';
import { SettingsView, type ProfileUpdatePayload } from './components/views/SettingsView';

interface ConfirmActionState {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}

function resolveProviderLabel(fbUser: User | null): string {
  if (!fbUser || !fbUser.providerData.length) return 'Email & Password';
  const ids = fbUser.providerData.map((p) => p.providerId);
  if (ids.includes('google.com')) return 'Google';
  if (ids.includes('password')) return 'Email & Password';
  return ids[0] || 'Firebase Auth';
}

function collectReferencedAssetIds(docs: DocumentRecord[], files: FileItem[]): Set<string> {
  const referenced = new Set<string>();
  for (const file of files) {
    if (file.mediaAssetId) referenced.add(file.mediaAssetId);
  }
  for (const docItem of docs) {
    for (const block of docItem.blocks) {
      if (block.type === 'image' && block.assetId) {
        referenced.add(block.assetId);
      }
    }
  }
  return referenced;
}

function collectReferencedStoragePaths(docs: DocumentRecord[]): Set<string> {
  const paths = new Set<string>();
  for (const docItem of docs) {
    for (const block of docItem.blocks) {
      if (block.type === 'image' && block.storagePath) {
        paths.add(block.storagePath);
      }
    }
  }
  return paths;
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

  // Authoritative Cloud Firestore Workspace State
  const [sessionUid, setSessionUid] = useState<string | null>(null);
  const [accountProfile, setAccountProfile] = useState<AccountOnboardingProfile | null>(null);
  const [profileResolved, setProfileResolved] = useState(false);

  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAssetRecord[]>([]);
  const [shares, setShares] = useState<ShareRecord[]>([]);

  const [cloudFiles, setCloudFiles] = useState<FileItem[]>([]);
  const [cloudFilesLoading, setCloudFilesLoading] = useState(false);
  const [cloudFilesError, setCloudFilesError] = useState<string | null>(null);
  const [cloudWorkspaceError, setCloudWorkspaceError] = useState<string | null>(null);

  const [migrationState, setMigrationState] = useState<{
    uid: string | null;
    status: MigrationStatus;
    warnings: string[];
    error: string | null;
  }>({
    uid: null,
    status: 'idle',
    warnings: [],
    error: null,
  });

  const [customAvatarUrl, setCustomAvatarUrl] = useState<string | null>(null);
  const [avatarVersion, setAvatarVersion] = useState(0);

  const isMigrationReadyForSession =
    firebaseUser !== null &&
    migrationState.uid === firebaseUser.uid &&
    migrationState.status !== 'running';

  const isWorkspaceReady =
    isAuthenticated &&
    firebaseUser !== null &&
    sessionUid === firebaseUser.uid &&
    profileResolved &&
    isMigrationReadyForSession;

  const hasCompletedOnboarding = Boolean(accountProfile?.onboardingCompleted);

  // Route guard based on auth status, Firestore workspace readiness, and onboarding completion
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
        accountProfile?.fullName ||
        firebaseUser?.displayName ||
        (firebaseUser?.email ? firebaseUser.email.split('@')[0] : 'StoreBet User'),
      email: firebaseUser?.email ?? '',
      emailVerified: firebaseUser?.emailVerified ?? false,
      avatarUrl:
        customAvatarUrl ||
        accountProfile?.customAvatarUrl ||
        firebaseUser?.photoURL ||
        '',
      planLabel: DEFAULT_PLAN_LABEL,
      quotaBytes: DEFAULT_QUOTA_BYTES,
      createdAt: firebaseUser?.metadata.creationTime,
      lastSignInAt: firebaseUser?.metadata.lastSignInTime,
      providerLabel: resolveProviderLabel(firebaseUser),
      onboardingProfile: accountProfile,
    }),
    [firebaseUser, accountProfile, customAvatarUrl, profileVersion]
  );

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadModalInitialFile, setUploadModalInitialFile] = useState<File | null>(null);
  const [downloadingFileIds, setDownloadingFileIds] = useState<Set<string>>(() => new Set());
  const [deletingFileIds, setDeletingFileIds] = useState<Set<string>>(() => new Set());

  const documentFiles = useMemo(
    () => documents.map((docItem) => documentRecordToFileItem(docItem)),
    [documents]
  );
  const allFiles = useMemo(
    () => [...cloudFiles, ...documentFiles],
    [cloudFiles, documentFiles]
  );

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
  const foldersRef = useRef<FolderItem[]>(folders);
  foldersRef.current = folders;
  const documentsRef = useRef<DocumentRecord[]>(documents);
  documentsRef.current = documents;
  const notesRef = useRef<NoteItem[]>(notes);
  notesRef.current = notes;
  const accountProfileRef = useRef<AccountOnboardingProfile | null>(accountProfile);
  accountProfileRef.current = accountProfile;
  const mediaAssetsRef = useRef<MediaAssetRecord[]>(mediaAssets);
  mediaAssetsRef.current = mediaAssets;
  const filesRef = useRef<FileItem[]>(allFiles);
  filesRef.current = allFiles;
  const downloadingIdsRef = useRef<Set<string>>(new Set());
  const deletingIdsRef = useRef<Set<string>>(new Set());

  // Reset per-session state when UID changes & run idempotent local-to-cloud migration
  useEffect(() => {
    const nextUid = isAuthenticated && firebaseUser ? firebaseUser.uid : null;
    if (activeSessionUidRef.current === nextUid) return;
    activeSessionUidRef.current = nextUid;

    revokeFileObjectUrls(filesRef.current);
    downloadingIdsRef.current.clear();
    deletingIdsRef.current.clear();

    setSessionUid(nextUid);
    setAccountProfile(null);
    setProfileResolved(false);
    setFolders([]);
    setNotes([]);
    setDocuments([]);
    setActivityLogs([]);
    setMediaAssets([]);
    setShares([]);
    setCloudFiles([]);
    setCloudFilesLoading(Boolean(nextUid));
    setCloudFilesError(null);
    setCloudWorkspaceError(null);
    setUploadModalOpen(false);
    setUploadModalInitialFile(null);
    setDownloadingFileIds(new Set());
    setDeletingFileIds(new Set());
    setCurrentFolderId(null);
    setSelectedNoteId(null);
    setSearchQuery('');
    setMobileMenuOpen(false);
    setPreviewFile(null);
    setMoveTargetFileIds(null);
    setNewFolderModalOpen(false);
    setNewFolderName('');

    if (!nextUid) {
      setMigrationState({ uid: null, status: 'idle', warnings: [], error: null });
      return;
    }

    // Load local non-authoritative cache metadata (e.g., shares & local media asset tracking)
    const localSnapshot = loadUserWorkspace(nextUid);
    setMediaAssets(localSnapshot.mediaAssets);
    setShares(localSnapshot.shares);

    setMigrationState({
      uid: nextUid,
      status: 'running',
      warnings: [],
      error: null,
    });

    void migrateLocalWorkspaceToCloud(nextUid).then((res) => {
      if (activeSessionUidRef.current !== nextUid) return;
      setMigrationState({
        uid: nextUid,
        status: res.status,
        warnings: res.warnings,
        error: res.error,
      });

      // If migration failed with permission-denied, surface local backup transparently
      // instead of hiding the user's pre-existing local data.
      if (res.status === 'error') {
        const fallback = loadUserWorkspace(nextUid);
        if (fallback.accountProfile) {
          setAccountProfile((prev) => prev ?? fallback.accountProfile);
        }
        if (fallback.folders.length > 0) {
          setFolders((prev) => (prev.length > 0 ? prev : fallback.folders));
        }
        if (fallback.notes.length > 0) {
          setNotes((prev) => (prev.length > 0 ? prev : fallback.notes));
        }
        if (fallback.documents.length > 0) {
          setDocuments((prev) => (prev.length > 0 ? prev : fallback.documents));
        }
        if (fallback.activityLogs.length > 0) {
          setActivityLogs((prev) => (prev.length > 0 ? prev : fallback.activityLogs));
        }
      }
    });
  }, [isAuthenticated, firebaseUser]);

  // Real-time Cloud Firestore listeners for all StoreBet user collections
  useEffect(() => {
    if (!isAuthenticated || !firebaseUser?.uid) {
      setCloudFiles([]);
      setCloudFilesLoading(false);
      setCloudFilesError(null);
      setCloudWorkspaceError(null);
      return;
    }

    const targetUid = firebaseUser.uid;
    setCloudFilesLoading(true);
    setCloudFilesError(null);
    setCloudWorkspaceError(null);

    const unsubFiles = subscribeToUserCloudFiles(
      targetUid,
      (items) => {
        if (activeSessionUidRef.current !== targetUid) return;
        setCloudFiles(items);
        setCloudFilesLoading(false);
        setCloudFilesError(null);
        setPreviewFile((prev) => {
          if (!prev || prev.kind === 'document') return prev;
          return items.find((item) => item.id === prev.id) ?? null;
        });
      },
      (message) => {
        if (activeSessionUidRef.current !== targetUid) return;
        setCloudFilesLoading(false);
        setCloudFilesError(message);
      }
    );

    const unsubProfile = subscribeToUserAccountProfile(
      targetUid,
      ({ exists, accountProfile: remoteProfile }) => {
        if (activeSessionUidRef.current !== targetUid) return;
        if (exists && remoteProfile) {
          setAccountProfile(remoteProfile);
        } else if (!exists) {
          const localFallback = loadUserWorkspace(targetUid).accountProfile;
          setAccountProfile(localFallback ?? null);
        }
        setProfileResolved(true);
      },
      (message, code) => {
        if (activeSessionUidRef.current !== targetUid) return;
        setCloudWorkspaceError(message);
        if (code === 'permission-denied' || code === 'PERMISSION_DENIED') {
          const localFallback = loadUserWorkspace(targetUid);
          if (localFallback.accountProfile) {
            setAccountProfile((prev) => prev ?? localFallback.accountProfile);
          }
        }
        setProfileResolved(true);
      }
    );

    const unsubFolders = subscribeToUserFolders(
      targetUid,
      (items) => {
        if (activeSessionUidRef.current !== targetUid) return;
        setFolders(items);
      },
      (message) => {
        if (activeSessionUidRef.current !== targetUid) return;
        setCloudWorkspaceError(message);
      }
    );

    const unsubNotes = subscribeToUserNotes(
      targetUid,
      (items) => {
        if (activeSessionUidRef.current !== targetUid) return;
        setNotes(items);
      },
      (message) => {
        if (activeSessionUidRef.current !== targetUid) return;
        setCloudWorkspaceError(message);
      }
    );

    const unsubDocs = subscribeToUserDocuments(
      targetUid,
      (items) => {
        if (activeSessionUidRef.current !== targetUid) return;
        setDocuments(items);
      },
      (message) => {
        if (activeSessionUidRef.current !== targetUid) return;
        setCloudWorkspaceError(message);
      }
    );

    const unsubLogs = subscribeToUserActivityLogs(
      targetUid,
      (items) => {
        if (activeSessionUidRef.current !== targetUid) return;
        setActivityLogs(items);
      }
    );

    return () => {
      unsubFiles();
      unsubProfile();
      unsubFolders();
      unsubNotes();
      unsubDocs();
      unsubLogs();
    };
  }, [isAuthenticated, firebaseUser?.uid]);

  // Non-authoritative local cache mirror ONLY after migration completes without error
  useEffect(() => {
    if (
      !isAuthenticated ||
      !firebaseUser?.uid ||
      sessionUid !== firebaseUser.uid ||
      migrationState.uid !== firebaseUser.uid ||
      migrationState.status !== 'completed'
    ) {
      return;
    }

    saveUserWorkspace(firebaseUser.uid, {
      accountProfile,
      folders,
      files: documentFiles,
      documents,
      mediaAssets,
      notes,
      shares,
      activityLogs,
    });
  }, [
    isAuthenticated,
    firebaseUser?.uid,
    sessionUid,
    migrationState.uid,
    migrationState.status,
    accountProfile,
    folders,
    documentFiles,
    documents,
    mediaAssets,
    notes,
    shares,
    activityLogs,
  ]);

  // Load locally cached custom avatar blob for fast offline display if available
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
      isWorkspaceReady &&
      activeDocumentId &&
      !activeDocument
    ) {
      navigateTo('/files', true);
    }
  }, [isWorkspaceReady, activeDocumentId, activeDocument, navigateTo]);

  const authorizedImages = useMemo(
    () =>
      allFiles.filter(
        (f) => f.ownerId === user.uid && !f.isTrashed && f.category === 'image'
      ),
    [allFiles, user.uid]
  );

  const openUploadModal = useCallback((initialFile: File | null = null) => {
    setUploadModalInitialFile(initialFile);
    setUploadModalOpen(true);
  }, []);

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

  const recordCloudActivity = useCallback(
    (
      action: ActivityLog['action'],
      targetName: string,
      targetType: ActivityLog['targetType']
    ) => {
      if (!user.uid) return;
      const entry: ActivityLog = {
        id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        actorName: user.displayName,
        action,
        targetName,
        targetType,
        timestamp: new Date().toISOString(),
      };
      void appendUserActivityLog(user.uid, entry).catch(() => undefined);
    },
    [user.uid, user.displayName]
  );

  const totalUsedBytes = useMemo(
    () => calculateStorageBreakdown(allFiles, mediaAssets).totalBytes,
    [allFiles, mediaAssets]
  );

  const trashCount = useMemo(
    () =>
      folders.filter((f) => f.isTrashed).length +
      allFiles.filter((f) => f.isTrashed).length +
      notes.filter((n) => n.isTrashed).length,
    [folders, allFiles, notes]
  );

  const favoritesCount = useMemo(
    () =>
      folders.filter((f) => !f.isTrashed && f.isFavorite).length +
      allFiles.filter((f) => !f.isTrashed && f.isFavorite).length +
      notes.filter((n) => !n.isTrashed && n.isFavorite).length,
    [folders, allFiles, notes]
  );

  const handleRetryMigration = async () => {
    if (!isAuthenticated || !user.uid || migrationState.status === 'running') return;
    setMigrationState({
      uid: user.uid,
      status: 'running',
      warnings: [],
      error: null,
    });
    const res = await migrateLocalWorkspaceToCloud(user.uid, { force: true });
    if (activeSessionUidRef.current !== user.uid) return;
    setMigrationState({
      uid: user.uid,
      status: res.status,
      warnings: res.warnings,
      error: res.error,
    });
    if (res.status === 'completed') {
      pushToast('Cloud sync complete', 'All local items are synchronized with Firebase.', 'success');
    } else if (res.status === 'partial') {
      pushToast('Sync partially complete', res.warnings[0] || 'Some media uploads deferred.', 'warning');
    } else if (res.error) {
      pushToast('Cloud sync failed', res.error, 'error');
    }
  };

  const handleUploadCloudFile = async (params: UploadModalSubmitParams): Promise<void> => {
    if (!isAuthenticated || !user.uid) {
      throw new Error('You must be signed in before uploading files.');
    }

    await uploadUserCloudFile({
      uid: user.uid,
      file: params.file,
      folderId: params.folderId,
      quotaBytes: user.quotaBytes,
      currentUsedBytes: totalUsedBytes,
      onProgress: params.onProgress,
      onPhaseChange: params.onPhaseChange,
      onTaskCreated: params.onTaskCreated,
    });

    recordCloudActivity('uploaded', params.file.name, 'file');

    pushToast(
      'File uploaded',
      `"${params.file.name}" saved to Firebase Storage.`,
      'success'
    );
  };

  const handleCreateDocument = async (targetFolderId: string | null) => {
    if (!isAuthenticated || !user.uid) return;
    if (
      targetFolderId !== null &&
      !foldersRef.current.some(
        (f) => f.id === targetFolderId && f.ownerId === user.uid && !f.isTrashed
      )
    ) {
      pushToast('Unable to create document', 'Selected folder is invalid.', 'error');
      return;
    }

    const now = new Date().toISOString();
    const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newDoc: DocumentRecord = {
      id: docId,
      ownerId: user.uid,
      folderId: targetFolderId,
      title: 'Untitled Document',
      subtitle: '',
      blocks: [
        {
          id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'rich-text',
          html: '<p></p>',
        },
      ],
      isFavorite: false,
      isTrashed: false,
      trashedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    const sizeBytes = computeDocumentByteSize(newDoc);
    const currentUsed = calculateStorageBreakdown(filesRef.current, mediaAssetsRef.current).totalBytes;
    if (currentUsed + sizeBytes > user.quotaBytes) {
      pushToast('Quota exceeded', 'Free space before creating a document.', 'error');
      return;
    }

    try {
      const saved = await saveUserDocument(user.uid, newDoc);
      setDocuments((prev) => [saved, ...prev.filter((d) => d.id !== saved.id)]);
      setCurrentFolderId(targetFolderId);
      recordCloudActivity('created_document', saved.title, 'document');
      navigateTo(`/files/doc/${encodeURIComponent(saved.id)}`);
      pushToast('Document created', 'Ready to write and sync to Cloud Firestore.', 'success');
    } catch (err) {
      pushToast(
        'Unable to create document',
        formatFirestoreUiError(err, 'Cloud Firestore write failed.'),
        'error'
      );
    }
  };

  const handleOpenDocument = useCallback(
    (documentId: string) => {
      if (!user.uid) return;
      const targetDoc = documentsRef.current.find(
        (d) => d.id === documentId && d.ownerId === user.uid && !d.isTrashed
      );
      if (!targetDoc) {
        pushToast('Document unavailable', 'This document could not be opened.', 'error');
        return;
      }
      setCurrentFolderId(targetDoc.folderId);
      navigateTo(`/files/doc/${encodeURIComponent(targetDoc.id)}`);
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
    async (payload: {
      id: string;
      title: string;
      subtitle: string;
      folderId: string | null;
      blocks: DocumentBlock[];
      isFavorite?: boolean;
    }): Promise<{ ok: true; document: DocumentRecord } | { ok: false; error: string }> => {
      if (!isAuthenticated || !user.uid) {
        return { ok: false, error: 'Authentication required.' };
      }

      const existingDoc = documentsRef.current.find((d) => d.id === payload.id);
      if (!existingDoc || existingDoc.ownerId !== user.uid) {
        return { ok: false, error: 'Unauthorized or missing document.' };
      }

      if (
        payload.folderId !== null &&
        !foldersRef.current.some(
          (f) => f.id === payload.folderId && f.ownerId === user.uid && !f.isTrashed
        )
      ) {
        return { ok: false, error: 'Selected destination folder is invalid or unauthorized.' };
      }

      const cleanBlocks = sanitizeDocumentBlocks(payload.blocks);
      const cleanTitle = payload.title.trim() || 'Untitled Document';
      const now = new Date().toISOString();

      const updatedDoc: DocumentRecord = {
        ...existingDoc,
        title: cleanTitle,
        subtitle: payload.subtitle,
        folderId: payload.folderId,
        blocks:
          cleanBlocks.length > 0
            ? cleanBlocks
            : [{ id: `blk-${Date.now()}`, type: 'rich-text', html: '<p></p>' }],
        isFavorite: payload.isFavorite ?? existingDoc.isFavorite,
        updatedAt: now,
      };

      const nextSize = computeDocumentByteSize(updatedDoc);
      const prevSize = computeDocumentByteSize(existingDoc);
      const currentTotal = calculateStorageBreakdown(filesRef.current, mediaAssetsRef.current).totalBytes;
      if (nextSize - prevSize > 0 && currentTotal + (nextSize - prevSize) > user.quotaBytes) {
        return { ok: false, error: 'Storage quota exceeded. Cannot save additional content.' };
      }

      try {
        const saved = await saveUserDocument(user.uid, updatedDoc);
        const nextDocs = documentsRef.current.map((d) => (d.id === saved.id ? saved : d));
        setDocuments(nextDocs);

        // Clean up any media assets no longer referenced across all documents
        const stillReferencedAssets = collectReferencedAssetIds(nextDocs, cloudFiles);
        const stillReferencedPaths = collectReferencedStoragePaths(nextDocs);

        for (const prevBlock of existingDoc.blocks) {
          if (prevBlock.type === 'image') {
            if (prevBlock.assetId && !stillReferencedAssets.has(prevBlock.assetId)) {
              void deleteMediaBlob(user.uid, prevBlock.assetId);
            }
            if (prevBlock.storagePath && !stillReferencedPaths.has(prevBlock.storagePath)) {
              void deleteUserStorageObjectIfOwned(user.uid, prevBlock.storagePath).catch(() => undefined);
            }
          }
        }

        return { ok: true, document: saved };
      } catch (err) {
        return {
          ok: false,
          error: formatFirestoreUiError(
            err,
            'Unable to save document to Cloud Firestore.'
          ),
        };
      }
    },
    [isAuthenticated, user.uid, user.quotaBytes, cloudFiles]
  );

  const handleRegisterMediaAsset = useCallback(
    (asset: MediaAssetRecord): { ok: true } | { ok: false; error: string } => {
      if (!isAuthenticated || !user.uid || asset.ownerId !== user.uid) {
        return { ok: false, error: 'Authentication required.' };
      }
      const existing = mediaAssetsRef.current.some((a) => a.id === asset.id);
      if (existing) {
        return { ok: true };
      }
      const currentTotal = calculateStorageBreakdown(filesRef.current, mediaAssetsRef.current).totalBytes;
      if (currentTotal + asset.sizeBytes > user.quotaBytes) {
        return { ok: false, error: 'Storage quota exceeded for image upload.' };
      }
      setMediaAssets((prev) => [asset, ...prev]);
      return { ok: true };
    },
    [isAuthenticated, user.uid, user.quotaBytes]
  );

  const handleCreateFolder = async (name: string, parentId: string | null) => {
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

    try {
      await saveUserFolder(user.uid, newFolder);
      setFolders((prev) => [newFolder, ...prev.filter((f) => f.id !== newFolder.id)]);
      recordCloudActivity('created_folder', name, 'folder');
      pushToast('Folder created', `"${name}" saved to Cloud Firestore.`, 'success');
    } catch (err) {
      pushToast(
        'Folder creation failed',
        formatFirestoreUiError(err, 'Unable to save folder to Cloud Firestore.'),
        'error'
      );
    }
  };

  const handleCreateNote = async () => {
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

    try {
      await saveUserNote(user.uid, newNote);
      setNotes((prev) => [newNote, ...prev.filter((n) => n.id !== newNote.id)]);
      recordCloudActivity('edited_note', newNote.title, 'note');
      setSelectedNoteId(newNote.id);
      handleSelectView('notes');
      pushToast('New note created', 'Synced with Cloud Firestore.', 'success');
    } catch (err) {
      pushToast(
        'Note creation failed',
        formatFirestoreUiError(err, 'Unable to save note to Cloud Firestore.'),
        'error'
      );
    }
  };

  const handleUpdateNote = (
    noteId: string,
    updates: Partial<Pick<NoteItem, 'title' | 'content' | 'tags'>>
  ) => {
    if (!isAuthenticated || !user.uid) return;
    const updatedAt = new Date().toISOString();
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, ...updates, updatedAt } : n))
    );
    void updateUserNote(user.uid, noteId, { ...updates, updatedAt }).catch((err) => {
      pushToast(
        'Note sync failed',
        formatFirestoreUiError(err, 'Unable to save note changes to Cloud Firestore.'),
        'error'
      );
    });
  };

  const handleToggleFileFavorite = (fileId: string) => {
    const cloudTarget = cloudFiles.find((f) => f.id === fileId && f.ownerId === user.uid);
    if (cloudTarget) {
      const nextFav = !cloudTarget.isFavorite;
      void updateUserCloudFileMetadata(user.uid, fileId, { isFavorite: nextFav }).catch((err) => {
        pushToast(
          'Update failed',
          formatFirestoreUiError(err, 'Unable to update favorite status.'),
          'error'
        );
      });
      return;
    }

    const docFile = documentFiles.find((f) => f.id === fileId && f.ownerId === user.uid);
    if (docFile?.documentId) {
      const targetDoc = documentsRef.current.find((d) => d.id === docFile.documentId);
      if (!targetDoc) return;
      const nextFav = !targetDoc.isFavorite;
      void updateUserDocumentFields(user.uid, targetDoc.id, { isFavorite: nextFav }).catch((err) => {
        pushToast(
          'Update failed',
          formatFirestoreUiError(err, 'Unable to update favorite status.'),
          'error'
        );
      });
    }
  };

  const handleToggleDocumentFavorite = (documentId: string) => {
    const targetDoc = documentsRef.current.find(
      (d) => d.id === documentId && d.ownerId === user.uid
    );
    if (!targetDoc) return;
    void updateUserDocumentFields(user.uid, documentId, {
      isFavorite: !targetDoc.isFavorite,
    }).catch((err) => {
      pushToast(
        'Update failed',
        formatFirestoreUiError(err, 'Unable to update favorite status.'),
        'error'
      );
    });
  };

  const handleToggleFolderFavorite = (folderId: string) => {
    const target = foldersRef.current.find((f) => f.id === folderId && f.ownerId === user.uid);
    if (!target) return;
    void updateUserFolder(user.uid, folderId, { isFavorite: !target.isFavorite }).catch((err) => {
      pushToast(
        'Update failed',
        formatFirestoreUiError(err, 'Unable to update folder favorite status.'),
        'error'
      );
    });
  };

  const handleToggleNoteFavorite = (noteId: string) => {
    const target = notesRef.current.find((n) => n.id === noteId && n.ownerId === user.uid);
    if (!target) return;
    void updateUserNote(user.uid, noteId, { isFavorite: !target.isFavorite }).catch((err) => {
      pushToast(
        'Update failed',
        formatFirestoreUiError(err, 'Unable to update note favorite status.'),
        'error'
      );
    });
  };

  const handleRenameFile = (fileId: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;

    const cloudTarget = cloudFiles.find((f) => f.id === fileId && f.ownerId === user.uid);
    if (cloudTarget) {
      if (trimmed === cloudTarget.name) return;
      void updateUserCloudFileMetadata(user.uid, fileId, { name: trimmed })
        .then(() => {
          pushToast('Renamed', `Updated name to "${trimmed}".`, 'success');
        })
        .catch((err) => {
          pushToast(
            'Rename failed',
            formatFirestoreUiError(err, 'Unable to rename file.'),
            'error'
          );
        });
      return;
    }

    const docFile = documentFiles.find((f) => f.id === fileId && f.ownerId === user.uid);
    if (docFile?.documentId) {
      if (trimmed === docFile.name) return;
      void updateUserDocumentFields(user.uid, docFile.documentId, {
        title: trimmed,
        updatedAt: new Date().toISOString(),
      })
        .then(() => {
          pushToast('Renamed', `Updated document title to "${trimmed}".`, 'success');
        })
        .catch((err) => {
          pushToast(
            'Rename failed',
            formatFirestoreUiError(err, 'Unable to rename document.'),
            'error'
          );
        });
    }
  };

  const executeDeleteSingleCloudFile = async (file: FileItem): Promise<boolean> => {
    if (!user.uid || deletingIdsRef.current.has(file.id)) return false;

    deletingIdsRef.current.add(file.id);
    setDeletingFileIds(new Set(deletingIdsRef.current));

    try {
      await deleteUserCloudFile(file, user.uid);
      setPreviewFile((prev) => (prev?.id === file.id ? null : prev));
      recordCloudActivity('deleted_permanently', file.name, 'file');
      return true;
    } catch (err) {
      const message = formatFirestoreUiError(
        err,
        'Unable to delete this file from Firebase.',
        'delete'
      );
      setCloudFilesError(message);
      pushToast('Delete failed', message, 'error');
      return false;
    } finally {
      deletingIdsRef.current.delete(file.id);
      setDeletingFileIds(new Set(deletingIdsRef.current));
    }
  };

  const requestTrashFile = (file: FileItem) => {
    if (file.ownerId !== user.uid) {
      pushToast('Access denied', 'You do not own this file.', 'error');
      return;
    }

    if (file.kind !== 'document') {
      if (deletingIdsRef.current.has(file.id)) return;
      setConfirmState({
        open: true,
        title: 'Delete file permanently?',
        message: `"${file.name}" will be permanently deleted from Firebase Storage and removed from your My Files list. This action cannot be undone.`,
        confirmLabel: 'Delete',
        onConfirm: () => {
          void executeDeleteSingleCloudFile(file).then((ok) => {
            if (ok) {
              pushToast('File deleted', file.name, 'info');
            }
          });
        },
      });
      return;
    }

    const docId = file.documentId;
    if (!docId) return;

    setConfirmState({
      open: true,
      title: 'Move document to Recycle Bin?',
      message: `"${file.name}" will be moved to the Recycle Bin. You can restore it anytime, and it continues counting toward your quota until permanently deleted.`,
      confirmLabel: 'Move to Bin',
      onConfirm: () => {
        const now = new Date().toISOString();
        void updateUserDocumentFields(user.uid, docId, {
          isTrashed: true,
          trashedAt: now,
          updatedAt: now,
        })
          .then(() => {
            recordCloudActivity('moved_to_bin', file.name, 'document');
            pushToast('Moved to Recycle Bin', file.name, 'info');
          })
          .catch((err) => {
            pushToast(
              'Action failed',
              formatFirestoreUiError(err, 'Unable to move document to Recycle Bin.'),
              'error'
            );
          });
      },
    });
  };

  const handleTrashDocumentById = (documentId: string) => {
    const targetDoc = documentsRef.current.find(
      (d) => d.id === documentId && d.ownerId === user.uid
    );
    if (!targetDoc) return;
    setConfirmState({
      open: true,
      title: 'Move document to Recycle Bin?',
      message: `"${targetDoc.title}" will be moved to the Recycle Bin. You can restore it later from Recycle Bin.`,
      confirmLabel: 'Move to Bin',
      onConfirm: () => {
        const now = new Date().toISOString();
        void updateUserDocumentFields(user.uid, documentId, {
          isTrashed: true,
          trashedAt: now,
          updatedAt: now,
        })
          .then(() => {
            recordCloudActivity('moved_to_bin', targetDoc.title, 'document');
            navigateTo('/files');
            pushToast('Document moved to Recycle Bin', targetDoc.title, 'info');
          })
          .catch((err) => {
            pushToast(
              'Action failed',
              formatFirestoreUiError(err, 'Unable to move document to Recycle Bin.'),
              'error'
            );
          });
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
        void updateUserFolder(user.uid, folder.id, {
          isTrashed: true,
          trashedAt: now,
          updatedAt: now,
        })
          .then(() => {
            recordCloudActivity('moved_to_bin', folder.name, 'folder');
            if (currentFolderId === folder.id) {
              setCurrentFolderId(folder.parentId);
            }
            pushToast('Folder moved to Recycle Bin', folder.name, 'info');
          })
          .catch((err) => {
            pushToast(
              'Action failed',
              formatFirestoreUiError(err, 'Unable to move folder to Recycle Bin.'),
              'error'
            );
          });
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
        void updateUserNote(user.uid, note.id, {
          isTrashed: true,
          trashedAt: now,
          updatedAt: now,
        })
          .then(() => {
            recordCloudActivity('moved_to_bin', note.title, 'note');
            pushToast('Note moved to Recycle Bin', note.title, 'info');
          })
          .catch((err) => {
            pushToast(
              'Action failed',
              formatFirestoreUiError(err, 'Unable to move note to Recycle Bin.'),
              'error'
            );
          });
      },
    });
  };

  const handleRestoreFolder = (folderId: string) => {
    const target = foldersRef.current.find((f) => f.id === folderId && f.ownerId === user.uid);
    if (!target) return;
    void updateUserFolder(user.uid, folderId, {
      isTrashed: false,
      trashedAt: null,
      updatedAt: new Date().toISOString(),
    })
      .then(() => {
        recordCloudActivity('restored', target.name, 'folder');
        pushToast('Folder restored', target.name, 'success');
      })
      .catch((err) => {
        pushToast(
          'Restore failed',
          formatFirestoreUiError(err, 'Unable to restore folder.'),
          'error'
        );
      });
  };

  const handleRestoreFile = (fileId: string) => {
    const target = documentFiles.find((f) => f.id === fileId && f.ownerId === user.uid);
    if (!target?.documentId) return;
    void updateUserDocumentFields(user.uid, target.documentId, {
      isTrashed: false,
      trashedAt: null,
      updatedAt: new Date().toISOString(),
    })
      .then(() => {
        recordCloudActivity('restored', target.name, 'document');
        pushToast('Restored', target.name, 'success');
      })
      .catch((err) => {
        pushToast(
          'Restore failed',
          formatFirestoreUiError(err, 'Unable to restore document.'),
          'error'
        );
      });
  };

  const handleRestoreNote = (noteId: string) => {
    const target = notesRef.current.find((n) => n.id === noteId && n.ownerId === user.uid);
    if (!target) return;
    void updateUserNote(user.uid, noteId, {
      isTrashed: false,
      trashedAt: null,
      updatedAt: new Date().toISOString(),
    })
      .then(() => {
        recordCloudActivity('restored', target.title, 'note');
        pushToast('Note restored', target.title, 'success');
      })
      .catch((err) => {
        pushToast(
          'Restore failed',
          formatFirestoreUiError(err, 'Unable to restore note.'),
          'error'
        );
      });
  };

  const cleanupDeletedDocumentMedia = useCallback(
    async (deletedDocs: DocumentRecord[]) => {
      if (!user.uid || deletedDocs.length === 0) return;
      const deletedDocIdSet = new Set(deletedDocs.map((d) => d.id));
      const remainingDocs = documentsRef.current.filter((d) => !deletedDocIdSet.has(d.id));
      const stillReferencedAssets = collectReferencedAssetIds(remainingDocs, cloudFiles);
      const stillReferencedPaths = collectReferencedStoragePaths(remainingDocs);

      for (const d of deletedDocs) {
        for (const block of d.blocks) {
          if (block.type === 'image') {
            if (block.assetId && !stillReferencedAssets.has(block.assetId)) {
              void deleteMediaBlob(user.uid, block.assetId);
            }
            if (block.storagePath && !stillReferencedPaths.has(block.storagePath)) {
              await deleteUserStorageObjectIfOwned(user.uid, block.storagePath).catch(() => undefined);
            }
          }
        }
      }
    },
    [user.uid, cloudFiles]
  );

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
        void (async () => {
          try {
            if (kind === 'file') {
              const targetFile = documentFiles.find((f) => f.id === id && f.ownerId === user.uid);
              const docId = targetFile?.documentId || id;
              const targetDoc = documentsRef.current.find(
                (d) => d.id === docId && d.ownerId === user.uid
              );
              if (!targetDoc) {
                pushToast('Delete failed', 'Document not found or unauthorized.', 'error');
                return;
              }
              await deleteUserDocumentForever(user.uid, docId);
              await cleanupDeletedDocumentMedia([targetDoc]);
              recordCloudActivity('deleted_permanently', name, 'document');
              pushToast('Permanently deleted', name, 'info');
              return;
            }

            if (kind === 'folder') {
              await deleteUserFolderForever(user.uid, id);
              recordCloudActivity('deleted_permanently', name, 'folder');
              pushToast('Permanently deleted', name, 'info');
              return;
            }

            await deleteUserNoteForever(user.uid, id);
            recordCloudActivity('deleted_permanently', name, 'note');
            pushToast('Permanently deleted', name, 'info');
          } catch (err) {
            pushToast(
              'Delete failed',
              formatFirestoreUiError(err, 'Unable to delete item from Cloud Firestore.', 'delete'),
              'error'
            );
          }
        })();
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
        void (async () => {
          const trashedFolders = foldersRef.current.filter((f) => f.isTrashed && f.ownerId === user.uid);
          const trashedDocs = documentsRef.current.filter((d) => d.isTrashed && d.ownerId === user.uid);
          const trashedNotes = notesRef.current.filter((n) => n.isTrashed && n.ownerId === user.uid);

          try {
            await Promise.all([
              ...trashedFolders.map((f) => deleteUserFolderForever(user.uid, f.id)),
              ...trashedNotes.map((n) => deleteUserNoteForever(user.uid, n.id)),
              batchDeleteUserDocumentsForever(
                user.uid,
                trashedDocs.map((d) => d.id)
              ),
            ]);
            await cleanupDeletedDocumentMedia(trashedDocs);
            pushToast('Recycle Bin emptied', undefined, 'success');
          } catch (err) {
            pushToast(
              'Empty Recycle Bin failed',
              formatFirestoreUiError(err, 'Unable to delete some items.', 'delete'),
              'error'
            );
          }
        })();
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
      const targetDoc = documentsRef.current.find(
        (d) => d.id === file.documentId && d.ownerId === user.uid
      );
      if (!targetDoc) {
        return { ok: false, reason: `Document data missing for "${file.name}".` };
      }
      const md = exportDocumentAsMarkdown(targetDoc);
      const safeName = `${targetDoc.title.replace(/[^a-z0-9-_ ]/gi, '').trim() || 'document'}.md`;
      triggerBlobDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), safeName);
      return { ok: true };
    }

    if (downloadingIdsRef.current.has(file.id)) {
      return { ok: false, reason: `Download already in progress for "${file.name}".` };
    }

    downloadingIdsRef.current.add(file.id);
    setDownloadingFileIds(new Set(downloadingIdsRef.current));

    try {
      await downloadUserCloudFile(file, user.uid);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        reason:
          err instanceof Error
            ? err.message
            : `Unable to download "${file.name}" from Firebase Storage.`,
      };
    } finally {
      downloadingIdsRef.current.delete(file.id);
      setDownloadingFileIds(new Set(downloadingIdsRef.current));
    }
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

  const confirmBulkMoveFiles = async (destinationFolderId: string | null) => {
    if (!moveTargetFileIds || moveTargetFileIds.length === 0) return;
    const selectedIds = Array.from(new Set(moveTargetFileIds));
    setMoveTargetFileIds(null);

    if (
      destinationFolderId !== null &&
      !foldersRef.current.some(
        (f) => f.id === destinationFolderId && f.ownerId === user.uid && !f.isTrashed
      )
    ) {
      pushToast('Move failed', 'Selected destination folder is invalid.', 'error');
      return;
    }

    const cloudTargets = cloudFiles.filter(
      (f) => selectedIds.includes(f.id) && f.ownerId === user.uid
    );
    const docTargets = documentFiles.filter(
      (f) => selectedIds.includes(f.id) && f.ownerId === user.uid && !f.isTrashed && f.documentId
    );

    let movedCount = 0;
    let rejectedCount = 0;
    let firstError: string | undefined;

    if (docTargets.length > 0) {
      const now = new Date().toISOString();
      try {
        await batchUpdateUserDocuments(
          user.uid,
          docTargets.map((item) => ({
            documentId: item.documentId as string,
            patch: { folderId: destinationFolderId, updatedAt: now },
          }))
        );
        movedCount += docTargets.length;
      } catch (err) {
        rejectedCount += docTargets.length;
        firstError = formatFirestoreUiError(err, 'Unable to move documents.');
      }
    }

    if (cloudTargets.length > 0) {
      const settled = await Promise.allSettled(
        cloudTargets.map((file) =>
          updateUserCloudFileMetadata(user.uid, file.id, { folderId: destinationFolderId })
        )
      );
      for (const item of settled) {
        if (item.status === 'fulfilled') {
          movedCount += 1;
        } else {
          rejectedCount += 1;
          if (!firstError) {
            firstError = formatFirestoreUiError(item.reason, 'Unable to move cloud file.');
          }
        }
      }
    }

    if (movedCount === 0) {
      pushToast('Move failed', firstError || 'Could not move selected items.', 'error');
      return;
    }

    recordCloudActivity(
      'moved',
      `${movedCount} ${movedCount === 1 ? 'item' : 'items'}`,
      'file'
    );

    if (rejectedCount > 0) {
      pushToast(
        `Moved ${movedCount} items`,
        `${rejectedCount} items could not be moved.`,
        'warning'
      );
    } else {
      pushToast(
        `Moved ${movedCount} ${movedCount === 1 ? 'item' : 'items'}`,
        undefined,
        'success'
      );
    }
  };

  const handleBulkTrashFiles = (fileIds: string[]) => {
    const docItems = documentFiles.filter(
      (f) => fileIds.includes(f.id) && f.ownerId === user.uid && !f.isTrashed && f.documentId
    );
    if (docItems.length === 0) return;

    const count = docItems.length;
    setConfirmState({
      open: true,
      title: `Move ${count} ${count === 1 ? 'document' : 'documents'} to Recycle Bin?`,
      message: `${count} selected ${count === 1 ? 'document' : 'documents'} will be moved to the Recycle Bin. You can restore them later; storage remains counted until permanently deleted.`,
      confirmLabel: 'Move to Bin',
      onConfirm: () => {
        const now = new Date().toISOString();
        void batchUpdateUserDocuments(
          user.uid,
          docItems.map((item) => ({
            documentId: item.documentId as string,
            patch: { isTrashed: true, trashedAt: now, updatedAt: now },
          }))
        )
          .then(() => {
            recordCloudActivity(
              'moved_to_bin',
              `${count} ${count === 1 ? 'document' : 'documents'}`,
              'document'
            );
            pushToast(
              `Moved ${count} ${count === 1 ? 'document' : 'documents'} to Recycle Bin`,
              undefined,
              'info'
            );
          })
          .catch((err) => {
            pushToast(
              'Action failed',
              formatFirestoreUiError(err, 'Unable to move documents to Recycle Bin.'),
              'error'
            );
          });
      },
    });
  };

  const handleBulkDeleteFilesForever = (fileIds: string[]) => {
    const uniqueIds = Array.from(new Set(fileIds));
    if (uniqueIds.length === 0) return;

    const count = uniqueIds.length;
    setConfirmState({
      open: true,
      title: `Permanently delete ${count} ${count === 1 ? 'item' : 'items'}?`,
      message: `This will permanently delete ${count} selected ${count === 1 ? 'item' : 'items'} from your cloud storage and immediately free their quota. This action cannot be undone.`,
      confirmLabel: 'Delete Forever',
      onConfirm: () => {
        void (async () => {
          const cloudTargets = cloudFiles.filter(
            (f) => uniqueIds.includes(f.id) && f.ownerId === user.uid
          );
          const docItems = documentFiles.filter(
            (f) => uniqueIds.includes(f.id) && f.ownerId === user.uid && f.documentId
          );

          let deletedCount = 0;
          let failedCount = 0;

          if (docItems.length > 0) {
            const docIds = docItems.map((f) => f.documentId as string);
            const targetDocs = documentsRef.current.filter((d) => docIds.includes(d.id));
            try {
              await batchDeleteUserDocumentsForever(user.uid, docIds);
              await cleanupDeletedDocumentMedia(targetDocs);
              deletedCount += docIds.length;
            } catch {
              failedCount += docIds.length;
            }
          }

          for (const cloudFile of cloudTargets) {
            const ok = await executeDeleteSingleCloudFile(cloudFile);
            if (ok) {
              deletedCount += 1;
            } else {
              failedCount += 1;
            }
          }

          if (deletedCount === 0) {
            pushToast('Delete failed', 'No selected files could be deleted.', 'error');
          } else if (failedCount > 0) {
            pushToast(
              `Deleted ${deletedCount} items`,
              `${failedCount} ${failedCount === 1 ? 'item' : 'items'} could not be deleted.`,
              'warning'
            );
          } else {
            pushToast(
              `Permanently deleted ${deletedCount} ${deletedCount === 1 ? 'item' : 'items'}`,
              'Storage quota updated.',
              'info'
            );
          }
        })();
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
        setShares((prev) =>
          prev.map((s) => (s.id === shareId ? { ...s, revoked: true } : s))
        );
        pushToast('Share revoked', target?.resourceName, 'info');
      },
    });
  };

  const saveOnboardingAndProfile = useCallback(
    async (
      payload: OnboardingSubmissionPayload | ProfileUpdatePayload
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!isAuthenticated || !firebaseUser || activeSessionUidRef.current !== firebaseUser.uid) {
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
      const existingProfile = accountProfileRef.current;

      try {
        if (firebaseUser.displayName !== nameRes.value) {
          await updateUserDisplayName(nameRes.value);
        }

        let hasCustomAvatar = Boolean(existingProfile?.hasCustomAvatar);
        let customAvatarUrlNext = existingProfile?.customAvatarUrl;
        let customAvatarStoragePathNext = existingProfile?.customAvatarStoragePath;

        if (payload.avatarFile) {
          const uploadedAvatar = await uploadUserProfileAvatar(uid, payload.avatarFile);
          await saveMediaBlob(uid, PROFILE_AVATAR_ASSET_ID, payload.avatarFile, {
            name: payload.avatarFile.name,
            mimeType: payload.avatarFile.type,
            sizeBytes: payload.avatarFile.size,
          });
          if (
            customAvatarStoragePathNext &&
            customAvatarStoragePathNext !== uploadedAvatar.storagePath
          ) {
            void deleteUserStorageObjectIfOwned(uid, customAvatarStoragePathNext).catch(
              () => undefined
            );
          }
          hasCustomAvatar = true;
          customAvatarUrlNext = uploadedAvatar.downloadURL;
          customAvatarStoragePathNext = uploadedAvatar.storagePath;
          setAvatarVersion((v) => v + 1);
        } else if (payload.removeCustomAvatar) {
          if (customAvatarStoragePathNext) {
            void deleteUserStorageObjectIfOwned(uid, customAvatarStoragePathNext).catch(
              () => undefined
            );
          }
          await deleteMediaBlob(uid, PROFILE_AVATAR_ASSET_ID);
          hasCustomAvatar = false;
          customAvatarUrlNext = undefined;
          customAvatarStoragePathNext = undefined;
          setAvatarVersion((v) => v + 1);
        }

        const now = new Date().toISOString();
        const nextProfile: AccountOnboardingProfile = {
          ownerId: uid,
          onboardingCompleted: true,
          completedAt: existingProfile?.completedAt || now,
          fullName: nameRes.value,
          dateOfBirth: dobRes.value,
          hasCustomAvatar,
          ...(customAvatarUrlNext ? { customAvatarUrl: customAvatarUrlNext } : {}),
          ...(customAvatarStoragePathNext
            ? { customAvatarStoragePath: customAvatarStoragePathNext }
            : {}),
          userCategory: catRes.value,
          occupation: occRes.value,
          occupationCustom: occRes.custom,
          primaryUses: usesRes.values,
          primaryUseCustom: usesRes.custom,
          updatedAt: now,
        };

        await saveUserAccountProfile(uid, nextProfile);
        setAccountProfile(nextProfile);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: formatFirestoreUiError(
            err,
            'Unable to save your profile to Cloud Firestore. Please try again.'
          ),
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
        pushToast('Profile updated', 'Your personal details have been saved to Cloud Firestore.', 'success');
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
      setSessionUid(null);
      setAccountProfile(null);
      setProfileResolved(false);
      setFolders([]);
      setNotes([]);
      setDocuments([]);
      setActivityLogs([]);
      setCloudFiles([]);
      setCloudFilesError(null);
      setCloudWorkspaceError(null);
      setCloudFilesLoading(false);
      setUploadModalOpen(false);
      setUploadModalInitialFile(null);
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

  // 3. Wait until per-UID Cloud Firestore profile & migration check have resolved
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
          <span>Syncing your cloud workspace...</span>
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

  const syncIssueMessage =
    cloudWorkspaceError ||
    migrationState.error ||
    (migrationState.status === 'partial' ? migrationState.warnings[0] || null : null);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        onTriggerUpload={() => openUploadModal(null)}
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
          {syncIssueMessage && (
            <div
              role="alert"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">{syncIssueMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => void handleRetryMigration()}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry Cloud Sync</span>
              </button>
            </div>
          )}

          {activeView === 'dashboard' && (
            <DashboardView
              user={user}
              files={allFiles}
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
              onTriggerUpload={() => openUploadModal(null)}
              onTriggerNewFolder={() => setNewFolderModalOpen(true)}
              onTriggerNewNote={() => void handleCreateNote()}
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
                files={allFiles}
                documents={documents}
                currentFolderId={currentFolderId}
                onSelectFolder={setCurrentFolderId}
                searchQuery={searchQuery}
                onOpenFilePreview={setPreviewFile}
                onOpenDocument={handleOpenDocument}
                onCreateDocument={(folderId) => void handleCreateDocument(folderId)}
                onToggleFileFavorite={handleToggleFileFavorite}
                onToggleFolderFavorite={handleToggleFolderFavorite}
                onTrashFile={requestTrashFile}
                onTrashFolder={requestTrashFolder}
                onRenameFile={handleRenameFile}
                onCreateFolder={(name, parentId) => void handleCreateFolder(name, parentId)}
                onOpenUploadModal={openUploadModal}
                isLoadingFiles={cloudFilesLoading}
                filesError={cloudFilesError}
                downloadingFileIds={downloadingFileIds}
                deletingFileIds={deletingFileIds}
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
              onCreateNote={() => void handleCreateNote()}
              onUpdateNote={handleUpdateNote}
              onToggleFavorite={handleToggleNoteFavorite}
              onTrashNote={requestTrashNote}
              searchQuery={searchQuery}
            />
          )}

          {activeView === 'photos' && (
            <PhotosView
              uid={user.uid}
              files={allFiles}
              searchQuery={searchQuery}
              onToggleFavorite={handleToggleFileFavorite}
              onTriggerUpload={() => openUploadModal(null)}
            />
          )}

          {activeView === 'favorites' && (
            <FavoritesView
              folders={folders}
              files={allFiles}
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
              files={documentFiles}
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

      <UploadFileModal
        open={uploadModalOpen}
        isAuthenticated={isAuthenticated}
        folders={folders}
        initialFolderId={currentFolderId}
        initialFile={uploadModalInitialFile}
        quotaBytes={user.quotaBytes}
        currentUsedBytes={totalUsedBytes}
        onClose={() => {
          setUploadModalOpen(false);
          setUploadModalInitialFile(null);
        }}
        onUploadFile={handleUploadCloudFile}
      />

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
            void handleCreateFolder(trimmed, currentFolderId);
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
              className={`mt-1.5 h-10 px-3 ${STOREBET_FIELD_CLASS}`}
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
        onConfirm={(destinationId) => {
          void confirmBulkMoveFiles(destinationId);
        }}
      />

      <FilePreviewModal
        uid={user.uid}
        file={previewFile}
        isDownloading={Boolean(previewFile && downloadingFileIds.has(previewFile.id))}
        isDeleting={Boolean(previewFile && deletingFileIds.has(previewFile.id))}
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
    <ErrorBoundary>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  );
}
