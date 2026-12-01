import React, { useEffect, useState } from 'react';
import { Download, Loader2, Star, Trash2, Lock } from 'lucide-react';
import type { FileItem } from '../../types/storebet';
import {
  formatBytes,
  formatShortDate,
  getCategoryLabel,
} from '../../utils/formatters';
import { loadMediaBlob } from '../../utils/mediaStore';
import { Modal } from '../common/Modal';
import { FileIconBadge } from '../common/FileIconBadge';

interface FilePreviewModalProps {
  uid: string;
  file: FileItem | null;
  isDownloading?: boolean;
  isDeleting?: boolean;
  onClose: () => void;
  onToggleFavorite: (fileId: string) => void;
  onTrashFile: (file: FileItem) => void;
  onPreviewDownload: (file: FileItem) => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  uid,
  file,
  isDownloading = false,
  isDeleting = false,
  onClose,
  onToggleFavorite,
  onTrashFile,
  onPreviewDownload,
}) => {
  const [resolvedThumb, setResolvedThumb] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    if (!file || file.category !== 'image') {
      setResolvedThumb(null);
      return;
    }

    if (file.thumbnailUrl) {
      setResolvedThumb(file.thumbnailUrl);
      return;
    }

    const loadPreview = async () => {
      if (!uid) return;
      const blob = await loadMediaBlob(uid, file.mediaAssetId || file.id);
      if (!active || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setResolvedThumb(objectUrl);
    };

    void loadPreview();

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [uid, file]);

  if (!file) return null;

  return (
    <Modal
      open={!!file}
      onClose={onClose}
      title={file.name}
      description={`${getCategoryLabel(file.category, file.kind)} · ${formatBytes(file.sizeBytes)} · Modified ${formatShortDate(file.updatedAt)}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        {resolvedThumb ? (
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
            <img
              src={resolvedThumb}
              alt={file.name}
              referrerPolicy="no-referrer"
              className="max-h-96 w-full object-contain"
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-6 py-10 text-center dark:border-slate-800 dark:bg-slate-950/60">
            <FileIconBadge category={file.category} kind={file.kind} size="lg" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
              {file.mimeType}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Stored in your private StoreBet workspace. Use Download to save a local copy.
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
              disabled={isDeleting}
              onClick={() => {
                onTrashFile(file);
                onClose();
              }}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>{file.kind === 'document' ? 'Move to Bin' : 'Delete'}</span>
            </button>
          </div>

          <button
            type="button"
            disabled={isDownloading || isDeleting}
            onClick={() => onPreviewDownload(file)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isDownloading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isDownloading ? 'Downloading...' : 'Download'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
