import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  Check,
  CheckSquare,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  Folder,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Quote,
  Redo2,
  RemoveFormatting,
  Save,
  Star,
  Strikethrough,
  Trash2,
  Underline,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type {
  DocumentBlock,
  DocumentLinkItem,
  DocumentRecord,
  FileItem,
  FolderItem,
  MediaAssetRecord,
} from '../../types/storebet';
import { formatRelativeTime } from '../../utils/formatters';
import { STOREBET_COMPACT_FIELD_CLASS, STOREBET_FIELD_CLASS } from '../../utils/inputStyles';
import {
  loadMediaBlob,
  saveMediaBlob,
  validateDocumentImageFile,
} from '../../utils/mediaStore';
import {
  resolveOwnedStorageDownloadUrl,
  uploadDocumentImageAsset,
} from '../../services/cloudFilesService';
import { escapeHtml, sanitizeRichHtml, sanitizeWebUrl } from '../../utils/sanitize';
import { exportDocumentAsMarkdown } from '../../utils/workspaceOperations';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { FolderPickerModal } from '../common/FolderPickerModal';
import { Modal } from '../common/Modal';
import { RichTextBlockEditor, RichTextPreview } from './RichTextBlockEditor';

export type DocumentSaveStatus = 'saved' | 'saving' | 'unsaved' | 'error';

interface DocumentEditorViewProps {
  uid: string;
  document: DocumentRecord;
  folders: FolderItem[];
  authorizedImages: FileItem[];
  onSaveDocument: (payload: {
    id: string;
    title: string;
    subtitle: string;
    folderId: string | null;
    blocks: DocumentBlock[];
    isFavorite?: boolean;
  }) =>
    | Promise<{ ok: true; document: DocumentRecord } | { ok: false; error: string }>
    | { ok: true; document: DocumentRecord }
    | { ok: false; error: string };
  onRegisterMediaAsset: (
    asset: MediaAssetRecord
  ) => { ok: true } | { ok: false; error: string };
  onToggleFavorite: (documentId: string) => void;
  onTrashDocument: (documentId: string) => void;
  onBack: () => void;
}

interface EditorSnapshot {
  title: string;
  subtitle: string;
  folderId: string | null;
  blocks: DocumentBlock[];
}

function makeBlockId(prefix = 'blk'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function cloneSnapshot(snap: EditorSnapshot): EditorSnapshot {
  return {
    title: snap.title,
    subtitle: snap.subtitle,
    folderId: snap.folderId,
    blocks: JSON.parse(JSON.stringify(snap.blocks)) as DocumentBlock[],
  };
}

interface InlineImageCardProps {
  uid: string;
  block: Extract<DocumentBlock, { type: 'image' }>;
  authorizedImages: FileItem[];
  readOnly: boolean;
  onUpdate: (updates: Partial<Extract<DocumentBlock, { type: 'image' }>>) => void;
  onRemove: () => void;
}

const InlineImageCard: React.FC<InlineImageCardProps> = ({
  uid,
  block,
  authorizedImages,
  readOnly,
  onUpdate,
  onRemove,
}) => {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    let createdObjectUrl: string | null = null;
    setLoading(true);
    setLoadError(false);

    const resolveImage = async () => {
      const safeBlockUrl = sanitizeWebUrl(block.downloadURL);
      if (safeBlockUrl) {
        setImageUrl(safeBlockUrl);
        setLoading(false);
        return;
      }

      const blob = await loadMediaBlob(uid, block.assetId);
      if (!active) return;

      if (blob) {
        createdObjectUrl = URL.createObjectURL(blob);
        setImageUrl(createdObjectUrl);
        setLoading(false);
        return;
      }

      const matchingFile = authorizedImages.find(
        (f) => f.mediaAssetId === block.assetId || f.id === block.assetId
      );
      const safeFileUrl = sanitizeWebUrl(matchingFile?.downloadURL || matchingFile?.thumbnailUrl);
      if (safeFileUrl) {
        setImageUrl(safeFileUrl);
        setLoading(false);
        return;
      }

      if (block.storagePath) {
        const freshUrl = await resolveOwnedStorageDownloadUrl(uid, block.storagePath);
        if (!active) return;
        if (freshUrl) {
          setImageUrl(freshUrl);
          setLoading(false);
          return;
        }
      }

      setImageUrl(null);
      setLoadError(true);
      setLoading(false);
    };

    void resolveImage();

    return () => {
      active = false;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [uid, block.assetId, block.downloadURL, block.storagePath, authorizedImages]);

  const alignClass =
    block.align === 'left'
      ? 'mr-auto'
      : block.align === 'right'
        ? 'ml-auto'
        : 'mx-auto';

  return (
    <figure className="my-5">
      <div
        className={`${alignClass} rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60`}
        style={{ width: `${block.widthPercent}%`, maxWidth: '100%' }}
      >
        {loading ? (
          <div className="flex h-44 items-center justify-center rounded-lg bg-slate-100 text-slate-400 dark:bg-slate-900">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          </div>
        ) : loadError || !imageUrl ? (
          <div className="flex h-44 flex-col items-center justify-center gap-2 rounded-lg bg-slate-100 px-4 text-center text-slate-500 dark:bg-slate-900 dark:text-slate-400">
            <ImageIcon className="h-7 w-7 text-slate-400" aria-hidden="true" />
            <p className="text-xs font-medium">{block.fileName || 'Image unavailable'}</p>
            <p className="text-[11px] text-slate-400">
              Private image binary is unavailable in this browser session.
            </p>
          </div>
        ) : (
          <img
            src={imageUrl}
            alt={block.alt || block.caption || block.fileName}
            referrerPolicy="no-referrer"
            className="w-full rounded-lg object-contain"
          />
        )}

        {readOnly ? (
          block.caption.trim() ? (
            <figcaption className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
              {block.caption}
            </figcaption>
          ) : null
        ) : (
          <div className="mt-3 space-y-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={block.caption}
                onChange={(e) => onUpdate({ caption: e.target.value })}
                placeholder="Caption (e.g. Figure 1 — Project dashboard)"
                aria-label="Image caption"
                className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 placeholder:text-slate-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-400 dark:focus:border-blue-400 dark:focus:ring-blue-400/25"
              />
              <input
                type="text"
                value={block.alt}
                onChange={(e) => onUpdate({ alt: e.target.value })}
                placeholder="Alternative text (for accessibility)"
                aria-label="Image alternative text"
                className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 placeholder:text-slate-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-400 dark:focus:border-blue-400 dark:focus:ring-blue-400/25"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium">Size:</span>
                {[40, 65, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => onUpdate({ widthPercent: pct })}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      block.widthPercent === pct
                        ? 'bg-blue-600 text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
                <input
                  type="range"
                  min={25}
                  max={100}
                  step={5}
                  value={block.widthPercent}
                  onChange={(e) => onUpdate({ widthPercent: Number(e.target.value) })}
                  aria-label="Resize image width percentage"
                  className="ml-1 h-1.5 w-20 accent-blue-600"
                />
              </div>

              <div className="flex items-center gap-1">
                {(['left', 'center', 'right'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => onUpdate({ align: pos })}
                    aria-label={`Align image ${pos}`}
                    className={`rounded p-1 transition-colors ${
                      block.align === pos
                        ? 'bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white'
                        : 'hover:bg-slate-200/60 dark:hover:bg-slate-800'
                    }`}
                  >
                    {pos === 'left' ? (
                      <AlignLeft className="h-3.5 w-3.5" />
                    ) : pos === 'center' ? (
                      <AlignCenter className="h-3.5 w-3.5" />
                    ) : (
                      <AlignRight className="h-3.5 w-3.5" />
                    )}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={onRemove}
                  title="Remove image from document (keeps any separately stored file)"
                  aria-label="Remove image from document"
                  className="ml-1 inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </figure>
  );
};

interface LinksBlockCardProps {
  block: Extract<DocumentBlock, { type: 'links' }>;
  readOnly: boolean;
  onUpdate: (updates: Partial<Extract<DocumentBlock, { type: 'links' }>>) => void;
  onRemoveBlock: () => void;
}

const LinksBlockCard: React.FC<LinksBlockCardProps> = ({
  block,
  readOnly,
  onUpdate,
  onRemoveBlock,
}) => {
  const [formOpen, setFormOpen] = useState(block.items.length === 0 && !readOnly);
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [titleInput, setTitleInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [descInput, setDescInput] = useState('');
  const [catInput, setCatInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingLinkId(null);
    setTitleInput('');
    setUrlInput('');
    setDescInput('');
    setCatInput('');
    setUrlError(null);
    setFormOpen(false);
  };

  const startEdit = (item: DocumentLinkItem) => {
    setEditingLinkId(item.id);
    setTitleInput(item.title);
    setUrlInput(item.url);
    setDescInput(item.description);
    setCatInput(item.category);
    setUrlError(null);
    setFormOpen(true);
  };

  const handleSaveLink = (e: React.FormEvent) => {
    e.preventDefault();
    const safeUrl = sanitizeWebUrl(urlInput);
    if (!safeUrl) {
      setUrlError('Enter a valid http:// or https:// web URL.');
      return;
    }

    const nextItem: DocumentLinkItem = {
      id: editingLinkId || makeBlockId('lnk'),
      title: titleInput.trim() || safeUrl,
      url: safeUrl,
      description: descInput.trim(),
      category: catInput.trim(),
    };

    const nextItems = editingLinkId
      ? block.items.map((item) => (item.id === editingLinkId ? nextItem : item))
      : [...block.items, nextItem];

    onUpdate({ items: nextItems });
    resetForm();
  };

  return (
    <section className="my-5 rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-950/50">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-slate-800">
        {readOnly ? (
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {block.heading || 'Useful Resources'}
          </h3>
        ) : (
          <input
            type="text"
            value={block.heading}
            onChange={(e) => onUpdate({ heading: e.target.value })}
            placeholder="Links section title (e.g. Useful Resources)"
            aria-label="Links section heading"
            className="font-display flex-1 bg-transparent text-base font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
          />
        )}

        {!readOnly && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setEditingLinkId(null);
                setTitleInput('');
                setUrlInput('');
                setDescInput('');
                setCatInput('');
                setUrlError(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Link</span>
            </button>
            <button
              type="button"
              onClick={onRemoveBlock}
              aria-label="Remove links block"
              className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {block.items.length === 0 && !formOpen ? (
        <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
          No links added yet. Click &ldquo;Add Link&rdquo; to attach references or documentation URLs.
        </p>
      ) : (
        <ul className="divide-y divide-slate-200/70 dark:divide-slate-800">
          {block.items.map((item) => {
            const safeHref = sanitizeWebUrl(item.url);
            return (
              <li key={item.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {safeHref ? (
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <span>{item.title}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                        {item.title}
                      </span>
                    )}
                    {item.category && (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        · {item.category}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate font-mono text-xs text-slate-400 dark:text-slate-500">
                    {item.url}
                  </p>
                  {item.description && (
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.description}
                    </p>
                  )}
                </div>

                {!readOnly && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      aria-label={`Edit ${item.title}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate({
                          items: block.items.filter((i) => i.id !== item.id),
                        })
                      }
                      aria-label={`Remove ${item.title}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!readOnly && formOpen && (
        <form
          onSubmit={handleSaveLink}
          className="mt-3 space-y-2.5 rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Link Title
              </label>
              <input
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="e.g. Project Documentation"
                className={`mt-1 h-9 px-2.5 ${STOREBET_COMPACT_FIELD_CLASS}`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                URL (https:// or http://)
              </label>
              <input
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  setUrlError(null);
                }}
                placeholder="https://example.com/docs"
                className={`mt-1 h-9 px-2.5 ${STOREBET_COMPACT_FIELD_CLASS}`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Description (optional)
              </label>
              <input
                type="text"
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
                placeholder="Short note about this resource"
                className={`mt-1 h-9 px-2.5 ${STOREBET_COMPACT_FIELD_CLASS}`}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Category / Tag (optional)
              </label>
              <input
                type="text"
                value={catInput}
                onChange={(e) => setCatInput(e.target.value)}
                placeholder="e.g. Reference"
                className={`mt-1 h-9 px-2.5 ${STOREBET_COMPACT_FIELD_CLASS}`}
              />
            </div>
          </div>

          {urlError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">{urlError}</p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              {editingLinkId ? 'Update Link' : 'Save Link'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
};

export const DocumentEditorView: React.FC<DocumentEditorViewProps> = ({
  uid,
  document: doc,
  folders,
  authorizedImages,
  onSaveDocument,
  onRegisterMediaAsset,
  onToggleFavorite,
  onTrashDocument,
  onBack,
}) => {
  const [title, setTitle] = useState(doc.title);
  const [subtitle, setSubtitle] = useState(doc.subtitle);
  const [folderId, setFolderId] = useState<string | null>(doc.folderId);
  const [blocks, setBlocks] = useState<DocumentBlock[]>(doc.blocks);
  const [syncVersion, setSyncVersion] = useState(0);

  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [saveStatus, setSaveStatus] = useState<DocumentSaveStatus>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string>(doc.updatedAt);

  const [folderPickerOpen, setFolderPickerOpen] = useState(false);
  const [unsavedConfirmOpen, setUnsavedConfirmOpen] = useState(false);

  // Hyperlink modal state
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkText, setLinkText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkDesc, setLinkDesc] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  // Image insertion modal state
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imageTab, setImageTab] = useState<'upload' | 'library'>('upload');
  const [imageUploadProgress, setImageUploadProgress] = useState<number | null>(null);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  // History stacks for Undo/Redo
  const [undoStack, setUndoStack] = useState<EditorSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<EditorSnapshot[]>([]);

  // Revision tracking to guarantee older autosaves cannot overwrite newer edits
  const latestRevisionRef = useRef(0);
  const savedRevisionRef = useRef(0);
  const latestSnapshotRef = useRef<EditorSnapshot>({
    title: doc.title,
    subtitle: doc.subtitle,
    folderId: doc.folderId,
    blocks: doc.blocks,
  });

  // Track active rich-text block & selection range for toolbar commands
  const activeRichBlockIdRef = useRef<string | null>(
    doc.blocks.find((b) => b.type === 'rich-text')?.id ?? null
  );
  const activeRichElementRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const mountedDocIdRef = useRef<string>(doc.id);

  // Sync when opening a different document, or when remote Firestore update arrives while clean
  useEffect(() => {
    if (mountedDocIdRef.current !== doc.id) {
      mountedDocIdRef.current = doc.id;
      setTitle(doc.title);
      setSubtitle(doc.subtitle);
      setFolderId(doc.folderId);
      setBlocks(doc.blocks);
      setSyncVersion((v) => v + 1);
      setUndoStack([]);
      setRedoStack([]);
      latestRevisionRef.current = 0;
      savedRevisionRef.current = 0;
      latestSnapshotRef.current = {
        title: doc.title,
        subtitle: doc.subtitle,
        folderId: doc.folderId,
        blocks: doc.blocks,
      };
      setSaveStatus('saved');
      setSaveError(null);
      setLastSavedAt(doc.updatedAt);
      activeRichBlockIdRef.current =
        doc.blocks.find((b) => b.type === 'rich-text')?.id ?? null;
      return;
    }

    if (
      saveStatus === 'saved' &&
      latestRevisionRef.current === savedRevisionRef.current &&
      doc.updatedAt !== lastSavedAt
    ) {
      setTitle(doc.title);
      setSubtitle(doc.subtitle);
      setFolderId(doc.folderId);
      setBlocks(doc.blocks);
      setSyncVersion((v) => v + 1);
      latestSnapshotRef.current = {
        title: doc.title,
        subtitle: doc.subtitle,
        folderId: doc.folderId,
        blocks: doc.blocks,
      };
      setLastSavedAt(doc.updatedAt);
    }
  }, [doc, saveStatus, lastSavedAt]);

  const currentFolderName = useMemo(() => {
    if (folderId === null) return 'My Files (Root)';
    return folders.find((f) => f.id === folderId && !f.isTrashed)?.name || 'My Files (Root)';
  }, [folderId, folders]);

  const commitChange = useCallback(
    (next: EditorSnapshot, options?: { pushHistory?: boolean; bumpSync?: boolean }) => {
      if (options?.pushHistory !== false) {
        const previous = cloneSnapshot(latestSnapshotRef.current);
        setUndoStack((prev) => [...prev.slice(-39), previous]);
        setRedoStack([]);
      }

      latestSnapshotRef.current = next;
      latestRevisionRef.current += 1;
      setTitle(next.title);
      setSubtitle(next.subtitle);
      setFolderId(next.folderId);
      setBlocks(next.blocks);
      if (options?.bumpSync) {
        setSyncVersion((v) => v + 1);
      }
      setSaveStatus('unsaved');
      setSaveError(null);
    },
    []
  );

  const performSave = useCallback(
    async (targetRevision: number, snapshot: EditorSnapshot): Promise<boolean> => {
      if (targetRevision < latestRevisionRef.current) {
        // Newer edits already exist; skip stale save
        return false;
      }

      setSaveStatus('saving');
      try {
        const result = await onSaveDocument({
          id: doc.id,
          title: snapshot.title,
          subtitle: snapshot.subtitle,
          folderId: snapshot.folderId,
          blocks: snapshot.blocks,
          isFavorite: doc.isFavorite,
        });

        // Guard against race if user typed during save execution
        if (targetRevision !== latestRevisionRef.current) {
          return false;
        }

        if (result.ok) {
          savedRevisionRef.current = targetRevision;
          setSaveStatus('saved');
          setSaveError(null);
          setLastSavedAt(result.document.updatedAt);
          return true;
        }

        setSaveStatus('error');
        setSaveError(result.error);
        return false;
      } catch (err) {
        if (targetRevision !== latestRevisionRef.current) {
          return false;
        }
        setSaveStatus('error');
        setSaveError(
          err instanceof Error ? err.message : 'Unable to save document to Cloud Firestore.'
        );
        return false;
      }
    },
    [doc.id, doc.isFavorite, onSaveDocument]
  );

  // Debounced autosave
  useEffect(() => {
    if (saveStatus !== 'unsaved') return;
    const targetRevision = latestRevisionRef.current;
    const snapshot = cloneSnapshot(latestSnapshotRef.current);

    const timer = window.setTimeout(() => {
      void performSave(targetRevision, snapshot);
    }, 650);

    return () => window.clearTimeout(timer);
  }, [saveStatus, title, subtitle, folderId, blocks, performSave]);

  // Warn before closing tab/reloading with unsaved or failed changes
  useEffect(() => {
    const hasPending =
      saveStatus === 'unsaved' || saveStatus === 'saving' || saveStatus === 'error';
    if (!hasPending) return;

    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [saveStatus]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    const current = cloneSnapshot(latestSnapshotRef.current);
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, current]);
    commitChange(previous, { pushHistory: false, bumpSync: true });
  }, [undoStack, commitChange]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const current = cloneSnapshot(latestSnapshotRef.current);
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, current]);
    commitChange(next, { pushHistory: false, bumpSync: true });
  }, [redoStack, commitChange]);

  const handleManualSave = useCallback(() => {
    void performSave(latestRevisionRef.current, cloneSnapshot(latestSnapshotRef.current));
  }, [performSave]);

  // Global editor shortcuts (Ctrl/Cmd+S, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        handleManualSave();
      } else if (key === 'z' && e.shiftKey) {
        e.preventDefault();
        handleRedo();
      } else if (key === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleManualSave, handleRedo]);

  const captureSelection = (_blockId: string, element: HTMLDivElement) => {
    activeRichElementRef.current = element;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      if (element.contains(range.commonAncestorContainer)) {
        savedRangeRef.current = range.cloneRange();
      }
    }
  };

  const restoreRichFocusAndSelection = () => {
    const targetEl = activeRichElementRef.current;
    if (!targetEl) return;
    targetEl.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      try {
        sel.removeAllRanges();
        sel.addRange(savedRangeRef.current);
      } catch {
        // Ignore stale range
      }
    }
  };

  const runRichCommand = (command: string, value?: string) => {
    if (mode !== 'edit') return;
    restoreRichFocusAndSelection();
    try {
      window.document.execCommand(command, false, value);
    } catch {
      // Fallback ignored
    }

    const activeEl = activeRichElementRef.current;
    const activeId = activeRichBlockIdRef.current;
    if (activeEl && activeId) {
      const cleanHtml = sanitizeRichHtml(activeEl.innerHTML);
      const nextBlocks = latestSnapshotRef.current.blocks.map((b) =>
        b.id === activeId && b.type === 'rich-text' ? { ...b, html: cleanHtml } : b
      );
      commitChange({ ...latestSnapshotRef.current, blocks: nextBlocks });
    }
  };

  const insertBlockAfterActive = (newBlock: DocumentBlock) => {
    const currentBlocks = [...latestSnapshotRef.current.blocks];
    const activeId = activeRichBlockIdRef.current;
    const activeIdx = activeId
      ? currentBlocks.findIndex((b) => b.id === activeId)
      : currentBlocks.length - 1;
    const insertIdx = activeIdx >= 0 ? activeIdx + 1 : currentBlocks.length;

    const inserted: DocumentBlock[] = [newBlock];
    const nextItem = currentBlocks[insertIdx];
    // Always ensure a rich-text block follows non-text blocks so users can write below them
    if (!nextItem || nextItem.type !== 'rich-text') {
      const trailingId = makeBlockId('txt');
      inserted.push({ id: trailingId, type: 'rich-text', html: '<p><br></p>' });
      activeRichBlockIdRef.current = trailingId;
    }

    currentBlocks.splice(insertIdx, 0, ...inserted);
    commitChange({ ...latestSnapshotRef.current, blocks: currentBlocks });
  };

  const handleOpenLinkModal = () => {
    restoreRichFocusAndSelection();
    const sel = window.getSelection();
    const selectedText = sel ? sel.toString().trim() : '';
    setLinkText(selectedText);
    setLinkUrl('');
    setLinkDesc('');
    setLinkError(null);
    setLinkModalOpen(true);
  };

  const handleInsertInlineLink = (e: React.FormEvent) => {
    e.preventDefault();
    const safeUrl = sanitizeWebUrl(linkUrl);
    if (!safeUrl) {
      setLinkError('Please enter a valid http:// or https:// URL.');
      return;
    }

    const label = linkText.trim() || safeUrl;
    const titleAttr = linkDesc.trim() ? ` title="${escapeHtml(linkDesc.trim())}"` : '';
    const anchorHtml = `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer"${titleAttr}>${escapeHtml(label)}</a>&nbsp;`;

    restoreRichFocusAndSelection();
    const targetId =
      activeRichBlockIdRef.current ||
      latestSnapshotRef.current.blocks.find((b) => b.type === 'rich-text')?.id;

    if (activeRichElementRef.current && targetId) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const temp = window.document.createElement('div');
        temp.innerHTML = anchorHtml;
        const frag = window.document.createDocumentFragment();
        let lastNode: Node | null = null;
        while (temp.firstChild) {
          lastNode = temp.firstChild;
          frag.appendChild(lastNode);
        }
        range.insertNode(frag);
        if (lastNode) {
          range.setStartAfter(lastNode);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      } else {
        activeRichElementRef.current.innerHTML += anchorHtml;
      }

      const clean = sanitizeRichHtml(activeRichElementRef.current.innerHTML);
      const nextBlocks = latestSnapshotRef.current.blocks.map((b) =>
        b.id === targetId && b.type === 'rich-text' ? { ...b, html: clean } : b
      );
      commitChange({ ...latestSnapshotRef.current, blocks: nextBlocks });
    }

    setLinkModalOpen(false);
  };

  const handleUploadImageFile = async (file: File) => {
    setImageUploadError(null);
    const check = validateDocumentImageFile(file);
    if (!check.ok) {
      setImageUploadError(check.error);
      return;
    }

    const assetId = `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const asset: MediaAssetRecord = {
      id: assetId,
      ownerId: uid,
      name: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      storagePath: `user_uploads/${uid}/document_assets/${assetId}`,
      createdAt: new Date().toISOString(),
    };

    const quotaCheck = onRegisterMediaAsset(asset);
    if (!quotaCheck.ok) {
      setImageUploadError(quotaCheck.error);
      return;
    }

    try {
      setImageUploadProgress(5);
      await saveMediaBlob(uid, assetId, file, {
        name: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      });

      const uploaded = await uploadDocumentImageAsset(
        uid,
        assetId,
        file,
        file.name,
        file.type,
        (pct) => setImageUploadProgress(pct)
      );

      insertBlockAfterActive({
        id: makeBlockId('img'),
        type: 'image',
        assetId,
        fileName: file.name,
        downloadURL: uploaded.downloadURL,
        storagePath: uploaded.storagePath,
        caption: '',
        alt: file.name.replace(/\.[^.]+$/, ''),
        widthPercent: 100,
        align: 'center',
      });

      setImageUploadProgress(null);
      setImageModalOpen(false);
    } catch (err) {
      setImageUploadProgress(null);
      setImageUploadError(
        err instanceof Error
          ? err.message
          : 'Failed to upload image to Firebase Storage. Please try again.'
      );
    }
  };

  const handleInsertExistingStoreBetImage = (file: FileItem) => {
    const assetId = file.mediaAssetId || file.id;
    const safeUrl = sanitizeWebUrl(file.downloadURL || file.thumbnailUrl) ?? undefined;
    insertBlockAfterActive({
      id: makeBlockId('img'),
      type: 'image',
      assetId,
      fileName: file.name,
      ...(safeUrl ? { downloadURL: safeUrl } : {}),
      ...(file.storagePath ? { storagePath: file.storagePath } : {}),
      caption: '',
      alt: file.name.replace(/\.[^.]+$/, ''),
      widthPercent: 100,
      align: 'center',
    });
    setImageModalOpen(false);
  };

  const handleBackClick = async () => {
    if (saveStatus === 'unsaved') {
      const ok = await performSave(
        latestRevisionRef.current,
        cloneSnapshot(latestSnapshotRef.current)
      );
      if (ok) {
        onBack();
        return;
      }
      setUnsavedConfirmOpen(true);
      return;
    }
    if (saveStatus === 'saving' || saveStatus === 'error') {
      setUnsavedConfirmOpen(true);
      return;
    }
    onBack();
  };

  const handleDownloadMarkdown = () => {
    const currentDoc: DocumentRecord = {
      ...doc,
      title: latestSnapshotRef.current.title,
      subtitle: latestSnapshotRef.current.subtitle,
      folderId: latestSnapshotRef.current.folderId,
      blocks: latestSnapshotRef.current.blocks,
    };
    const md = exportDocumentAsMarkdown(currentDoc);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    const safeName = (currentDoc.title || 'document').replace(/[^a-z0-9-_ ]/gi, '_').trim();
    link.href = url;
    link.download = `${safeName || 'document'}.md`;
    window.document.body.appendChild(link);
    link.click();
    window.document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Top Document Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleBackClick()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to My Files</span>
          </button>

          <button
            type="button"
            onClick={() => setFolderPickerOpen(true)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Folder className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
            <span className="max-w-[160px] truncate">{currentFolderName}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Save state status */}
          <div className="flex items-center gap-1.5 px-2 text-xs tabular-nums">
            {saveStatus === 'saving' && (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span className="text-slate-600 dark:text-slate-300">Saving...</span>
              </>
            )}
            {saveStatus === 'saved' && (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span className="text-slate-500 dark:text-slate-400">
                  Saved · {formatRelativeTime(lastSavedAt)}
                </span>
              </>
            )}
            {saveStatus === 'unsaved' && (
              <span className="font-medium text-amber-600 dark:text-amber-400">
                Unsaved changes
              </span>
            )}
            {saveStatus === 'error' && (
              <span className="inline-flex items-center gap-1 font-medium text-red-600 dark:text-red-400">
                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{saveError || 'Save failed'}</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleManualSave}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Save</span>
          </button>

          <div
            role="group"
            aria-label="Document mode"
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
          >
            <button
              type="button"
              onClick={() => setMode('edit')}
              aria-pressed={mode === 'edit'}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                mode === 'edit'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              aria-pressed={mode === 'preview'}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                mode === 'preview'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Preview</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onToggleFavorite(doc.id)}
            aria-label={doc.isFavorite ? 'Remove document from favorites' : 'Add document to favorites'}
            className="rounded-lg border border-slate-200 p-2 text-slate-400 hover:bg-slate-50 hover:text-amber-500 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Star className={`h-4 w-4 ${doc.isFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleDownloadMarkdown}
            title="Download as Markdown (.md)"
            aria-label="Download document as Markdown"
            className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <Download className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onTrashDocument(doc.id)}
            aria-label="Move document to Recycle Bin"
            className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Formatting Toolbar (Edit Mode) */}
      {mode === 'edit' && (
        <div
          role="toolbar"
          aria-label="Document formatting toolbar"
          className="sticky top-2 z-20 flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 shadow-xs backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95"
        >
          <select
            aria-label="Text block style"
            defaultValue="p"
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'pre') {
                runRichCommand('formatBlock', '<pre>');
              } else {
                runRichCommand('formatBlock', `<${val}>`);
              }
            }}
            className="h-8 rounded-md border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="p">Paragraph</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
            <option value="blockquote">Block Quote</option>
            <option value="pre">Code Block</option>
          </select>

          <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runRichCommand('bold')}
            title="Bold (Ctrl+B)"
            aria-label="Bold"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Bold className="h-4 w-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runRichCommand('italic')}
            title="Italic (Ctrl+I)"
            aria-label="Italic"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Italic className="h-4 w-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runRichCommand('underline')}
            title="Underline (Ctrl+U)"
            aria-label="Underline"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Underline className="h-4 w-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runRichCommand('strikeThrough')}
            title="Strikethrough"
            aria-label="Strikethrough"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Strikethrough className="h-4 w-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runRichCommand('removeFormat')}
            title="Clear formatting"
            aria-label="Clear formatting"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RemoveFormatting className="h-4 w-4" />
          </button>

          <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runRichCommand('insertUnorderedList')}
            title="Bullet list"
            aria-label="Bullet list"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <List className="h-4 w-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runRichCommand('insertOrderedList')}
            title="Numbered list"
            aria-label="Numbered list"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ListOrdered className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              insertBlockAfterActive({
                id: makeBlockId('chk'),
                type: 'checklist',
                items: [{ id: makeBlockId('ci'), text: '', checked: false }],
              })
            }
            title="Insert checklist"
            aria-label="Insert checklist"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <CheckSquare className="h-4 w-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runRichCommand('formatBlock', '<blockquote>')}
            title="Block quote"
            aria-label="Block quote"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Quote className="h-4 w-4" />
          </button>

          <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runRichCommand('justifyLeft')}
            title="Align left"
            aria-label="Align left"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <AlignLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runRichCommand('justifyCenter')}
            title="Align center"
            aria-label="Align center"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <AlignCenter className="h-4 w-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => runRichCommand('justifyRight')}
            title="Align right"
            aria-label="Align right"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <AlignRight className="h-4 w-4" />
          </button>

          <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleOpenLinkModal}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Link</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setImageUploadError(null);
              setImageUploadProgress(null);
              setImageModalOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Insert Image</span>
          </button>
          <button
            type="button"
            onClick={() =>
              insertBlockAfterActive({
                id: makeBlockId('links'),
                type: 'links',
                heading: 'Useful Resources',
                items: [],
              })
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Links Block</span>
          </button>
          <button
            type="button"
            onClick={() =>
              insertBlockAfterActive({
                id: makeBlockId('div'),
                type: 'divider',
              })
            }
            title="Insert horizontal divider"
            aria-label="Insert horizontal divider"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Minus className="h-4 w-4" />
          </button>

          <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            title="Undo"
            aria-label="Undo"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            title="Redo"
            aria-label="Redo"
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Document Page Sheet */}
      <article className="mx-auto max-w-4xl rounded-xl border border-slate-200 bg-white px-6 py-8 sm:px-10 sm:py-10 dark:border-slate-800 dark:bg-slate-900">
        {/* Title & Subtitle */}
        <header className="border-b border-slate-100 pb-6 dark:border-slate-800">
          {mode === 'edit' ? (
            <>
              <input
                type="text"
                value={title}
                onChange={(e) =>
                  commitChange({ ...latestSnapshotRef.current, title: e.target.value })
                }
                placeholder="Document Title"
                aria-label="Document title"
                className="font-display w-full border-none bg-transparent text-3xl font-bold tracking-tight text-slate-900 placeholder-slate-300 focus:outline-none dark:text-slate-100 dark:placeholder-slate-600"
              />
              <input
                type="text"
                value={subtitle}
                onChange={(e) =>
                  commitChange({ ...latestSnapshotRef.current, subtitle: e.target.value })
                }
                placeholder="Add a subtitle or short description..."
                aria-label="Document subtitle"
                className="mt-2 w-full border-none bg-transparent text-base text-slate-500 placeholder-slate-300 focus:outline-none dark:text-slate-400 dark:placeholder-slate-600"
              />
            </>
          ) : (
            <>
              <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {title || 'Untitled Document'}
              </h1>
              {subtitle && (
                <p className="mt-2 text-base text-slate-500 dark:text-slate-400">{subtitle}</p>
              )}
            </>
          )}
        </header>

        {/* Document Blocks */}
        <div className="mt-6 space-y-2">
          {blocks.map((block) => {
            if (block.type === 'rich-text') {
              return mode === 'edit' ? (
                <RichTextBlockEditor
                  key={block.id}
                  blockId={block.id}
                  html={block.html}
                  syncVersion={syncVersion}
                  onChangeHtml={(id, nextHtml) => {
                    const nextBlocks = latestSnapshotRef.current.blocks.map((b) =>
                      b.id === id && b.type === 'rich-text' ? { ...b, html: nextHtml } : b
                    );
                    commitChange({ ...latestSnapshotRef.current, blocks: nextBlocks });
                  }}
                  onFocusBlock={(id, el) => {
                    activeRichBlockIdRef.current = id;
                    captureSelection(id, el);
                  }}
                  onSelectionChange={captureSelection}
                />
              ) : (
                <RichTextPreview key={block.id} html={block.html} />
              );
            }

            if (block.type === 'divider') {
              return (
                <div key={block.id} className="group relative my-6 flex items-center gap-3">
                  <hr className="flex-1 border-slate-200 dark:border-slate-800" />
                  {mode === 'edit' && (
                    <button
                      type="button"
                      onClick={() =>
                        commitChange({
                          ...latestSnapshotRef.current,
                          blocks: latestSnapshotRef.current.blocks.filter(
                            (b) => b.id !== block.id
                          ),
                        })
                      }
                      aria-label="Remove divider"
                      className="rounded p-1 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            }

            if (block.type === 'checklist') {
              return (
                <div
                  key={block.id}
                  className="my-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                >
                  <div className="space-y-2">
                    {block.items.map((item, idx) => (
                      <div key={item.id} className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={(e) => {
                            const nextBlocks = latestSnapshotRef.current.blocks.map((b) =>
                              b.id === block.id && b.type === 'checklist'
                                ? {
                                    ...b,
                                    items: b.items.map((ci) =>
                                      ci.id === item.id
                                        ? { ...ci, checked: e.target.checked }
                                        : ci
                                    ),
                                  }
                                : b
                            );
                            commitChange({ ...latestSnapshotRef.current, blocks: nextBlocks });
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        {mode === 'edit' ? (
                          <input
                            type="text"
                            value={item.text}
                            onChange={(e) => {
                              const nextBlocks = latestSnapshotRef.current.blocks.map((b) =>
                                b.id === block.id && b.type === 'checklist'
                                  ? {
                                      ...b,
                                      items: b.items.map((ci) =>
                                        ci.id === item.id ? { ...ci, text: e.target.value } : ci
                                      ),
                                    }
                                  : b
                              );
                              commitChange({ ...latestSnapshotRef.current, blocks: nextBlocks });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const newItem = {
                                  id: makeBlockId('ci'),
                                  text: '',
                                  checked: false,
                                };
                                const nextBlocks = latestSnapshotRef.current.blocks.map((b) => {
                                  if (b.id !== block.id || b.type !== 'checklist') return b;
                                  const nextItems = [...b.items];
                                  nextItems.splice(idx + 1, 0, newItem);
                                  return { ...b, items: nextItems };
                                });
                                commitChange({ ...latestSnapshotRef.current, blocks: nextBlocks });
                              }
                            }}
                            placeholder="Checklist item..."
                            className={`flex-1 bg-transparent text-sm focus:outline-none ${
                              item.checked
                                ? 'text-slate-400 line-through dark:text-slate-500'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          />
                        ) : (
                          <span
                            className={`flex-1 text-sm ${
                              item.checked
                                ? 'text-slate-400 line-through dark:text-slate-500'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {item.text || 'Untitled item'}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  {mode === 'edit' && (
                    <div className="mt-3 flex items-center justify-between border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          const nextBlocks = latestSnapshotRef.current.blocks.map((b) =>
                            b.id === block.id && b.type === 'checklist'
                              ? {
                                  ...b,
                                  items: [
                                    ...b.items,
                                    { id: makeBlockId('ci'), text: '', checked: false },
                                  ],
                                }
                              : b
                          );
                          commitChange({ ...latestSnapshotRef.current, blocks: nextBlocks });
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add item</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          commitChange({
                            ...latestSnapshotRef.current,
                            blocks: latestSnapshotRef.current.blocks.filter(
                              (b) => b.id !== block.id
                            ),
                          })
                        }
                        className="text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400"
                      >
                        Remove checklist
                      </button>
                    </div>
                  )}
                </div>
              );
            }

            if (block.type === 'image') {
              return (
                <InlineImageCard
                  key={block.id}
                  uid={uid}
                  block={block}
                  authorizedImages={authorizedImages}
                  readOnly={mode === 'preview'}
                  onUpdate={(updates) => {
                    const nextBlocks = latestSnapshotRef.current.blocks.map((b) =>
                      b.id === block.id && b.type === 'image' ? { ...b, ...updates } : b
                    );
                    commitChange({ ...latestSnapshotRef.current, blocks: nextBlocks });
                  }}
                  onRemove={() =>
                    commitChange({
                      ...latestSnapshotRef.current,
                      blocks: latestSnapshotRef.current.blocks.filter((b) => b.id !== block.id),
                    })
                  }
                />
              );
            }

            if (block.type === 'links') {
              return (
                <LinksBlockCard
                  key={block.id}
                  block={block}
                  readOnly={mode === 'preview'}
                  onUpdate={(updates) => {
                    const nextBlocks = latestSnapshotRef.current.blocks.map((b) =>
                      b.id === block.id && b.type === 'links' ? { ...b, ...updates } : b
                    );
                    commitChange({ ...latestSnapshotRef.current, blocks: nextBlocks });
                  }}
                  onRemoveBlock={() =>
                    commitChange({
                      ...latestSnapshotRef.current,
                      blocks: latestSnapshotRef.current.blocks.filter((b) => b.id !== block.id),
                    })
                  }
                />
              );
            }

            return null;
          })}
        </div>
      </article>

      {/* Destination Folder Picker Modal */}
      <FolderPickerModal
        open={folderPickerOpen}
        onClose={() => setFolderPickerOpen(false)}
        title="Choose Document Folder"
        description="Select where this StoreBet document is organized."
        confirmLabel="Move Document"
        folders={folders}
        initialFolderId={folderId}
        onConfirm={(nextFolderId) => {
          commitChange({ ...latestSnapshotRef.current, folderId: nextFolderId });
        }}
      />

      {/* Insert Hyperlink Modal */}
      <Modal
        open={linkModalOpen}
        onClose={() => setLinkModalOpen(false)}
        title="Insert Hyperlink"
        description="Add a validated http:// or https:// web link at the cursor."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleInsertInlineLink} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Display Text
            </label>
            <input
              type="text"
              value={linkText}
              onChange={(e) => setLinkText(e.target.value)}
              placeholder="e.g. Project Documentation"
              className={`mt-1 h-10 px-3 ${STOREBET_FIELD_CLASS}`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Web URL
            </label>
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value);
                setLinkError(null);
              }}
              placeholder="https://example.com"
              autoFocus
              className={`mt-1 h-10 px-3 ${STOREBET_FIELD_CLASS}`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Description (optional)
            </label>
            <input
              type="text"
              value={linkDesc}
              onChange={(e) => setLinkDesc(e.target.value)}
              placeholder="Tooltip or short note"
              className={`mt-1 h-10 px-3 ${STOREBET_FIELD_CLASS}`}
            />
          </div>

          {linkError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">{linkError}</p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLinkModalOpen(false)}
              className="min-h-10 rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-10 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Insert Link
            </button>
          </div>
        </form>
      </Modal>

      {/* Insert Image Modal */}
      <Modal
        open={imageModalOpen}
        onClose={() => setImageModalOpen(false)}
        title="Insert Image into Document"
        description="Upload a private image or insert an existing image from your StoreBet workspace."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setImageTab('upload')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                imageTab === 'upload'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              Upload from Device
            </button>
            <button
              type="button"
              onClick={() => setImageTab('library')}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                imageTab === 'library'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              From StoreBet ({authorizedImages.length})
            </button>
          </div>

          {imageTab === 'upload' ? (
            <div className="space-y-3">
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleUploadImageFile(file);
                    e.target.value = '';
                  }
                }}
              />

              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center transition-colors hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-950/60 dark:hover:border-blue-500"
              >
                <Upload className="h-7 w-7 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <p className="mt-2.5 text-sm font-medium text-slate-800 dark:text-slate-200">
                  Choose an image to insert
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  PNG, JPG, WebP, or GIF up to 10 MB
                </p>
              </button>

              {imageUploadProgress !== null && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-slate-500 tabular-nums">
                    <span>Uploading image...</span>
                    <span>{imageUploadProgress}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{ width: `${imageUploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {imageUploadError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  {imageUploadError}
                </p>
              )}
            </div>
          ) : authorizedImages.length === 0 ? (
            <div className="rounded-xl border border-slate-200 px-6 py-10 text-center dark:border-slate-800">
              <ImageIcon className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                No uploaded images in your workspace yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Upload an image from your device or via My Files first.
              </p>
            </div>
          ) : (
            <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {authorizedImages.map((imgFile) => (
                <button
                  key={imgFile.id}
                  type="button"
                  onClick={() => handleInsertExistingStoreBetImage(imgFile)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <ImageIcon className="h-4 w-4 shrink-0 text-sky-500" aria-hidden="true" />
                    <span className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                      {imgFile.name}
                    </span>
                  </span>
                  <span className="text-xs font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                    Insert
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* Unsaved Changes Warning */}
      <ConfirmDialog
        open={unsavedConfirmOpen}
        onClose={() => setUnsavedConfirmOpen(false)}
        onConfirm={() => {
          setUnsavedConfirmOpen(false);
          onBack();
        }}
        title="Leave with unsaved changes?"
        message="Some edits have not been saved yet. Leaving now will discard unsaved changes."
        confirmLabel="Discard & Leave"
        cancelLabel="Stay in Editor"
      />
    </div>
  );
};
