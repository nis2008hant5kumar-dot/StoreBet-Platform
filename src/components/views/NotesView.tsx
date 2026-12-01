import React, { useEffect, useState } from 'react';
import { FilePlus2, Star, Trash2, Check } from 'lucide-react';
import type { NoteItem } from '../../types/storebet';
import { formatRelativeTime } from '../../utils/formatters';

interface NotesViewProps {
  notes: NoteItem[];
  selectedNoteId: string | null;
  onSelectNote: (noteId: string) => void;
  onCreateNote: () => void;
  onUpdateNote: (noteId: string, updates: Partial<Pick<NoteItem, 'title' | 'content' | 'tags'>>) => void;
  onToggleFavorite: (noteId: string) => void;
  onTrashNote: (note: NoteItem) => void;
  searchQuery: string;
}

export const NotesView: React.FC<NotesViewProps> = ({
  notes,
  selectedNoteId,
  onSelectNote,
  onCreateNote,
  onUpdateNote,
  onToggleFavorite,
  onTrashNote,
  searchQuery,
}) => {
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');

  const query = searchQuery.trim().toLowerCase();
  const activeNotes = notes.filter((n) => !n.isTrashed);

  const allTags = Array.from(
    new Set(activeNotes.flatMap((n) => n.tags))
  ).sort();

  const filteredNotes = activeNotes.filter((note) => {
    const matchesTag = selectedTag === 'all' || note.tags.includes(selectedTag);
    const matchesSearch =
      !query ||
      note.title.toLowerCase().includes(query) ||
      note.content.toLowerCase().includes(query) ||
      note.tags.some((t) => t.toLowerCase().includes(query));
    return matchesTag && matchesSearch;
  });

  const currentNote =
    filteredNotes.find((n) => n.id === selectedNoteId) ?? filteredNotes[0] ?? null;

  const [draftTitle, setDraftTitle] = useState(currentNote?.title ?? '');
  const [draftContent, setDraftContent] = useState(currentNote?.content ?? '');

  useEffect(() => {
    setDraftTitle(currentNote?.title ?? '');
    setDraftContent(currentNote?.content ?? '');
    setSaveState('saved');
  }, [currentNote?.id]);

  // Debounced autosave into Phase 1 local state
  useEffect(() => {
    if (!currentNote) return;
    if (draftTitle === currentNote.title && draftContent === currentNote.content) {
      return;
    }
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      onUpdateNote(currentNote.id, {
        title: draftTitle.trim() || 'Untitled Note',
        content: draftContent,
      });
      setSaveState('saved');
    }, 500);
    return () => window.clearTimeout(timer);
  }, [draftTitle, draftContent, currentNote?.id]);

  const wordCount = draftContent.trim() ? draftContent.trim().split(/\s+/).length : 0;

  return (
    <div className="space-y-5">
      {/* Header & Tag Filter */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setSelectedTag('all')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              selectedTag === 'all'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            All Notes
          </button>
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(tag)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedTag === tag
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onCreateNote}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          <FilePlus2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>New Note</span>
        </button>
      </div>

      {/* Split Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Notes List */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Notes ({filteredNotes.length})
            </h3>
          </div>

          {filteredNotes.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {activeNotes.length === 0 ? 'No notes yet' : 'No notes match the current filter'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {activeNotes.length === 0
                  ? 'Create a new note to start writing.'
                  : 'Try another tag or clear your search.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredNotes.map((note) => {
                const isSelected = currentNote?.id === note.id;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => onSelectNote(note.id)}
                    className={`block w-full px-5 py-4 text-left transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {note.title}
                      </p>
                      {note.isFavorite && (
                        <Star
                          className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400"
                          aria-label="Favorited"
                        />
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                      {note.content.replace(/^#+\s*/gm, '').slice(0, 90)}
                    </p>
                    <p className="mt-2 text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                      {note.tags.join(' · ')} · {formatRelativeTime(note.updatedAt)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Note Editor / Reader */}
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
          {currentNote ? (
            <div className="flex h-full flex-col">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-3.5 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>
                    {saveState === 'saving'
                      ? 'Saving draft...'
                      : 'Saved to your personal workspace'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{wordCount} words</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(currentNote.id)}
                    aria-label="Toggle favorite note"
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-amber-500 dark:hover:bg-slate-800"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        currentNote.isFavorite ? 'fill-amber-400 text-amber-400' : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onTrashNote(currentNote)}
                    aria-label="Move note to recycle bin"
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-4 p-6">
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  aria-label="Note title"
                  placeholder="Note title..."
                  className="font-display w-full border-none bg-transparent text-xl font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Tags: {currentNote.tags.length > 0 ? currentNote.tags.join(' · ') : 'None'}
                </p>
                <textarea
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  aria-label="Note markdown content"
                  rows={14}
                  placeholder="Write Markdown notes..."
                  className="w-full resize-y rounded-lg border border-slate-200 bg-slate-50/70 p-4 font-mono text-sm leading-relaxed text-slate-800 placeholder:text-slate-500 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200 dark:placeholder:text-slate-400 dark:focus:border-blue-400 dark:focus:bg-slate-950 dark:focus:ring-blue-400/25"
                />
              </div>
            </div>
          ) : (
            <div className="flex h-80 flex-col items-center justify-center px-6 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Select a note or create a new one
              </p>
              <button
                type="button"
                onClick={onCreateNote}
                className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                <span>Create Note</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
