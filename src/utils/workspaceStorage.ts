import type {
  ActivityLog,
  FileItem,
  FolderItem,
  NoteItem,
  ShareRecord,
} from '../types/storebet';

export const DEFAULT_PLAN_LABEL = 'Personal Vault';
export const DEFAULT_QUOTA_BYTES = 15 * 1024 * 1024 * 1024; // 15 GB

const WORKSPACE_STORAGE_PREFIX = 'storebet:workspace:v1:';

export interface WorkspaceState {
  folders: FolderItem[];
  files: FileItem[];
  notes: NoteItem[];
  shares: ShareRecord[];
  activityLogs: ActivityLog[];
}

export function createEmptyWorkspace(): WorkspaceState {
  return {
    folders: [],
    files: [],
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
  // Object URLs (blob:...) created in a previous browser session are invalid after reload.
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

    const folders = Array.isArray(parsed.folders)
      ? parsed.folders.filter((item): item is FolderItem => isRecordOwnedBy(item, uid))
      : [];

    const files = Array.isArray(parsed.files)
      ? parsed.files
          .filter((item): item is FileItem => isRecordOwnedBy(item, uid))
          .map(sanitizeLoadedFile)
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

    return { folders, files, notes, shares, activityLogs };
  } catch {
    return createEmptyWorkspace();
  }
}

export function saveUserWorkspace(uid: string, state: WorkspaceState): void {
  if (!uid || typeof window === 'undefined') return;

  try {
    const sanitized: WorkspaceState = {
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
      notes: state.notes.filter((item) => item.ownerId === uid),
      shares: state.shares.filter((item) => item.ownerId === uid),
      activityLogs: state.activityLogs.slice(0, 100),
    };

    window.localStorage.setItem(getWorkspaceStorageKey(uid), JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota or private-browsing write errors gracefully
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
