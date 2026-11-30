import type { FileCategory, FileItem, MediaAssetRecord } from '../types/storebet';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const value = bytes / Math.pow(k, i);
  const decimals = i === 0 ? 0 : value >= 100 ? 0 : 1;
  return `${value.toFixed(decimals)} ${sizes[i]}`;
}

export function formatShortDate(isoString: string): string {
  const date = new Date(isoString);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function formatRelativeTime(isoString: string): string {
  const date = new Date(isoString);
  const diffMs = Date.now() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatShortDate(isoString);
}

export function getCategoryLabel(category: FileCategory, kind?: FileItem['kind']): string {
  if (kind === 'document') {
    return 'StoreBet Doc';
  }
  switch (category) {
    case 'document':
      return 'Document';
    case 'image':
      return 'Image';
    case 'video':
      return 'Video';
    case 'audio':
      return 'Audio';
    case 'archive':
      return 'Archive';
    case 'code':
      return 'Code';
  }
}

export interface CategoryUsage {
  category: string;
  bytes: number;
  colorClass: string;
  count: number;
}

function safeSize(sizeBytes: number): number {
  return Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : 0;
}

export function calculateStorageBreakdown(
  files: FileItem[],
  mediaAssets: MediaAssetRecord[] = []
): {
  activeBytes: number;
  trashedBytes: number;
  totalBytes: number;
  categories: CategoryUsage[];
} {
  const activeFiles = files.filter((f) => !f.isTrashed);
  const trashedFiles = files.filter((f) => f.isTrashed);
  const fileMediaAssetIds = new Set(
    files.map((f) => f.mediaAssetId).filter((id): id is string => Boolean(id))
  );

  // Deduplicate inline document media assets so referencing an image never double-counts it
  const seenAssetIds = new Set<string>();
  const standaloneMediaAssets: MediaAssetRecord[] = [];
  for (const asset of mediaAssets) {
    if (seenAssetIds.has(asset.id)) continue;
    seenAssetIds.add(asset.id);
    if (!fileMediaAssetIds.has(asset.id)) {
      standaloneMediaAssets.push(asset);
    }
  }

  const totals: Record<string, { bytes: number; count: number }> = {
    Documents: { bytes: 0, count: 0 },
    Photos: { bytes: 0, count: 0 },
    Media: { bytes: 0, count: 0 },
    Archives: { bytes: 0, count: 0 },
  };

  for (const file of activeFiles) {
    const size = safeSize(file.sizeBytes);
    if (file.category === 'document' || file.category === 'code') {
      totals.Documents.bytes += size;
      totals.Documents.count += 1;
    } else if (file.category === 'image') {
      totals.Photos.bytes += size;
      totals.Photos.count += 1;
    } else if (file.category === 'video' || file.category === 'audio') {
      totals.Media.bytes += size;
      totals.Media.count += 1;
    } else {
      totals.Archives.bytes += size;
      totals.Archives.count += 1;
    }
  }

  for (const asset of standaloneMediaAssets) {
    const size = safeSize(asset.sizeBytes);
    totals.Photos.bytes += size;
    totals.Photos.count += 1;
  }

  const standaloneMediaBytes = standaloneMediaAssets.reduce(
    (acc, asset) => acc + safeSize(asset.sizeBytes),
    0
  );
  const activeBytes =
    activeFiles.reduce((acc, f) => acc + safeSize(f.sizeBytes), 0) + standaloneMediaBytes;
  const trashedBytes = trashedFiles.reduce((acc, f) => acc + safeSize(f.sizeBytes), 0);
  const totalBytes = activeBytes + trashedBytes;

  return {
    activeBytes,
    trashedBytes,
    totalBytes,
    categories: [
      {
        category: 'Documents',
        bytes: totals.Documents.bytes,
        count: totals.Documents.count,
        colorClass: 'bg-blue-600 dark:bg-blue-500',
      },
      {
        category: 'Photos',
        bytes: totals.Photos.bytes,
        count: totals.Photos.count,
        colorClass: 'bg-sky-500 dark:bg-sky-400',
      },
      {
        category: 'Media',
        bytes: totals.Media.bytes,
        count: totals.Media.count,
        colorClass: 'bg-indigo-500 dark:bg-indigo-400',
      },
      {
        category: 'Archives',
        bytes: totals.Archives.bytes,
        count: totals.Archives.count,
        colorClass: 'bg-slate-400 dark:bg-slate-500',
      },
    ],
  };
}

export function inferCategoryFromMime(mimeType: string, filename: string): FileCategory {
  const lower = filename.toLowerCase();
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (
    lower.endsWith('.zip') ||
    lower.endsWith('.tar') ||
    lower.endsWith('.gz') ||
    lower.endsWith('.7z')
  ) {
    return 'archive';
  }
  if (
    lower.endsWith('.ts') ||
    lower.endsWith('.tsx') ||
    lower.endsWith('.js') ||
    lower.endsWith('.json') ||
    lower.endsWith('.py') ||
    lower.endsWith('.sql') ||
    lower.endsWith('.md')
  ) {
    return 'code';
  }
  return 'document';
}
