import React, { useMemo, useRef, useState } from 'react';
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

export default function App() {
  const { preference, resolvedTheme, setPreference, toggleTheme } = useTheme();

  const [user, setUser] = useState<UserProfile>(SAMPLE_USER);
  const [folders, setFolders] = useState<FolderItem[]>(SAMPLE_FOLDERS);
  const [files, setFiles] = useState<FileItem[]>(SAMPLE_FILES);
  const [notes, setNotes] = useState<NoteItem[]>(SAMPLE_NOTES);
  const [shares, setShares] = useState<ShareRecord[]>(SAMPLE_SHARES);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>(SAMPLE_ACTIVITY_LOGS);

  const [activeView, setActiveView] = useState<NavView>('dashboard');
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

  const globalUploadRef = useRef<HTMLInputElement>(null);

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
    setActiveView('notes');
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
        onSelectView={setActiveView}
        onTriggerUpload={() => globalUploadRef.current?.click()}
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
          onSelectView={setActiveView}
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
              onNavigate={setActiveView}
              onOpenFilePreview={setPreviewFile}
              onOpenNote={(noteId) => {
                setSelectedNoteId(noteId);
                setActiveView('notes');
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
                setActiveView('files');
              }}
              onOpenFile={setPreviewFile}
              onOpenNote={(noteId) => {
                setSelectedNoteId(noteId);
                setActiveView('notes');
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
              onUpdateDisplayName={(displayName) => {
                setUser((prev) => ({ ...prev, displayName }));
                pushToast('Profile name updated', displayName, 'success');
              }}
            />
          )}
        </main>
      </div>

      <MobileNav activeView={activeView} onSelectView={setActiveView} />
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
            setActiveView('files');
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
