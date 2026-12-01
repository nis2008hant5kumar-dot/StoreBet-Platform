import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownUp,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FilePenLine,
  Folder,
  FolderInput,
  FolderPlus,
  Grid,
  List,
  Loader2,
  Pencil,
  Plus,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  DocumentRecord,
  FileItem,
  FolderItem,
  SortDirection,
  SortField,
  ViewMode,
} from '../../types/storebet';
import {
  formatBytes,
  formatShortDate,
  getCategoryLabel,
} from '../../utils/formatters';
import { documentMatchesSearch } from '../../utils/workspaceOperations';
import { STOREBET_FIELD_CLASS } from '../../utils/inputStyles';
import { FileIconBadge } from '../common/FileIconBadge';

interface FilesViewProps {
  folders: FolderItem[];
  files: FileItem[];
  documents: DocumentRecord[];
  currentFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
  searchQuery: string;
  onOpenFilePreview: (file: FileItem) => void;
  onOpenDocument: (documentId: string) => void;
  onCreateDocument: (folderId: string | null) => void;
  onToggleFileFavorite: (fileId: string) => void;
  onToggleFolderFavorite: (folderId: string) => void;
  onTrashFile: (file: FileItem) => void;
  onTrashFolder: (folder: FolderItem) => void;
  onRenameFile: (fileId: string, newName: string) => void;
  onCreateFolder: (name: string, parentId: string | null) => void;
  onOpenUploadModal: (initialFile?: File | null) => void;
  isLoadingFiles?: boolean;
  filesError?: string | null;
  downloadingFileIds?: Set<string>;
  deletingFileIds?: Set<string>;
  onBulkMoveFiles: (fileIds: string[]) => void;
  onBulkDownloadFiles: (fileIds: string[]) => void;
  onBulkTrashFiles: (fileIds: string[]) => void;
  onBulkDeleteFilesForever: (fileIds: string[]) => void;
  onDownloadSingleFile: (file: FileItem) => void;
}

export const FilesView: React.FC<FilesViewProps> = ({
  folders,
  files,
  documents,
  currentFolderId,
  onSelectFolder,
  searchQuery,
  onOpenFilePreview,
  onOpenDocument,
  onCreateDocument,
  onToggleFileFavorite,
  onToggleFolderFavorite,
  onTrashFile,
  onTrashFolder,
  onRenameFile,
  onCreateFolder,
  onOpenUploadModal,
  isLoadingFiles = false,
  filesError = null,
  downloadingFileIds,
  deletingFileIds,
  onBulkMoveFiles,
  onBulkDownloadFiles,
  onBulkTrashFiles,
  onBulkDeleteFilesForever,
  onDownloadSingleFile,
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [sortField, setSortField] = useState<SortField>('updatedAt');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [isDragging, setIsDragging] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());

  const newMenuRef = useRef<HTMLDivElement>(null);
  const selectAllToolbarRef = useRef<HTMLInputElement>(null);
  const selectAllHeaderRef = useRef<HTMLInputElement>(null);

  const query = searchQuery.trim().toLowerCase();

  // Close "+ New" dropdown on Escape or outside click
  useEffect(() => {
    if (!newMenuOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNewMenuOpen(false);
    };
    const handleClick = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handleClick);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handleClick);
    };
  }, [newMenuOpen]);

  const docById = useMemo(() => {
    const map = new Map<string, DocumentRecord>();
    for (const d of documents) map.set(d.id, d);
    return map;
  }, [documents]);

  // Build breadcrumb path
  const breadcrumbs = useMemo(() => {
    const chain: FolderItem[] = [];
    let cursor = currentFolderId;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const found = folders.find((f) => f.id === cursor && !f.isTrashed);
      if (!found) break;
      chain.unshift(found);
      cursor = found.parentId;
    }
    return chain;
  }, [currentFolderId, folders]);

  const activeFolderIds = useMemo(
    () => new Set(folders.filter((f) => !f.isTrashed).map((f) => f.id)),
    [folders]
  );

  const visibleFolders = useMemo(() => {
    return folders
      .filter((f) => !f.isTrashed)
      .filter((f) => (query ? f.name.toLowerCase().includes(query) : f.parentId === currentFolderId))
      .sort((a, b) =>
        sortDirection === 'asc'
          ? a.name.localeCompare(b.name)
          : b.name.localeCompare(a.name)
      );
  }, [folders, currentFolderId, query, sortDirection]);

  const visibleFiles = useMemo(() => {
    return files
      .filter((f) => !f.isTrashed)
      .filter((f) => {
        if (!query) {
          if (currentFolderId === null) {
            return f.folderId === null || !activeFolderIds.has(f.folderId);
          }
          return f.folderId === currentFolderId;
        }
        if (f.name.toLowerCase().includes(query)) return true;
        if (f.kind === 'document' && f.documentId) {
          const doc = docById.get(f.documentId);
          return doc ? documentMatchesSearch(doc, query) : false;
        }
        return false;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortField === 'name') {
          cmp = a.name.localeCompare(b.name);
        } else if (sortField === 'sizeBytes') {
          cmp = a.sizeBytes - b.sizeBytes;
        } else if (sortField === 'category') {
          cmp = getCategoryLabel(a.category, a.kind).localeCompare(
            getCategoryLabel(b.category, b.kind)
          );
        } else {
          cmp = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
        }
        return sortDirection === 'asc' ? cmp : -cmp;
      });
  }, [files, docById, activeFolderIds, currentFolderId, query, sortField, sortDirection]);

  // Clear selection when changing folder
  useEffect(() => {
    setSelectedFileIds(new Set());
  }, [currentFolderId]);

  // Prune IDs that are no longer visible
  useEffect(() => {
    const visibleSet = new Set(visibleFiles.map((f) => f.id));
    setSelectedFileIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleSet.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [visibleFiles]);

  const allVisibleSelected =
    visibleFiles.length > 0 && visibleFiles.every((f) => selectedFileIds.has(f.id));
  const someVisibleSelected =
    visibleFiles.some((f) => selectedFileIds.has(f.id)) && !allVisibleSelected;

  useEffect(() => {
    if (selectAllToolbarRef.current) {
      selectAllToolbarRef.current.indeterminate = someVisibleSelected;
    }
    if (selectAllHeaderRef.current) {
      selectAllHeaderRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedFileIds(new Set());
    } else {
      setSelectedFileIds(new Set(visibleFiles.map((f) => f.id)));
    }
  };

  const toggleSelectFile = (fileId: string) => {
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(fileId)) {
        next.delete(fileId);
      } else {
        next.add(fileId);
      }
      return next;
    });
  };

  const openFileOrDocument = (file: FileItem) => {
    if (file.kind === 'document' && file.documentId) {
      onOpenDocument(file.documentId);
      return;
    }
    onOpenFilePreview(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const firstFile = e.dataTransfer.files?.[0] ?? null;
    if (firstFile) {
      onOpenUploadModal(firstFile);
    }
  };

  const commitRename = (id: string) => {
    const trimmed = renameValue.trim();
    if (trimmed) {
      onRenameFile(id, trimmed);
    }
    setRenamingId(null);
    setRenameValue('');
  };

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    onCreateFolder(trimmed, currentFolderId);
    setNewFolderName('');
    setNewFolderOpen(false);
  };

  const selectedIdsArray = Array.from(selectedFileIds);

  return (
    <div
      className="space-y-5"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDrop={handleDrop}
    >
      {/* Breadcrumbs & Creation Actions */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <nav aria-label="Folder breadcrumbs" className="flex flex-wrap items-center gap-1.5 text-sm">
          <button
            type="button"
            onClick={() => onSelectFolder(null)}
            className={`rounded-md px-2 py-1 font-medium transition-colors ${
              currentFolderId === null
                ? 'text-slate-900 dark:text-slate-100'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
            }`}
          >
            My Files
          </button>
          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={crumb.id}>
                <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => onSelectFolder(crumb.id)}
                  className={`rounded-md px-2 py-1 font-medium transition-colors ${
                    isLast
                      ? 'text-slate-900 dark:text-slate-100'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Prominent "+ New" dropdown menu */}
          <div ref={newMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setNewMenuOpen((prev) => !prev)}
              aria-expanded={newMenuOpen}
              aria-haspopup="menu"
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>New</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-85" aria-hidden="true" />
            </button>

            {newMenuOpen && (
              <div
                role="menu"
                aria-label="Create or upload items"
                className="absolute right-0 z-30 mt-2 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setNewMenuOpen(false);
                    onOpenUploadModal(null);
                  }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Upload className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>Upload Files</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setNewMenuOpen(false);
                    setNewFolderOpen(true);
                  }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FolderPlus className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>New Folder</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setNewMenuOpen(false);
                    onCreateDocument(currentFolderId);
                  }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FilePenLine className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                  <span>New Document</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setNewFolderOpen((prev) => !prev)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FolderPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New Folder</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenUploadModal(null)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Upload Files</span>
          </button>
        </div>
      </div>

      {/* Inline New Folder Bar */}
      {newFolderOpen && (
        <form
          onSubmit={handleCreateFolderSubmit}
          className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4 sm:flex-row sm:items-center dark:border-blue-900/60 dark:bg-blue-950/30"
        >
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Folder name (e.g. Client Contracts)"
            autoFocus
            className={`h-10 flex-1 px-3 ${STOREBET_FIELD_CLASS}`}
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="min-h-10 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => setNewFolderOpen(false)}
              className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Drag & Drop Indicator */}
      {isDragging && (
        <div className="rounded-xl border-2 border-dashed border-blue-500 bg-blue-50/70 px-6 py-8 text-center dark:bg-blue-950/40">
          <p className="font-display text-sm font-semibold text-blue-700 dark:text-blue-300">
            Drop files to upload to StoreBet
          </p>
          <p className="mt-1 text-xs text-blue-600/80 dark:text-blue-400/80">
            Files are added directly to your personal workspace storage.
          </p>
        </div>
      )}

      {/* Inline Sync / Firebase Error Banner */}
      {filesError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{filesError}</span>
        </div>
      )}

      {/* Bulk Selection Toolbar */}
      {selectedIdsArray.length > 0 && (
        <div
          role="region"
          aria-label="Bulk selection actions"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 dark:border-blue-900/60 dark:bg-blue-950/40"
        >
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {selectedIdsArray.length}{' '}
              {selectedIdsArray.length === 1 ? 'file' : 'files'} selected
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onBulkMoveFiles(selectedIdsArray)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Move to Folder</span>
            </button>

            <button
              type="button"
              onClick={() => onBulkDownloadFiles(selectedIdsArray)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download</span>
            </button>

            {visibleFiles.some((f) => selectedFileIds.has(f.id) && f.kind === 'document') && (
              <button
                type="button"
                onClick={() => onBulkTrashFiles(selectedIdsArray)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-50 dark:border-amber-900/60 dark:bg-slate-900 dark:text-amber-400 dark:hover:bg-amber-950/40 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Move to Bin</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onBulkDeleteFilesForever(selectedIdsArray)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete Forever</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedFileIds(new Set())}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          </div>
        </div>
      )}

      {/* Sort, Select All & View Mode Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          {visibleFiles.length > 0 && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
              <input
                ref={selectAllToolbarRef}
                type="checkbox"
                checked={allVisibleSelected}
                onChange={toggleSelectAll}
                aria-label="Select all visible files"
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Select all</span>
            </label>
          )}
          <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {visibleFolders.length} {visibleFolders.length === 1 ? 'folder' : 'folders'} ·{' '}
            {visibleFiles.length} {visibleFiles.length === 1 ? 'file' : 'files'}
            {query ? ` matching "${searchQuery}"` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <label htmlFor="sort-field-select" className="sr-only">
            Sort files by
          </label>
          <select
            id="sort-field-select"
            value={sortField}
            onChange={(e) => setSortField(e.target.value as SortField)}
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:focus:border-blue-400 dark:focus:ring-blue-400/25"
          >
            <option value="updatedAt">Date modified</option>
            <option value="name">Name</option>
            <option value="sizeBytes">Size</option>
            <option value="category">File type</option>
          </select>

          <button
            type="button"
            onClick={() => setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))}
            aria-label={`Sort direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{sortDirection === 'asc' ? 'Asc' : 'Desc'}</span>
          </button>

          <div
            role="group"
            aria-label="Layout view mode"
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
          >
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-1">
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span>List</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-pressed={viewMode === 'grid'}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-1">
                <Grid className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Grid</span>
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Loading / Empty State */}
      {isLoadingFiles && visibleFolders.length === 0 && visibleFiles.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <Loader2
            className="mx-auto h-8 w-8 animate-spin text-blue-600 dark:text-blue-400"
            aria-hidden="true"
          />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Loading your files...
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Synchronizing your personal cloud workspace from Firebase.
          </p>
        </div>
      ) : visibleFolders.length === 0 && visibleFiles.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <Folder className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {query ? 'No matching items found' : 'This folder is empty'}
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {query
              ? 'Try another search term or return to My Files.'
              : 'Upload files, create a folder, or start writing a new StoreBet document.'}
          </p>
          {!query && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onOpenUploadModal(null)}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Upload Files</span>
              </button>
              <button
                type="button"
                onClick={() => onCreateDocument(currentFolderId)}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FilePenLine className="h-4 w-4" aria-hidden="true" />
                <span>New Document</span>
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'list' ? (
        /* List View */
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="w-10 py-3 pl-5 pr-2">
                  {visibleFiles.length > 0 && (
                    <input
                      ref={selectAllHeaderRef}
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAll}
                      aria-label="Select all files in table"
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                  )}
                </th>
                <th className="px-3 py-3">Name</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3 text-right">Size</th>
                <th className="px-4 py-3">Modified</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleFolders.map((folder) => (
                <tr
                  key={folder.id}
                  className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
                >
                  <td className="py-2.5 pl-5 pr-2" />
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => onSelectFolder(folder.id)}
                      className="flex items-center gap-3 font-medium text-slate-900 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                        <Folder className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="truncate">{folder.name}</span>
                    </button>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">Folder</td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-400 tabular-nums dark:text-slate-500">
                    —
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {formatShortDate(folder.updatedAt)}
                  </td>
                  <td className="px-6 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleFolderFavorite(folder.id)}
                        aria-label={`Toggle favorite for ${folder.name}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-amber-500 dark:hover:bg-slate-800"
                      >
                        <Star
                          className={`h-4 w-4 ${
                            folder.isFavorite ? 'fill-amber-400 text-amber-400' : ''
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onTrashFolder(folder)}
                        aria-label={`Move ${folder.name} to recycle bin`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {visibleFiles.map((file) => {
                const isSelected = selectedFileIds.has(file.id);
                const isDoc = file.kind === 'document';
                const isDownloading = Boolean(downloadingFileIds?.has(file.id));
                const isDeleting = Boolean(deletingFileIds?.has(file.id));
                return (
                  <tr
                    key={file.id}
                    className={`transition-colors ${
                      isSelected
                        ? 'bg-blue-50/60 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="py-2.5 pl-5 pr-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={isDeleting}
                        onChange={() => toggleSelectFile(file.id)}
                        aria-label={`Select ${file.name}`}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      {renamingId === file.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            commitRename(file.id);
                          }}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onBlur={() => commitRename(file.id)}
                            autoFocus
                            className="h-8 rounded border border-blue-500 bg-white px-2 text-sm text-slate-900 placeholder:text-slate-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-blue-400 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:ring-blue-400/25"
                          />
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openFileOrDocument(file)}
                          className="flex items-center gap-3 text-left font-medium text-slate-900 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                        >
                          <FileIconBadge category={file.category} kind={file.kind} size="sm" />
                          <span className="max-w-xs truncate">{file.name}</span>
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                      {getCategoryLabel(file.category, file.kind)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                      {formatBytes(file.sizeBytes)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {formatShortDate(file.updatedAt)}
                    </td>
                    <td className="px-6 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openFileOrDocument(file)}
                          aria-label={isDoc ? `Edit ${file.name}` : `Preview ${file.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          {isDoc ? (
                            <FilePenLine className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={isDownloading || isDeleting}
                          onClick={() => onDownloadSingleFile(file)}
                          aria-label={`Download ${file.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          {isDownloading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Download className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => {
                            setRenamingId(file.id);
                            setRenameValue(file.name);
                          }}
                          aria-label={`Rename ${file.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => onToggleFileFavorite(file.id)}
                          aria-label={`Toggle favorite for ${file.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-amber-500 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              file.isFavorite ? 'fill-amber-400 text-amber-400' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => onTrashFile(file)}
                          aria-label={isDoc ? `Move ${file.name} to recycle bin` : `Delete ${file.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-red-400"
                        >
                          {isDeleting ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* Grid View */
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleFolders.map((folder) => (
            <div
              key={folder.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700"
            >
              <button
                type="button"
                onClick={() => onSelectFolder(folder.id)}
                className="flex items-start gap-3 text-left"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                  <Folder className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {folder.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400 tabular-nums dark:text-slate-500">
                    Folder · {formatShortDate(folder.updatedAt)}
                  </p>
                </div>
              </button>

              <div className="mt-4 flex items-center justify-end gap-1 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onToggleFolderFavorite(folder.id)}
                  aria-label={`Star ${folder.name}`}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-amber-500 dark:hover:bg-slate-800"
                >
                  <Star
                    className={`h-4 w-4 ${
                      folder.isFavorite ? 'fill-amber-400 text-amber-400' : ''
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onTrashFolder(folder)}
                  aria-label={`Trash ${folder.name}`}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}

          {visibleFiles.map((file) => {
            const isSelected = selectedFileIds.has(file.id);
            const isDoc = file.kind === 'document';
            const isDownloading = Boolean(downloadingFileIds?.has(file.id));
            const isDeleting = Boolean(deletingFileIds?.has(file.id));
            return (
              <div
                key={file.id}
                className={`relative flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                  isSelected
                    ? 'border-blue-500 bg-blue-50/40 dark:border-blue-500 dark:bg-blue-950/30'
                    : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700'
                }`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    disabled={isDeleting}
                    onChange={() => toggleSelectFile(file.id)}
                    aria-label={`Select ${file.name}`}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    {getCategoryLabel(file.category, file.kind)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => openFileOrDocument(file)}
                  className="text-left"
                >
                  {file.thumbnailUrl ? (
                    <div className="mb-3 aspect-4/3 w-full overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                      <img
                        src={file.thumbnailUrl}
                        alt={file.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="mb-3 flex h-24 items-center justify-center rounded-lg bg-slate-50 dark:bg-slate-950/60">
                      <FileIconBadge category={file.category} kind={file.kind} size="lg" />
                    </div>
                  )}
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {file.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400 tabular-nums dark:text-slate-500">
                    {formatBytes(file.sizeBytes)} · {formatShortDate(file.updatedAt)}
                  </p>
                </button>

                <div className="mt-3 flex items-center justify-end gap-1 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={isDownloading || isDeleting}
                    onClick={() => onDownloadSingleFile(file)}
                    aria-label={`Download ${file.name}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800"
                  >
                    {isDownloading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => onToggleFileFavorite(file.id)}
                    aria-label={`Star ${file.name}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-amber-500 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        file.isFavorite ? 'fill-amber-400 text-amber-400' : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => onTrashFile(file)}
                    aria-label={isDoc ? `Move ${file.name} to recycle bin` : `Delete ${file.name}`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-slate-800"
                  >
                    {isDeleting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
