import React from 'react';
import { Folder, RotateCcw, Trash2 } from 'lucide-react';
import type { FileItem, FolderItem, NoteItem } from '../../types/storebet';
import { formatBytes, formatShortDate } from '../../utils/formatters';
import { FileIconBadge } from '../common/FileIconBadge';

interface TrashViewProps {
  folders: FolderItem[];
  files: FileItem[];
  notes: NoteItem[];
  onRestoreFolder: (folderId: string) => void;
  onRestoreFile: (fileId: string) => void;
  onRestoreNote: (noteId: string) => void;
  onDeleteForever: (kind: 'folder' | 'file' | 'note', id: string, name: string) => void;
  onEmptyTrash: () => void;
}

export const TrashView: React.FC<TrashViewProps> = ({
  folders,
  files,
  notes,
  onRestoreFolder,
  onRestoreFile,
  onRestoreNote,
  onDeleteForever,
  onEmptyTrash,
}) => {
  const trashedFolders = folders.filter((f) => f.isTrashed);
  const trashedFiles = files.filter((f) => f.isTrashed);
  const trashedNotes = notes.filter((n) => n.isTrashed);

  const totalCount = trashedFolders.length + trashedFiles.length + trashedNotes.length;
  const trashedBytes = trashedFiles.reduce(
    (acc, f) => acc + (Number.isFinite(f.sizeBytes) && f.sizeBytes > 0 ? f.sizeBytes : 0),
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Recycle Bin
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {trashedBytes > 0
              ? `Deleted files currently use ${formatBytes(trashedBytes)} of your quota. Permanently delete items or empty the bin to reclaim space.`
              : 'Restore deleted items or permanently remove them from your workspace.'}
          </p>
        </div>

        {totalCount > 0 && (
          <button
            type="button"
            onClick={onEmptyTrash}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Empty Recycle Bin</span>
          </button>
        )}
      </div>

      {totalCount === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <Trash2 className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Recycle Bin is empty
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Deleted folders, files, and notes appear here before permanent removal.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {trashedFolders.map((folder) => (
            <div
              key={folder.id}
              className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  <Folder className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {folder.name}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    Folder · Deleted{' '}
                    {folder.trashedAt ? formatShortDate(folder.trashedAt) : 'recently'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRestoreFolder(folder.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Restore</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteForever('folder', folder.id, folder.name)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))}

          {trashedFiles.map((file) => (
            <div
              key={file.id}
              className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <FileIconBadge category={file.category} kind={file.kind} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {file.name}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {file.kind === 'document' ? 'StoreBet Doc' : 'File'} · {formatBytes(file.sizeBytes)} · Deleted{' '}
                    {file.trashedAt ? formatShortDate(file.trashedAt) : 'recently'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRestoreFile(file.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Restore</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteForever('file', file.id, file.name)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))}

          {trashedNotes.map((note) => (
            <div
              key={note.id}
              className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                  {note.title}
                </p>
                <p className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  Note · Deleted{' '}
                  {note.trashedAt ? formatShortDate(note.trashedAt) : 'recently'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRestoreNote(note.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Restore</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteForever('note', note.id, note.title)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
