import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { UploadTask } from 'firebase/storage';
import {
  AlertCircle,
  FileUp,
  Folder,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { FolderItem } from '../../types/storebet';
import type { CloudUploadPhase } from '../../services/cloudFilesService';
import { MAX_CLOUD_UPLOAD_BYTES } from '../../services/cloudFilesService';
import { formatBytes } from '../../utils/formatters';
import { STOREBET_FIELD_CLASS } from '../../utils/inputStyles';
import { formatFirestoreUiError } from '../../lib/firestoreErrors';
import { Modal } from './Modal';

export interface UploadModalSubmitParams {
  file: File;
  folderId: string | null;
  onProgress: (percent: number) => void;
  onPhaseChange: (phase: CloudUploadPhase) => void;
  onTaskCreated: (task: UploadTask) => void;
}

interface UploadFileModalProps {
  open: boolean;
  isAuthenticated: boolean;
  folders: FolderItem[];
  initialFolderId: string | null;
  initialFile?: File | null;
  quotaBytes: number;
  currentUsedBytes: number;
  onClose: () => void;
  onUploadFile: (params: UploadModalSubmitParams) => Promise<void>;
}

export const UploadFileModal: React.FC<UploadFileModalProps> = ({
  open,
  isAuthenticated,
  folders,
  initialFolderId,
  initialFile = null,
  quotaBytes,
  currentUsedBytes,
  onClose,
  onUploadFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeTaskRef = useRef<UploadTask | null>(null);
  const submittingRef = useRef(false);
  const wasOpenRef = useRef(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<CloudUploadPhase>('uploading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeFolders = useMemo(
    () =>
      folders
        .filter((f) => !f.isTrashed)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [folders]
  );

  // Build readable folder path labels for nested folders
  const folderOptions = useMemo(() => {
    const byId = new Map(activeFolders.map((f) => [f.id, f]));
    return activeFolders.map((folder) => {
      const parts: string[] = [folder.name];
      let cursor = folder.parentId;
      const seen = new Set<string>([folder.id]);
      while (cursor && !seen.has(cursor)) {
        seen.add(cursor);
        const parent = byId.get(cursor);
        if (!parent) break;
        parts.unshift(parent.name);
        cursor = parent.parentId;
      }
      return {
        id: folder.id,
        label: parts.join(' / '),
      };
    });
  }, [activeFolders]);

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = open;

    if (!open) {
      if (wasOpen && activeTaskRef.current) {
        try {
          activeTaskRef.current.cancel();
        } catch {
          // Ignore already-finished upload task
        }
        activeTaskRef.current = null;
        submittingRef.current = false;
        setIsUploading(false);
      }
      return;
    }

    if (!wasOpen) {
      setSelectedFile(initialFile ?? null);
      setSelectedFolderId(
        initialFolderId && activeFolders.some((f) => f.id === initialFolderId)
          ? initialFolderId
          : ''
      );
      setProgress(0);
      setPhase('uploading');
      setErrorMessage(null);
      setIsDragging(false);
      setIsUploading(false);
      submittingRef.current = false;
      activeTaskRef.current = null;
    }
  }, [open, initialFolderId, initialFile, activeFolders]);

  useEffect(() => {
    if (!isAuthenticated && isUploading && activeTaskRef.current) {
      try {
        activeTaskRef.current.cancel();
      } catch {
        // Ignore cancel failure
      }
      activeTaskRef.current = null;
      submittingRef.current = false;
      setIsUploading(false);
      setErrorMessage('Upload canceled because your authentication session ended.');
    }
  }, [isAuthenticated, isUploading]);

  const validateCandidateFile = (candidate: File | null): string | null => {
    if (!isAuthenticated) {
      return 'You must be signed in before uploading files.';
    }
    if (!candidate) {
      return 'Please select a file to upload.';
    }
    if (candidate.size > MAX_CLOUD_UPLOAD_BYTES) {
      return `"${candidate.name}" exceeds the 100 MB per-file upload limit.`;
    }
    if (currentUsedBytes + candidate.size > quotaBytes) {
      return `Not enough remaining storage quota to upload "${candidate.name}".`;
    }
    return null;
  };

  const handleSelectFile = (candidate: File | null) => {
    if (isUploading) return;
    if (!candidate) return;
    const validationError = validateCandidateFile(candidate);
    setSelectedFile(candidate);
    setProgress(0);
    setErrorMessage(validationError);
  };

  const handleCancelOrClose = () => {
    if (isUploading && activeTaskRef.current) {
      activeTaskRef.current.cancel();
      activeTaskRef.current = null;
      submittingRef.current = false;
      setIsUploading(false);
    }
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploading || submittingRef.current) return;

    const validationError = validateCandidateFile(selectedFile);
    if (validationError || !selectedFile) {
      setErrorMessage(validationError || 'Please select a file to upload.');
      return;
    }

    submittingRef.current = true;
    setIsUploading(true);
    setProgress(0);
    setPhase('uploading');
    setErrorMessage(null);

    try {
      await onUploadFile({
        file: selectedFile,
        folderId: selectedFolderId || null,
        onProgress: (pct) => setProgress(pct),
        onPhaseChange: (nextPhase) => setPhase(nextPhase),
        onTaskCreated: (task) => {
          activeTaskRef.current = task;
        },
      });
      activeTaskRef.current = null;
      submittingRef.current = false;
      setIsUploading(false);
      onClose();
    } catch (err) {
      activeTaskRef.current = null;
      submittingRef.current = false;
      setIsUploading(false);
      setErrorMessage(
        formatFirestoreUiError(err, 'Unable to complete upload. Please try again.', 'metadata')
      );
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleCancelOrClose}
      title="Upload File"
      description="Files are uploaded directly to your private Firebase Storage workspace."
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          disabled={isUploading}
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            handleSelectFile(file);
            e.target.value = '';
          }}
        />

        {!isAuthenticated && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>You must be signed in to upload files to your StoreBet account.</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* File Picker Area */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!isUploading) setIsDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setIsDragging(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (isUploading) return;
            const dropped = e.dataTransfer.files?.[0] ?? null;
            handleSelectFile(dropped);
          }}
          className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
            isDragging
              ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
              : 'border-slate-300 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-950/50'
          }`}
        >
          {selectedFile ? (
            <div className="flex items-center justify-between gap-3 text-left">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                  <FileUp className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {selectedFile.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {formatBytes(selectedFile.size)} ·{' '}
                    {selectedFile.type || 'application/octet-stream'}
                  </p>
                </div>
              </div>

              {!isUploading && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Change
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setErrorMessage(null);
                      setProgress(0);
                    }}
                    aria-label="Clear selected file"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="py-2">
              <Upload
                className="mx-auto h-7 w-7 text-blue-600 dark:text-blue-400"
                aria-hidden="true"
              />
              <p className="mt-2.5 text-sm font-medium text-slate-800 dark:text-slate-200">
                Drag and drop a file here, or browse from your device
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Supports documents, PDFs, images, media, and archives up to 100 MB
              </p>
              <button
                type="button"
                disabled={isUploading || !isAuthenticated}
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Choose File</span>
              </button>
            </div>
          )}
        </div>

        {/* Optional Folder Selector */}
        {folderOptions.length > 0 && (
          <div>
            <label
              htmlFor="upload-destination-folder"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              <Folder className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Destination Folder (Optional)</span>
            </label>
            <select
              id="upload-destination-folder"
              value={selectedFolderId}
              onChange={(e) => setSelectedFolderId(e.target.value)}
              disabled={isUploading}
              className={`mt-1.5 h-10 px-3 ${STOREBET_FIELD_CLASS}`}
            >
              <option value="">My Files (Root)</option>
              {folderOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Upload Progress Indicator */}
        {isUploading && (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200">
              <span className="flex items-center gap-1.5">
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-blue-600 dark:text-blue-400"
                  aria-hidden="true"
                />
                <span>
                  {phase === 'saving_metadata'
                    ? 'Saving file metadata...'
                    : 'Uploading to Firebase Storage...'}
                </span>
              </span>
              <span className="font-mono tabular-nums">{progress}%</span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="File upload progress"
              className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
            >
              <div
                className="h-full rounded-full bg-blue-600 transition-all duration-150 dark:bg-blue-500"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleCancelOrClose}
            className="min-h-10 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {isUploading ? 'Cancel Upload' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={isUploading || !selectedFile || !isAuthenticated}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Uploading ({progress}%)</span>
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Upload</span>
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
};
