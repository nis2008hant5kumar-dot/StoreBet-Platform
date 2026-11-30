import React from 'react';
import { Folder, FileText, Star } from 'lucide-react';
import type { FileItem, FolderItem, NoteItem } from '../../types/storebet';
import { formatBytes, formatShortDate } from '../../utils/formatters';
import { FileIconBadge } from '../common/FileIconBadge';

interface FavoritesViewProps {
  folders: FolderItem[];
  files: FileItem[];
  notes: NoteItem[];
  searchQuery: string;
  onOpenFolder: (folderId: string) => void;
  onOpenFile: (file: FileItem) => void;
  onOpenNote: (noteId: string) => void;
  onToggleFolderFavorite: (folderId: string) => void;
  onToggleFileFavorite: (fileId: string) => void;
  onToggleNoteFavorite: (noteId: string) => void;
}

export const FavoritesView: React.FC<FavoritesViewProps> = ({
  folders,
  files,
  notes,
  searchQuery,
  onOpenFolder,
  onOpenFile,
  onOpenNote,
  onToggleFolderFavorite,
  onToggleFileFavorite,
  onToggleNoteFavorite,
}) => {
  const query = searchQuery.trim().toLowerCase();

  const favFolders = folders.filter(
    (f) => !f.isTrashed && f.isFavorite && (!query || f.name.toLowerCase().includes(query))
  );
  const favFiles = files.filter(
    (f) => !f.isTrashed && f.isFavorite && (!query || f.name.toLowerCase().includes(query))
  );
  const favNotes = notes.filter(
    (n) => !n.isTrashed && n.isFavorite && (!query || n.title.toLowerCase().includes(query))
  );

  const totalCount = favFolders.length + favFiles.length + favNotes.length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
          Starred Items
        </h2>
        <p className="mt-1 text-sm text-slate-500 tabular-nums dark:text-slate-400">
          {totalCount} pinned {totalCount === 1 ? 'item' : 'items'} across folders, files, and notes
        </p>
      </div>

      {totalCount === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <Star className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            No favorites yet
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Star important folders, files, or notes to keep them pinned here for quick access.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {favFolders.map((folder) => (
            <div
              key={folder.id}
              className="flex items-center justify-between gap-4 px-6 py-3.5 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
            >
              <button
                type="button"
                onClick={() => onOpenFolder(folder.id)}
                className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                  <Folder className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {folder.name}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    Folder · Updated {formatShortDate(folder.updatedAt)}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onToggleFolderFavorite(folder.id)}
                aria-label={`Remove ${folder.name} from favorites`}
                className="rounded-lg p-2 text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Star className="h-4 w-4 fill-amber-400" />
              </button>
            </div>
          ))}

          {favFiles.map((file) => (
            <div
              key={file.id}
              className="flex items-center justify-between gap-4 px-6 py-3.5 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
            >
              <button
                type="button"
                onClick={() => onOpenFile(file)}
                className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
              >
                <FileIconBadge category={file.category} kind={file.kind} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {file.name}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {file.kind === 'document' ? 'StoreBet Doc' : 'File'} · {formatBytes(file.sizeBytes)} · {formatShortDate(file.updatedAt)}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onToggleFileFavorite(file.id)}
                aria-label={`Remove ${file.name} from favorites`}
                className="rounded-lg p-2 text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Star className="h-4 w-4 fill-amber-400" />
              </button>
            </div>
          ))}

          {favNotes.map((note) => (
            <div
              key={note.id}
              className="flex items-center justify-between gap-4 px-6 py-3.5 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
            >
              <button
                type="button"
                onClick={() => onOpenNote(note.id)}
                className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {note.title}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    Note · {note.tags.join(' · ')} · {formatShortDate(note.updatedAt)}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onToggleNoteFavorite(note.id)}
                aria-label={`Remove ${note.title} from favorites`}
                className="rounded-lg p-2 text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Star className="h-4 w-4 fill-amber-400" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
