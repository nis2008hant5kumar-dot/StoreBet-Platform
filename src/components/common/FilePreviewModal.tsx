import React from 'react';
import { Download, Star, Trash2, Lock } from 'lucide-react';
import type { FileItem } from '../../types/storebet';
import {
  formatBytes,
  formatShortDate,
  getCategoryLabel,
} from '../../utils/formatters';
import { Modal } from '../common/Modal';
import { FileIconBadge } from '../common/FileIconBadge';

interface FilePreviewModalProps {
  file: FileItem | null;
  onClose: () => void;
  onToggleFavorite: (fileId: string) => void;
  onTrashFile: (file: FileItem) => void;
  onPreviewDownload: (file: FileItem) => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  file,
  onClose,
  onToggleFavorite,
  onTrashFile,
  onPreviewDownload,
}) => {
  if (!file) return null;

  return (
    <Modal
      open={!!file}
      onClose={onClose}
      title={file.name}
      description={`${getCategoryLabel(file.category)} · ${formatBytes(file.sizeBytes)} · Modified ${formatShortDate(file.updatedAt)}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        {file.thumbnailUrl ? (
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
            <img
              src={file.thumbnailUrl}
              alt={file.name}
              referrerPolicy="no-referrer"
              className="max-h-96 w-full object-contain"
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-6 py-10 text-center dark:border-slate-800 dark:bg-slate-950/60">
            <FileIconBadge category={file.category} size="lg" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
              {file.mimeType}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Metadata is stored in your personal workspace. Binary Cloud Storage streaming is not yet enabled.
            </p>
          </div>
        )}

        <dl className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2 dark:border-slate-800">
          <div>
            <dt className="text-slate-400 dark:text-slate-500">Workspace Path</dt>
            <dd className="mt-0.5 truncate font-mono text-slate-700 dark:text-slate-300">
              {file.storagePath}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400 dark:text-slate-500">Access Policy</dt>
            <dd className="mt-0.5 flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>{file.isShared ? 'Owner + authorized share record' : 'Private to owner'}</span>
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleFavorite(file.id)}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Star
                className={`h-4 w-4 ${
                  file.isFavorite ? 'fill-amber-400 text-amber-400' : ''
                }`}
              />
              <span>{file.isFavorite ? 'Favorited' : 'Favorite'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onTrashFile(file);
                onClose();
              }}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-red-600 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Move to Bin</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onPreviewDownload(file)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>File Info</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
