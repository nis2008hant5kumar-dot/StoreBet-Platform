import type {
  AccountOnboardingProfile,
  ActivityLog,
  DocumentBlock,
  DocumentRecord,
  FileItem,
  FolderItem,
  MediaAssetRecord,
  NoteItem,
  ShareRecord,
} from '../types/storebet';
import { sanitizeLoadedAccountProfile } from './onboardingValidation';
import { sanitizeRichHtml, sanitizeWebUrl } from './sanitize';

export const DEFAULT_PLAN_LABEL = 'Personal Vault';
export const DEFAULT_QUOTA_BYTES = 15 * 1024 * 1024 * 1024; // 15 GB

const WORKSPACE_STORAGE_PREFIX = 'storebet:workspace:v1:';

export interface WorkspaceState {
  accountProfile: AccountOnboardingProfile | null;
  folders: FolderItem[];
  files: FileItem[];
  documents: DocumentRecord[];
  mediaAssets: MediaAssetRecord[];
  notes: NoteItem[];
  shares: ShareRecord[];
  activityLogs: ActivityLog[];
}

export function createEmptyWorkspace(): WorkspaceState {
  return {
    accountProfile: null,
    folders: [],
    files: [],
    documents: [],
    mediaAssets: [],
    notes: [],
    shares: [],
    activityLogs: [],
  };
}

function getWorkspaceStorageKey(uid: string): string {
  return `${WORKSPACE_STORAGE_PREFIX}${uid}`;
}

function isRecordOwnedBy(item: unknown, uid: string): boolean {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as { ownerId?: unknown; id?: unknown };
  return typeof candidate.id === 'string' && candidate.ownerId === uid;
}

function sanitizeLoadedFile(file: FileItem): FileItem {
  const hasStaleBlobUrl =
    typeof file.thumbnailUrl === 'string' && file.thumbnailUrl.startsWith('blob:');

  return {
    ...file,
    sizeBytes:
      typeof file.sizeBytes === 'number' && Number.isFinite(file.sizeBytes) && file.sizeBytes >= 0
        ? file.sizeBytes
        : 0,
    thumbnailUrl: hasStaleBlobUrl ? undefined : file.thumbnailUrl,
  };
}

export function sanitizeDocumentBlocks(blocks: DocumentBlock[]): DocumentBlock[] {
  if (!Array.isArray(blocks)) return [];
  const cleanBlocks: DocumentBlock[] = [];

  for (const block of blocks) {
    if (!block || typeof block !== 'object' || typeof block.id !== 'string') continue;

    if (block.type === 'rich-text') {
      cleanBlocks.push({
        id: block.id,
        type: 'rich-text',
        html: sanitizeRichHtml(typeof block.html === 'string' ? block.html : ''),
      });
    } else if (block.type === 'divider') {
      cleanBlocks.push({ id: block.id, type: 'divider' });
    } else if (block.type === 'checklist') {
      const items = Array.isArray(block.items)
        ? block.items
            .filter((i) => i && typeof i.id === 'string')
            .map((i) => ({
              id: i.id,
              text: typeof i.text === 'string' ? i.text : '',
              checked: Boolean(i.checked),
            }))
        : [];
      cleanBlocks.push({ id: block.id, type: 'checklist', items });
    } else if (block.type === 'image') {
      if (typeof block.assetId !== 'string' || !block.assetId) continue;
      const width =
        typeof block.widthPercent === 'number' && Number.isFinite(block.widthPercent)
          ? Math.min(100, Math.max(25, Math.round(block.widthPercent)))
          : 100;
      const align =
        block.align === 'left' || block.align === 'center' || block.align === 'right'
          ? block.align
          : 'center';
      const safeDownloadUrl = sanitizeWebUrl(block.downloadURL) ?? undefined;
      const safeStoragePath =
        typeof block.storagePath === 'string' &&
        !block.storagePath.includes('..') &&
        block.storagePath.startsWith('user_uploads/')
          ? block.storagePath
          : undefined;
      cleanBlocks.push({
        id: block.id,
        type: 'image',
        assetId: block.assetId,
        fileName: typeof block.fileName === 'string' ? block.fileName : 'Image',
        ...(safeDownloadUrl ? { downloadURL: safeDownloadUrl } : {}),
        ...(safeStoragePath ? { storagePath: safeStoragePath } : {}),
        caption: typeof block.caption === 'string' ? block.caption : '',
        alt: typeof block.alt === 'string' ? block.alt : '',
        widthPercent: width,
        align,
      });
    } else if (block.type === 'links') {
      const items = Array.isArray(block.items)
        ? block.items
            .map((item) => {
              if (!item || typeof item.id !== 'string') return null;
              const safeUrl = sanitizeWebUrl(item.url);
              if (!safeUrl) return null;
              return {
                id: item.id,
                title: typeof item.title === 'string' ? item.title : safeUrl,
                url: safeUrl,
                description: typeof item.description === 'string' ? item.description : '',
                category: typeof item.category === 'string' ? item.category : '',
              };
            })
            .filter((x): x is NonNullable<typeof x> => x !== null)
        : [];
      cleanBlocks.push({
        id: block.id,
        type: 'links',
        heading: typeof block.heading === 'string' ? block.heading : 'Useful Resources',
        items,
      });
    }
  }

  return cleanBlocks;
}

function sanitizeLoadedDocument(doc: DocumentRecord): DocumentRecord {
  return {
    ...doc,
    title: typeof doc.title === 'string' ? doc.title : 'Untitled Document',
    subtitle: typeof doc.subtitle === 'string' ? doc.subtitle : '',
    blocks: sanitizeDocumentBlocks(doc.blocks),
  };
}

export function loadUserWorkspace(uid: string): WorkspaceState {
  if (!uid || typeof window === 'undefined') {
    return createEmptyWorkspace();
  }

  try {
    const raw = window.localStorage.getItem(getWorkspaceStorageKey(uid));
    if (!raw) {
      return createEmptyWorkspace();
    }

    const parsed = JSON.parse(raw) as Partial<WorkspaceState> | null;
    if (!parsed || typeof parsed !== 'object') {
      return createEmptyWorkspace();
    }

    const accountProfile = sanitizeLoadedAccountProfile(parsed.accountProfile, uid);

    const folders = Array.isArray(parsed.folders)
      ? parsed.folders.filter((item): item is FolderItem => isRecordOwnedBy(item, uid))
      : [];

    const files = Array.isArray(parsed.files)
      ? parsed.files
          .filter((item): item is FileItem => isRecordOwnedBy(item, uid))
          .map(sanitizeLoadedFile)
      : [];

    const documents = Array.isArray(parsed.documents)
      ? parsed.documents
          .filter((item): item is DocumentRecord => isRecordOwnedBy(item, uid))
          .map(sanitizeLoadedDocument)
      : [];

    const mediaAssets = Array.isArray(parsed.mediaAssets)
      ? parsed.mediaAssets.filter((item): item is MediaAssetRecord => isRecordOwnedBy(item, uid))
      : [];

    const notes = Array.isArray(parsed.notes)
      ? parsed.notes.filter((item): item is NoteItem => isRecordOwnedBy(item, uid))
      : [];

    const shares = Array.isArray(parsed.shares)
      ? parsed.shares.filter((item): item is ShareRecord => isRecordOwnedBy(item, uid))
      : [];

    const activityLogs = Array.isArray(parsed.activityLogs)
      ? parsed.activityLogs.filter(
          (item): item is ActivityLog =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as ActivityLog).id === 'string' &&
            typeof (item as ActivityLog).action === 'string'
        )
      : [];

    return {
      accountProfile,
      folders,
      files,
      documents,
      mediaAssets,
      notes,
      shares,
      activityLogs,
    };
  } catch {
    return createEmptyWorkspace();
  }
}

export function saveUserWorkspace(
  uid: string,
  state: WorkspaceState
): { ok: true } | { ok: false; error: string } {
  if (!uid) {
    return { ok: false, error: 'Authentication required to save workspace data.' };
  }
  if (typeof window === 'undefined') {
    return { ok: true };
  }

  try {
    const sanitizedProfile = sanitizeLoadedAccountProfile(state.accountProfile, uid);
    const sanitized: WorkspaceState = {
      accountProfile: sanitizedProfile,
      folders: state.folders.filter((item) => item.ownerId === uid),
      files: state.files
        .filter((item) => item.ownerId === uid)
        .map((file) => ({
          ...file,
          thumbnailUrl:
            file.thumbnailUrl && file.thumbnailUrl.startsWith('blob:')
              ? undefined
              : file.thumbnailUrl,
        })),
      documents: state.documents
        .filter((item) => item.ownerId === uid)
        .map(sanitizeLoadedDocument),
      mediaAssets: state.mediaAssets.filter((item) => item.ownerId === uid),
      notes: state.notes.filter((item) => item.ownerId === uid),
      shares: state.shares.filter((item) => item.ownerId === uid),
      activityLogs: state.activityLogs.slice(0, 100),
    };

    window.localStorage.setItem(getWorkspaceStorageKey(uid), JSON.stringify(sanitized));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Browser storage quota exceeded while saving workspace.',
    };
  }
}

export function revokeFileObjectUrls(files: FileItem[]): void {
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return;
  for (const file of files) {
    if (file.thumbnailUrl && file.thumbnailUrl.startsWith('blob:')) {
      URL.revokeObjectURL(file.thumbnailUrl);
    }
  }
}
