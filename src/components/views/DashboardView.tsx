import React from 'react';
import {
  Upload,
  FolderPlus,
  FilePlus2,
  Star,
  Share2,
  Clock,
  ArrowRight,
  Lock,
  FileText,
} from 'lucide-react';
import type {
  ActivityLog,
  FileItem,
  FolderItem,
  MediaAssetRecord,
  NavView,
  NoteItem,
  ShareRecord,
  UserProfile,
} from '../../types/storebet';
import {
  calculateStorageBreakdown,
  formatBytes,
  formatRelativeTime,
  getCategoryLabel,
} from '../../utils/formatters';
import { FileIconBadge } from '../common/FileIconBadge';

interface DashboardViewProps {
  user: UserProfile;
  files: FileItem[];
  mediaAssets?: MediaAssetRecord[];
  folders: FolderItem[];
  notes: NoteItem[];
  shares: ShareRecord[];
  activityLogs: ActivityLog[];
  searchQuery: string;
  onNavigate: (view: NavView) => void;
  onOpenFilePreview: (file: FileItem) => void;
  onOpenNote: (noteId: string) => void;
  onToggleFileFavorite: (fileId: string) => void;
  onTriggerUpload: () => void;
  onTriggerNewFolder: () => void;
  onTriggerNewNote: () => void;
}

const ACTION_LABELS: Record<ActivityLog['action'], string> = {
  uploaded: 'Uploaded',
  created_folder: 'Created folder',
  created_document: 'Created document',
  edited_document: 'Edited document',
  edited_note: 'Edited note',
  shared: 'Shared',
  favorited: 'Starred',
  moved: 'Moved',
  moved_to_bin: 'Moved to bin',
  restored: 'Restored',
  deleted_permanently: 'Deleted permanently',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  files,
  mediaAssets = [],
  folders,
  notes,
  shares,
  activityLogs,
  searchQuery,
  onNavigate,
  onOpenFilePreview,
  onOpenNote,
  onToggleFileFavorite,
  onTriggerUpload,
  onTriggerNewFolder,
  onTriggerNewNote,
}) => {
  const query = searchQuery.trim().toLowerCase();

  const activeFiles = files.filter((f) => !f.isTrashed);
  const activeNotes = notes.filter((n) => !n.isTrashed);
  const activeFolders = folders.filter((fld) => !fld.isTrashed);
  const activeShares = shares.filter((s) => !s.revoked);

  const filteredRecentFiles = activeFiles
    .filter((f) => !query || f.name.toLowerCase().includes(query))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 5);

  const filteredRecentNotes = activeNotes
    .filter(
      (n) =>
        !query ||
        n.title.toLowerCase().includes(query) ||
        n.tags.some((t) => t.toLowerCase().includes(query))
    )
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 3);

  const favoriteFiles = activeFiles.filter((f) => f.isFavorite);
  const { trashedBytes, totalBytes, categories } = calculateStorageBreakdown(
    files,
    mediaAssets
  );
  const usedPercent =
    user.quotaBytes > 0 ? Math.min(100, (totalBytes / user.quotaBytes) * 100) : 0;
  const remainingBytes = Math.max(0, user.quotaBytes - totalBytes);

  return (
    <div className="space-y-6">
      {/* Welcome & Quick Actions */}
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Welcome back, {user.displayName.split(' ')[0]}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Personal cloud workspace · {activeFolders.length}{' '}
            {activeFolders.length === 1 ? 'folder' : 'folders'} · {activeFiles.length}{' '}
            {activeFiles.length === 1 ? 'file' : 'files'} · {activeNotes.length}{' '}
            {activeNotes.length === 1 ? 'note' : 'notes'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onTriggerUpload}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Upload File</span>
          </button>
          <button
            type="button"
            onClick={onTriggerNewFolder}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FolderPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New Folder</span>
          </button>
          <button
            type="button"
            onClick={onTriggerNewNote}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New Note</span>
          </button>
        </div>
      </section>

      {/* Storage Overview */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Storage Quota
            </h3>
            <p className="mt-0.5 text-sm text-slate-500 tabular-nums dark:text-slate-400">
              {formatBytes(totalBytes)} used of {formatBytes(user.quotaBytes)} ·{' '}
              {formatBytes(remainingBytes)} remaining
              {trashedBytes > 0 ? ` (${formatBytes(trashedBytes)} in Recycle Bin)` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>Private to your account · Recycle Bin counts toward quota until emptied</span>
          </div>
        </div>

        {/* Segmented Quota Bar */}
        <div
          className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
          role="img"
          aria-label={`Storage usage ${usedPercent.toFixed(1)}%`}
        >
          {categories.map((cat) => {
            const widthPct =
              totalBytes > 0 && user.quotaBytes > 0 ? (cat.bytes / user.quotaBytes) * 100 : 0;
            if (widthPct <= 0) return null;
            return (
              <div
                key={cat.category}
                className={`${cat.colorClass} h-full transition-all`}
                style={{ width: `${Math.max(widthPct, 0.8)}%` }}
                title={`${cat.category}: ${formatBytes(cat.bytes)}`}
              />
            );
          })}
          {trashedBytes > 0 && user.quotaBytes > 0 && (
            <div
              className="h-full bg-amber-400 transition-all dark:bg-amber-500"
              style={{ width: `${Math.max((trashedBytes / user.quotaBytes) * 100, 0.8)}%` }}
              title={`Recycle Bin: ${formatBytes(trashedBytes)}`}
            />
          )}
        </div>

        {/* 4-column Category Breakdown */}
        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-4 dark:border-slate-800">
          {categories.map((cat) => (
            <div key={cat.category} className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <span className={`h-2.5 w-2.5 rounded-xs ${cat.colorClass}`} aria-hidden="true" />
                <span>{cat.category}</span>
              </div>
              <p className="font-mono text-base font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                {formatBytes(cat.bytes)}
              </p>
              <p className="text-xs text-slate-400 tabular-nums dark:text-slate-500">
                {cat.count} {cat.count === 1 ? 'item' : 'items'}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Main Content Grid: Recent Files + Recently Edited Notes */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Files */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Files
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('files')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
            >
              <span>View all files</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {filteredRecentFiles.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <Upload className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <p className="mt-2.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                {query ? 'No files match your filter' : 'No files uploaded yet'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {query
                  ? 'Try clearing the search input or upload a new file.'
                  : 'Upload your first file to start using your personal StoreBet storage.'}
              </p>
              {!query && (
                <button
                  type="button"
                  onClick={onTriggerUpload}
                  className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Upload File</span>
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRecentFiles.map((file) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between gap-4 px-6 py-3 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
                >
                  <button
                    type="button"
                    onClick={() => onOpenFilePreview(file)}
                    className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                  >
                    <FileIconBadge category={file.category} kind={file.kind} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {file.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {getCategoryLabel(file.category, file.kind)} · {formatBytes(file.sizeBytes)} ·{' '}
                        {formatRelativeTime(file.updatedAt)}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleFileFavorite(file.id)}
                    aria-label={
                      file.isFavorite
                        ? `Remove ${file.name} from favorites`
                        : `Add ${file.name} to favorites`
                    }
                    className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-amber-500 dark:hover:bg-slate-800"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        file.isFavorite
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-slate-400'
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recently Edited Notes */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Notes
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('notes')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
            >
              <span>Open notes</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {filteredRecentNotes.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <FileText className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <p className="mt-2.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                {query ? 'No notes match your filter' : 'No notes yet'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {query
                  ? 'Try clearing the search input or create a new note.'
                  : 'Create your first note to store ideas, checklists, and project drafts.'}
              </p>
              {!query && (
                <button
                  type="button"
                  onClick={onTriggerNewNote}
                  className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>New Note</span>
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredRecentNotes.map((note) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => onOpenNote(note.id)}
                  className="block w-full px-6 py-4 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
                >
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {note.title}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {note.content.replace(/^#+\s*/gm, '').slice(0, 110)}
                  </p>
                  <p className="mt-2 text-xs text-slate-400 tabular-nums dark:text-slate-500">
                    {note.tags.join(' · ')} · {formatRelativeTime(note.updatedAt)}
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Row: Favorites & Shared Summary + Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Favorites & Shared Overview */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Pinned &amp; Shared
            </h3>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('favorites')}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
              >
                Favorites ({favoriteFiles.length})
              </button>
              <button
                type="button"
                onClick={() => onNavigate('shared')}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
              >
                Shared ({activeShares.length})
              </button>
            </div>
          </div>

          {activeShares.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <Share2 className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <p className="mt-2.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                No personal shared items
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Everything in your workspace is currently private to your account.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeShares.slice(0, 3).map((share) => (
                <div
                  key={share.id}
                  className="flex items-center justify-between gap-4 px-6 py-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <Share2 className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {share.resourceName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {share.recipientLabel} · {share.permission === 'edit' ? 'Can edit' : 'Read-only'}
                        {share.passwordProtected ? ' · Password protected' : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('shared')}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
                  >
                    Manage
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Activity */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Activity
            </h3>
            <span className="text-xs text-slate-400 dark:text-slate-500">Account activity</span>
          </div>

          {activityLogs.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <Clock className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <p className="mt-2.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                No recent activity
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Uploads, new folders, notes, and shares will appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {activityLogs.slice(0, 4).map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-4 px-6 py-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm text-slate-800 dark:text-slate-200">
                        <span className="font-medium">{ACTION_LABELS[log.action]}</span>{' '}
                        <span className="text-slate-600 dark:text-slate-400">{log.targetName}</span>
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap shrink-0 dark:text-slate-500">
                    {formatRelativeTime(log.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
