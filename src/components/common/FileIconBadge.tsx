import React from 'react';
import {
  FileText,
  FilePenLine,
  Image as ImageIcon,
  Film,
  Music,
  Archive,
  FileCode2,
} from 'lucide-react';
import type { FileCategory, FileItem } from '../../types/storebet';

interface FileIconBadgeProps {
  category: FileCategory;
  kind?: FileItem['kind'];
  size?: 'sm' | 'md' | 'lg';
}

export const FileIconBadge: React.FC<FileIconBadgeProps> = ({
  category,
  kind,
  size = 'md',
}) => {
  const boxSize =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9';
  const iconSize =
    size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-5 w-5' : 'h-4 w-4';

  if (kind === 'document') {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-lg ${boxSize} bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400`}
      >
        <FilePenLine className={iconSize} aria-hidden="true" />
      </div>
    );
  }

  const styleMap: Record<FileCategory, { bg: string; icon: React.ReactNode }> = {
    document: {
      bg: 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400',
      icon: <FileText className={iconSize} aria-hidden="true" />,
    },
    image: {
      bg: 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400',
      icon: <ImageIcon className={iconSize} aria-hidden="true" />,
    },
    video: {
      bg: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
      icon: <Film className={iconSize} aria-hidden="true" />,
    },
    audio: {
      bg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
      icon: <Music className={iconSize} aria-hidden="true" />,
    },
    archive: {
      bg: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400',
      icon: <Archive className={iconSize} aria-hidden="true" />,
    },
    code: {
      bg: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
      icon: <FileCode2 className={iconSize} aria-hidden="true" />,
    },
  };

  const entry = styleMap[category];

  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-lg ${boxSize} ${entry.bg}`}
    >
      {entry.icon}
    </div>
  );
};
