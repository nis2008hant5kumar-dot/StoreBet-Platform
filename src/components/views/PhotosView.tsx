import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Maximize2,
  Star,
  Upload,
  X,
  Image as ImageIcon,
} from 'lucide-react';
import type { FileItem } from '../../types/storebet';
import { formatBytes, formatShortDate } from '../../utils/formatters';
import { loadMediaBlob } from '../../utils/mediaStore';

interface PhotosViewProps {
  uid: string;
  files: FileItem[];
  searchQuery: string;
  onToggleFavorite: (fileId: string) => void;
  onTriggerUpload: () => void;
}

export const PhotosView: React.FC<PhotosViewProps> = ({
  uid,
  files,
  searchQuery,
  onToggleFavorite,
  onTriggerUpload,
}) => {
  const [selectedAlbum, setSelectedAlbum] = useState<string>('all');
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [persistedUrls, setPersistedUrls] = useState<Record<string, string>>({});

  const query = searchQuery.trim().toLowerCase();
  const photos = useMemo(
    () =>
      files.filter(
        (f) =>
          !f.isTrashed &&
          f.category === 'image' &&
          (!query ||
            f.name.toLowerCase().includes(query) ||
            (f.album && f.album.toLowerCase().includes(query)))
      ),
    [files, query]
  );

  const albums = Array.from(
    new Set(photos.map((p) => p.album || 'Uncategorized'))
  ).sort();

  const filteredPhotos = photos.filter(
    (p) => selectedAlbum === 'all' || (p.album || 'Uncategorized') === selectedAlbum
  );

  const activeIndex = filteredPhotos.findIndex((p) => p.id === lightboxId);
  const activePhoto = activeIndex >= 0 ? filteredPhotos[activeIndex] : null;

  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];

    const hydrate = async () => {
      if (!uid) return;
      const missing = photos.filter((p) => !p.thumbnailUrl);
      if (missing.length === 0) return;

      const entries: Record<string, string> = {};
      for (const item of missing) {
        const blob = await loadMediaBlob(uid, item.mediaAssetId || item.id);
        if (!active) break;
        if (blob) {
          const url = URL.createObjectURL(blob);
          createdUrls.push(url);
          entries[item.id] = url;
        }
      }
      if (active && Object.keys(entries).length > 0) {
        setPersistedUrls((prev) => ({ ...prev, ...entries }));
      }
    };

    void hydrate();

    return () => {
      active = false;
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [uid, photos]);

  useEffect(() => {
    if (!activePhoto) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxId(null);
      if (e.key === 'ArrowRight' && activeIndex < filteredPhotos.length - 1) {
        setLightboxId(filteredPhotos[activeIndex + 1].id);
      }
      if (e.key === 'ArrowLeft' && activeIndex > 0) {
        setLightboxId(filteredPhotos[activeIndex - 1].id);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activePhoto, activeIndex, filteredPhotos]);

  return (
    <div className="space-y-5">
      {/* Album Filters + Upload */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setSelectedAlbum('all')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              selectedAlbum === 'all'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            All Photos ({photos.length})
          </button>
          {albums.map((album) => (
            <button
              key={album}
              type="button"
              onClick={() => setSelectedAlbum(album)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedAlbum === album
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {album}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onTriggerUpload}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Upload Photo</span>
        </button>
      </div>

      {/* Private gallery banner note (unboxed) */}
      <p className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <span>
          Private photo access by default · Protected by Firebase Authentication and per-user Cloud Storage &amp; Firestore rules.
        </span>
      </p>

      {/* Responsive Thumbnail Grid */}
      {filteredPhotos.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <ImageIcon className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            No photos found
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Upload an image or clear your current album filter.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredPhotos.map((photo) => (
            <article
              key={photo.id}
              className="group overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="relative aspect-4/3 w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                {photo.thumbnailUrl || persistedUrls[photo.id] ? (
                  <img
                    src={photo.thumbnailUrl || persistedUrls[photo.id]}
                    alt={photo.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-100 text-slate-400 dark:bg-slate-800">
                    <ImageIcon className="h-8 w-8" aria-hidden="true" />
                    <span className="text-xs">{photo.name}</span>
                  </div>
                )}

                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-slate-950/75 via-slate-950/30 to-transparent px-3 pb-2.5 pt-8">
                  <button
                    type="button"
                    onClick={() => setLightboxId(photo.id)}
                    aria-label={`Open ${photo.name} full screen`}
                    className="inline-flex items-center gap-1.5 rounded-md bg-white/15 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs transition-colors hover:bg-white/25"
                  >
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(photo.id)}
                    aria-label={`Star ${photo.name}`}
                    className="rounded-md bg-white/15 p-1.5 text-white backdrop-blur-xs transition-colors hover:bg-white/25"
                  >
                    <Star
                      className={`h-3.5 w-3.5 ${
                        photo.isFavorite ? 'fill-amber-400 text-amber-400' : 'text-white'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="px-4 py-3">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                  {photo.name}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {photo.album || 'Uncategorized'} · {formatBytes(photo.sizeBytes)} ·{' '}
                  {formatShortDate(photo.updatedAt)}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Full-Screen Lightbox Viewer */}
      {activePhoto && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 text-slate-100"
          role="dialog"
          aria-modal="true"
          aria-label={`Viewing ${activePhoto.name}`}
        >
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold text-white">
                {activePhoto.name}
              </p>
              <p className="text-xs text-slate-400 tabular-nums">
                {activePhoto.width && activePhoto.height
                  ? `${activePhoto.width} × ${activePhoto.height} px · `
                  : ''}
                {formatBytes(activePhoto.sizeBytes)} · {activePhoto.album || 'Private'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleFavorite(activePhoto.id)}
                aria-label="Favorite photo"
                className="rounded-lg p-2 text-slate-300 hover:bg-slate-800"
              >
                <Star
                  className={`h-5 w-5 ${
                    activePhoto.isFavorite ? 'fill-amber-400 text-amber-400' : ''
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => setLightboxId(null)}
                aria-label="Close lightbox"
                className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="relative flex flex-1 items-center justify-center p-4 sm:p-8">
            {activeIndex > 0 && (
              <button
                type="button"
                onClick={() => setLightboxId(filteredPhotos[activeIndex - 1].id)}
                aria-label="Previous photo"
                className="absolute left-3 rounded-full bg-slate-900/80 p-2.5 text-white hover:bg-slate-800 sm:left-6"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {activePhoto.thumbnailUrl || persistedUrls[activePhoto.id] ? (
              <img
                src={activePhoto.thumbnailUrl || persistedUrls[activePhoto.id]}
                alt={activePhoto.name}
                referrerPolicy="no-referrer"
                className="max-h-[78vh] max-w-full rounded-lg object-contain shadow-2xl"
              />
            ) : null}

            {activeIndex < filteredPhotos.length - 1 && (
              <button
                type="button"
                onClick={() => setLightboxId(filteredPhotos[activeIndex + 1].id)}
                aria-label="Next photo"
                className="absolute right-3 rounded-full bg-slate-900/80 p-2.5 text-white hover:bg-slate-800 sm:right-6"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
