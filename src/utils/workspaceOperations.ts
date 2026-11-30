import type {
  ActivityLog,
  DocumentBlock,
  DocumentRecord,
  FileItem,
  MediaAssetRecord,
} from '../types/storebet';
import { calculateStorageBreakdown } from './formatters';
import { htmlToPlainText } from './sanitize';
import { type WorkspaceState, sanitizeDocumentBlocks } from './workspaceStorage';

export function computeDocumentByteSize(doc: Pick<DocumentRecord, 'title' | 'subtitle' | 'blocks'>): number {
  const payload = JSON.stringify({
    title: doc.title,
    subtitle: doc.subtitle,
    blocks: doc.blocks,
  });
  return new TextEncoder().encode(payload).length;
}

export function getAuthorizedFolder(
  state: WorkspaceState,
  uid: string,
  folderId: string | null
): { ok: true } | { ok: false; error: string } {
  if (!uid) return { ok: false, error: 'Authentication required.' };
  if (folderId === null) return { ok: true };
  const folder = state.folders.find((f) => f.id === folderId);
  if (!folder || folder.ownerId !== uid || folder.isTrashed) {
    return { ok: false, error: 'Selected destination folder is invalid or unauthorized.' };
  }
  return { ok: true };
}

export function collectOrphanedMediaAssetIds(state: WorkspaceState): string[] {
  const referencedIds = new Set<string>();
  for (const file of state.files) {
    if (file.mediaAssetId) referencedIds.add(file.mediaAssetId);
  }
  for (const doc of state.documents) {
    for (const block of doc.blocks) {
      if (block.type === 'image' && block.assetId) {
        referencedIds.add(block.assetId);
      }
    }
  }
  return state.mediaAssets
    .filter((asset) => !referencedIds.has(asset.id))
    .map((asset) => asset.id);
}

export function createDocumentInWorkspace(
  state: WorkspaceState,
  uid: string,
  actorName: string,
  options: {
    title?: string;
    subtitle?: string;
    folderId: string | null;
    quotaBytes: number;
  }
):
  | { ok: true; nextState: WorkspaceState; document: DocumentRecord; file: FileItem }
  | { ok: false; error: string } {
  const folderCheck = getAuthorizedFolder(state, uid, options.folderId);
  if (!folderCheck.ok) return folderCheck;

  const now = new Date().toISOString();
  const docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const fileId = `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const title = (options.title || '').trim() || 'Untitled Document';
  const subtitle = (options.subtitle || '').trim();
  const initialBlocks: DocumentBlock[] = [
    {
      id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'rich-text',
      html: '<p></p>',
    },
  ];

  const doc: DocumentRecord = {
    id: docId,
    ownerId: uid,
    folderId: options.folderId,
    title,
    subtitle,
    blocks: initialBlocks,
    isFavorite: false,
    isTrashed: false,
    trashedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  const sizeBytes = computeDocumentByteSize(doc);
  const currentUsed = calculateStorageBreakdown(state.files, state.mediaAssets).totalBytes;
  if (currentUsed + sizeBytes > options.quotaBytes) {
    return { ok: false, error: 'Storage quota exceeded. Free space before creating a document.' };
  }

  const fileItem: FileItem = {
    id: fileId,
    ownerId: uid,
    folderId: options.folderId,
    name: title,
    extension: 'sbdoc',
    mimeType: 'application/vnd.storebet.document+json',
    category: 'document',
    kind: 'document',
    documentId: docId,
    sizeBytes,
    storagePath: `users/${uid}/documents/${docId}`,
    isFavorite: false,
    isShared: false,
    isTrashed: false,
    trashedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  const logEntry: ActivityLog = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    actorName,
    action: 'created_document',
    targetName: title,
    targetType: 'document',
    timestamp: now,
  };

  return {
    ok: true,
    document: doc,
    file: fileItem,
    nextState: {
      ...state,
      documents: [doc, ...state.documents],
      files: [fileItem, ...state.files],
      activityLogs: [logEntry, ...state.activityLogs],
    },
  };
}

export function updateDocumentInWorkspace(
  state: WorkspaceState,
  uid: string,
  payload: {
    id: string;
    title: string;
    subtitle: string;
    folderId: string | null;
    blocks: DocumentBlock[];
    isFavorite?: boolean;
  },
  quotaBytes: number
):
  | { ok: true; nextState: WorkspaceState; document: DocumentRecord; orphanedAssetIds: string[] }
  | { ok: false; error: string } {
  if (!uid) return { ok: false, error: 'Authentication required.' };

  const existingDoc = state.documents.find((d) => d.id === payload.id);
  if (!existingDoc || existingDoc.ownerId !== uid) {
    return { ok: false, error: 'Unauthorized or missing document.' };
  }

  const folderCheck = getAuthorizedFolder(state, uid, payload.folderId);
  if (!folderCheck.ok) return folderCheck;

  const cleanBlocks = sanitizeDocumentBlocks(payload.blocks);
  const cleanTitle = payload.title.trim() || 'Untitled Document';
  const cleanSubtitle = payload.subtitle;
  const now = new Date().toISOString();

  const updatedDoc: DocumentRecord = {
    ...existingDoc,
    title: cleanTitle,
    subtitle: cleanSubtitle,
    folderId: payload.folderId,
    blocks: cleanBlocks.length > 0 ? cleanBlocks : [{ id: `blk-${Date.now()}`, type: 'rich-text', html: '<p></p>' }],
    isFavorite: payload.isFavorite ?? existingDoc.isFavorite,
    updatedAt: now,
  };

  const nextSize = computeDocumentByteSize(updatedDoc);
  const existingFile = state.files.find((f) => f.documentId === existingDoc.id && f.ownerId === uid);
  const currentTotal = calculateStorageBreakdown(state.files, state.mediaAssets).totalBytes;
  const delta = nextSize - (existingFile?.sizeBytes ?? 0);
  if (delta > 0 && currentTotal + delta > quotaBytes) {
    return { ok: false, error: 'Storage quota exceeded. Cannot save additional content.' };
  }

  const nextDocuments = state.documents.map((d) => (d.id === updatedDoc.id ? updatedDoc : d));
  const nextFiles = state.files.map((f) =>
    f.documentId === updatedDoc.id && f.ownerId === uid
      ? {
          ...f,
          name: cleanTitle,
          folderId: payload.folderId,
          sizeBytes: nextSize,
          isFavorite: updatedDoc.isFavorite,
          updatedAt: now,
        }
      : f
  );

  const preliminaryState: WorkspaceState = {
    ...state,
    documents: nextDocuments,
    files: nextFiles,
  };

  const orphanedAssetIds = collectOrphanedMediaAssetIds(preliminaryState);
  const orphanedSet = new Set(orphanedAssetIds);
  const prunedMediaAssets = state.mediaAssets.filter((a) => !orphanedSet.has(a.id));

  return {
    ok: true,
    document: updatedDoc,
    orphanedAssetIds,
    nextState: {
      ...preliminaryState,
      mediaAssets: prunedMediaAssets,
    },
  };
}

export function registerDocumentMediaAsset(
  state: WorkspaceState,
  uid: string,
  asset: MediaAssetRecord,
  quotaBytes: number
): { ok: true; nextState: WorkspaceState } | { ok: false; error: string } {
  if (!uid || asset.ownerId !== uid) {
    return { ok: false, error: 'Unauthorized media upload.' };
  }
  const existing = state.mediaAssets.some((a) => a.id === asset.id);
  if (existing) {
    return { ok: true, nextState: state };
  }
  const currentTotal = calculateStorageBreakdown(state.files, state.mediaAssets).totalBytes;
  if (currentTotal + asset.sizeBytes > quotaBytes) {
    return { ok: false, error: 'Storage quota exceeded for image upload.' };
  }
  return {
    ok: true,
    nextState: {
      ...state,
      mediaAssets: [asset, ...state.mediaAssets],
    },
  };
}

export function bulkMoveFilesInWorkspace(
  state: WorkspaceState,
  uid: string,
  actorName: string,
  fileIds: string[],
  targetFolderId: string | null
): {
  ok: boolean;
  nextState: WorkspaceState;
  movedCount: number;
  rejectedCount: number;
  error?: string;
} {
  const folderCheck = getAuthorizedFolder(state, uid, targetFolderId);
  if (!folderCheck.ok) {
    return {
      ok: false,
      nextState: state,
      movedCount: 0,
      rejectedCount: fileIds.length,
      error: folderCheck.error,
    };
  }

  const targetIdSet = new Set(fileIds);
  const authorizedIds = new Set<string>();
  const authorizedDocIds = new Set<string>();
  let rejectedCount = 0;

  for (const id of targetIdSet) {
    const file = state.files.find((f) => f.id === id);
    if (!file || file.ownerId !== uid || file.isTrashed) {
      rejectedCount += 1;
    } else {
      authorizedIds.add(id);
      if (file.documentId) authorizedDocIds.add(file.documentId);
    }
  }

  if (authorizedIds.size === 0) {
    return {
      ok: false,
      nextState: state,
      movedCount: 0,
      rejectedCount,
      error: 'No authorized files selected to move.',
    };
  }

  const now = new Date().toISOString();
  const destLabel =
    targetFolderId === null
      ? 'My Files'
      : state.folders.find((f) => f.id === targetFolderId)?.name || 'Folder';

  const logEntry: ActivityLog = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    actorName,
    action: 'moved',
    targetName: `${authorizedIds.size} ${authorizedIds.size === 1 ? 'item' : 'items'} to ${destLabel}`,
    targetType: 'file',
    timestamp: now,
  };

  return {
    ok: rejectedCount === 0,
    movedCount: authorizedIds.size,
    rejectedCount,
    nextState: {
      ...state,
      files: state.files.map((f) =>
        authorizedIds.has(f.id) ? { ...f, folderId: targetFolderId, updatedAt: now } : f
      ),
      documents: state.documents.map((d) =>
        authorizedDocIds.has(d.id) && d.ownerId === uid
          ? { ...d, folderId: targetFolderId, updatedAt: now }
          : d
      ),
      activityLogs: [logEntry, ...state.activityLogs],
    },
  };
}

export function bulkTrashFilesInWorkspace(
  state: WorkspaceState,
  uid: string,
  actorName: string,
  fileIds: string[]
): {
  ok: boolean;
  nextState: WorkspaceState;
  trashedCount: number;
  rejectedCount: number;
  error?: string;
} {
  if (!uid) {
    return {
      ok: false,
      nextState: state,
      trashedCount: 0,
      rejectedCount: fileIds.length,
      error: 'Authentication required.',
    };
  }

  const targetIdSet = new Set(fileIds);
  const authorizedIds = new Set<string>();
  const authorizedDocIds = new Set<string>();
  const trashedNames: string[] = [];
  let rejectedCount = 0;

  for (const id of targetIdSet) {
    const file = state.files.find((f) => f.id === id);
    if (!file || file.ownerId !== uid || file.isTrashed) {
      rejectedCount += 1;
    } else {
      authorizedIds.add(id);
      trashedNames.push(file.name);
      if (file.documentId) authorizedDocIds.add(file.documentId);
    }
  }

  if (authorizedIds.size === 0) {
    return {
      ok: false,
      nextState: state,
      trashedCount: 0,
      rejectedCount,
      error: 'No authorized files found to move to Recycle Bin.',
    };
  }

  const now = new Date().toISOString();
  const logEntry: ActivityLog = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    actorName,
    action: 'moved_to_bin',
    targetName:
      trashedNames.length === 1 ? trashedNames[0] : `${trashedNames.length} items`,
    targetType: 'file',
    timestamp: now,
  };

  return {
    ok: rejectedCount === 0,
    trashedCount: authorizedIds.size,
    rejectedCount,
    nextState: {
      ...state,
      files: state.files.map((f) =>
        authorizedIds.has(f.id) ? { ...f, isTrashed: true, trashedAt: now } : f
      ),
      documents: state.documents.map((d) =>
        authorizedDocIds.has(d.id) && d.ownerId === uid
          ? { ...d, isTrashed: true, trashedAt: now }
          : d
      ),
      activityLogs: [logEntry, ...state.activityLogs],
    },
  };
}

export function bulkDeleteFilesPermanentlyInWorkspace(
  state: WorkspaceState,
  uid: string,
  actorName: string,
  fileIds: string[]
): {
  ok: boolean;
  nextState: WorkspaceState;
  deletedFiles: FileItem[];
  rejectedCount: number;
  orphanedAssetIds: string[];
  error?: string;
} {
  if (!uid) {
    return {
      ok: false,
      nextState: state,
      deletedFiles: [],
      rejectedCount: fileIds.length,
      orphanedAssetIds: [],
      error: 'Authentication required.',
    };
  }

  const targetIdSet = new Set(fileIds);
  const deletedFiles: FileItem[] = [];
  const authorizedIds = new Set<string>();
  const authorizedDocIds = new Set<string>();
  let rejectedCount = 0;

  for (const id of targetIdSet) {
    const file = state.files.find((f) => f.id === id);
    if (!file || file.ownerId !== uid) {
      rejectedCount += 1;
    } else {
      authorizedIds.add(id);
      deletedFiles.push(file);
      if (file.documentId) authorizedDocIds.add(file.documentId);
    }
  }

  if (authorizedIds.size === 0) {
    return {
      ok: false,
      nextState: state,
      deletedFiles: [],
      rejectedCount,
      orphanedAssetIds: [],
      error: 'No authorized files found to permanently delete.',
    };
  }

  const preliminaryState: WorkspaceState = {
    ...state,
    files: state.files.filter((f) => !authorizedIds.has(f.id)),
    documents: state.documents.filter(
      (d) => !(authorizedDocIds.has(d.id) && d.ownerId === uid)
    ),
  };

  const orphanedAssetIds = collectOrphanedMediaAssetIds(preliminaryState);
  const orphanedSet = new Set(orphanedAssetIds);
  const now = new Date().toISOString();

  const logEntry: ActivityLog = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    actorName,
    action: 'deleted_permanently',
    targetName:
      deletedFiles.length === 1 ? deletedFiles[0].name : `${deletedFiles.length} items`,
    targetType: 'file',
    timestamp: now,
  };

  return {
    ok: rejectedCount === 0,
    deletedFiles,
    rejectedCount,
    orphanedAssetIds,
    nextState: {
      ...preliminaryState,
      mediaAssets: state.mediaAssets.filter((a) => !orphanedSet.has(a.id)),
      activityLogs: [logEntry, ...state.activityLogs],
    },
  };
}

export function documentMatchesSearch(doc: DocumentRecord, query: string): boolean {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (doc.title.toLowerCase().includes(q)) return true;
  if (doc.subtitle.toLowerCase().includes(q)) return true;
  for (const block of doc.blocks) {
    if (block.type === 'rich-text' && htmlToPlainText(block.html).toLowerCase().includes(q)) {
      return true;
    }
    if (
      block.type === 'checklist' &&
      block.items.some((i) => i.text.toLowerCase().includes(q))
    ) {
      return true;
    }
    if (block.type === 'image' && block.caption.toLowerCase().includes(q)) {
      return true;
    }
    if (
      block.type === 'links' &&
      (block.heading.toLowerCase().includes(q) ||
        block.items.some(
          (l) =>
            l.title.toLowerCase().includes(q) ||
            l.url.toLowerCase().includes(q) ||
            l.description.toLowerCase().includes(q) ||
            l.category.toLowerCase().includes(q)
        ))
    ) {
      return true;
    }
  }
  return false;
}

export function exportDocumentAsMarkdown(doc: DocumentRecord): string {
  const parts: string[] = [`# ${doc.title}`];
  if (doc.subtitle.trim()) {
    parts.push(`*${doc.subtitle.trim()}*`);
  }
  for (const block of doc.blocks) {
    if (block.type === 'rich-text') {
      const text = htmlToPlainText(block.html);
      if (text) parts.push(text);
    } else if (block.type === 'divider') {
      parts.push('---');
    } else if (block.type === 'checklist') {
      parts.push(
        block.items.map((i) => `- [${i.checked ? 'x' : ' '}] ${i.text}`).join('\n')
      );
    } else if (block.type === 'image') {
      parts.push(`![${block.alt || block.fileName}](${block.fileName})${block.caption ? `\n*${block.caption}*` : ''}`);
    } else if (block.type === 'links') {
      parts.push(
        `## ${block.heading}\n` +
          block.items
            .map(
              (l) =>
                `- [${l.title}](${l.url})${l.category ? ` (${l.category})` : ''}${l.description ? ` — ${l.description}` : ''}`
            )
            .join('\n')
      );
    }
  }
  return parts.join('\n\n');
}
