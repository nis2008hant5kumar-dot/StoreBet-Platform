import React, { useMemo, useState } from 'react';
import { Folder, FolderRoot, Check } from 'lucide-react';
import type { FolderItem } from '../../types/storebet';
import { Modal } from './Modal';

interface FolderPickerModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  folders: FolderItem[];
  initialFolderId: string | null;
  onConfirm: (folderId: string | null) => void;
}

interface FolderOption {
  id: string;
  name: string;
  depth: number;
}

export const FolderPickerModal: React.FC<FolderPickerModalProps> = ({
  open,
  onClose,
  title,
  description,
  confirmLabel = 'Select Folder',
  folders,
  initialFolderId,
  onConfirm,
}) => {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(initialFolderId);

  React.useEffect(() => {
    if (open) {
      setSelectedFolderId(initialFolderId);
    }
  }, [open, initialFolderId]);

  const orderedFolders = useMemo(() => {
    const active = folders.filter((f) => !f.isTrashed);
    const byParent = new Map<string | null, FolderItem[]>();
    for (const folder of active) {
      const list = byParent.get(folder.parentId) ?? [];
      list.push(folder);
      byParent.set(folder.parentId, list);
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    const result: FolderOption[] = [];
    const visited = new Set<string>();
    const walk = (parentId: string | null, depth: number) => {
      const children = byParent.get(parentId) ?? [];
      for (const child of children) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        result.push({ id: child.id, name: child.name, depth });
        walk(child.id, depth + 1);
      }
    };
    walk(null, 0);
    return result;
  }, [folders]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div
          role="listbox"
          aria-label="Destination folders"
          className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800"
        >
          <button
            type="button"
            role="option"
            aria-selected={selectedFolderId === null}
            onClick={() => setSelectedFolderId(null)}
            className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm transition-colors ${
              selectedFolderId === null
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60'
            }`}
          >
            <span className="flex items-center gap-2.5 font-medium">
              <FolderRoot className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>My Files (Root)</span>
            </span>
            {selectedFolderId === null && (
              <Check className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            )}
          </button>

          {orderedFolders.map((folder) => {
            const isSelected = selectedFolderId === folder.id;
            return (
              <button
                key={folder.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => setSelectedFolderId(folder.id)}
                style={{ paddingLeft: `${16 + folder.depth * 18}px` }}
                className={`flex w-full items-center justify-between gap-3 pr-4 py-2.5 text-left text-sm transition-colors ${
                  isSelected
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Folder className="h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
                  <span className="truncate">{folder.name}</span>
                </span>
                {isSelected && (
                  <Check className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm(selectedFolderId);
              onClose();
            }}
            className="min-h-10 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
};
