import React, { useEffect, useRef } from 'react';
import { plainTextToSafeHtml, sanitizeRichHtml } from '../../utils/sanitize';

interface RichTextBlockEditorProps {
  blockId: string;
  html: string;
  syncVersion: number;
  placeholder?: string;
  onChangeHtml: (blockId: string, nextHtml: string) => void;
  onFocusBlock: (blockId: string, element: HTMLDivElement) => void;
  onSelectionChange: (blockId: string, element: HTMLDivElement) => void;
  onKeyShortcut?: (e: React.KeyboardEvent<HTMLDivElement>) => void;
}

export const RichTextBlockEditor: React.FC<RichTextBlockEditorProps> = ({
  blockId,
  html,
  syncVersion,
  placeholder = 'Start writing...',
  onChangeHtml,
  onFocusBlock,
  onSelectionChange,
  onKeyShortcut,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastSyncRef = useRef<{ blockId: string; syncVersion: number } | null>(null);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;

    const alreadySynced =
      lastSyncRef.current?.blockId === blockId &&
      lastSyncRef.current?.syncVersion === syncVersion;

    if (!alreadySynced) {
      const clean = sanitizeRichHtml(html);
      el.innerHTML = clean || '<p><br></p>';
      lastSyncRef.current = { blockId, syncVersion };
    }
  }, [blockId, syncVersion, html]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    onChangeHtml(blockId, sanitizeRichHtml(el.innerHTML));
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const htmlClip = e.clipboardData.getData('text/html');
    const textClip = e.clipboardData.getData('text/plain');

    const safeInsert = htmlClip
      ? sanitizeRichHtml(htmlClip)
      : plainTextToSafeHtml(textClip);

    if (!safeInsert) return;

    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      range.deleteContents();

      const temp = document.createElement('div');
      temp.innerHTML = safeInsert;
      const frag = document.createDocumentFragment();
      let lastNode: Node | null = null;
      while (temp.firstChild) {
        lastNode = temp.firstChild;
        frag.appendChild(lastNode);
      }
      range.insertNode(frag);
      if (lastNode) {
        range.setStartAfter(lastNode);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }
    emitChange();
  };

  return (
    <div className="relative">
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Document rich text section"
        data-placeholder={placeholder}
        onFocus={(e) => onFocusBlock(blockId, e.currentTarget)}
        onInput={emitChange}
        onKeyUp={(e) => onSelectionChange(blockId, e.currentTarget)}
        onMouseUp={(e) => onSelectionChange(blockId, e.currentTarget)}
        onPaste={handlePaste}
        onKeyDown={(e) => {
          if (onKeyShortcut) onKeyShortcut(e);
        }}
        className="storebet-richtext min-h-[2.5rem] w-full text-[15px] leading-relaxed text-slate-800 focus:outline-none dark:text-slate-200 [&_h1]:mt-4 [&_h1]:mb-2 [&_h1]:font-display [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-slate-900 dark:[&_h1]:text-slate-100 [&_h2]:mt-3 [&_h2]:mb-1.5 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-slate-900 dark:[&_h2]:text-slate-100 [&_h3]:mt-2.5 [&_h3]:mb-1 [&_h3]:font-display [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-slate-900 dark:[&_h3]:text-slate-100 [&_p]:my-1.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-0.5 [&_blockquote]:my-3 [&_blockquote]:rounded-lg [&_blockquote]:border [&_blockquote]:border-slate-200 [&_blockquote]:bg-slate-50 [&_blockquote]:px-4 [&_blockquote]:py-2.5 [&_blockquote]:italic [&_blockquote]:text-slate-700 dark:[&_blockquote]:border-slate-800 dark:[&_blockquote]:bg-slate-950/60 dark:[&_blockquote]:text-slate-300 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-slate-200 [&_pre]:bg-slate-50 [&_pre]:p-3.5 [&_pre]:font-mono [&_pre]:text-xs [&_pre]:text-slate-800 dark:[&_pre]:border-slate-800 dark:[&_pre]:bg-slate-950 dark:[&_pre]:text-slate-200 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs dark:[&_code]:bg-slate-800 [&_a]:font-medium [&_a]:text-blue-600 [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-blue-700 dark:[&_a]:text-blue-400"
      />
    </div>
  );
};

export const RichTextPreview: React.FC<{ html: string }> = ({ html }) => {
  const clean = sanitizeRichHtml(html);
  if (!clean || clean === '<p><br></p>' || clean === '<p></p>') {
    return null;
  }
  return (
    <div
      className="text-[15px] leading-relaxed text-slate-800 dark:text-slate-200 [&_h1]:mt-4 [&_h1]:mb-2 [&_h1]:font-display [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-slate-900 dark:[&_h1]:text-slate-100 [&_h2]:mt-3 [&_h2]:mb-1.5 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-slate-900 dark:[&_h2]:text-slate-100 [&_h3]:mt-2.5 [&_h3]:mb-1 [&_h3]:font-display [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-slate-900 dark:[&_h3]:text-slate-100 [&_p]:my-1.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-0.5 [&_blockquote]:my-3 [&_blockquote]:rounded-lg [&_blockquote]:border [&_blockquote]:border-slate-200 [&_blockquote]:bg-slate-50 [&_blockquote]:px-4 [&_blockquote]:py-2.5 [&_blockquote]:italic [&_blockquote]:text-slate-700 dark:[&_blockquote]:border-slate-800 dark:[&_blockquote]:bg-slate-950/60 dark:[&_blockquote]:text-slate-300 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-slate-200 [&_pre]:bg-slate-50 [&_pre]:p-3.5 [&_pre]:font-mono [&_pre]:text-xs [&_pre]:text-slate-800 dark:[&_pre]:border-slate-800 dark:[&_pre]:bg-slate-950 dark:[&_pre]:text-slate-200 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs dark:[&_code]:bg-slate-800 [&_a]:font-medium [&_a]:text-blue-600 [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-blue-700 dark:[&_a]:text-blue-400"
      // HTML is strictly allowlist-sanitized via DOMParser in sanitizeRichHtml
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
};
