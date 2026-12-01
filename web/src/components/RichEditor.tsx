/**
 * TipTap rich-text editor. Content is ProseMirror JSON (never raw HTML).
 * Remount with a `key` to load a different document.
 */
import { useEffect } from 'react';
import { useEditor, EditorContent, useEditorState, type Editor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { Bold, Italic, Heading1, Heading2, List, ListOrdered, Quote, Code2, Minus, Undo2, Redo2 } from 'lucide-react';
import { cx } from './ui.tsx';

export type RichDoc = { type: 'doc'; content?: JSONContent[] };

export default function RichEditor({
  value,
  onChange,
  placeholder = 'Begin writing…',
  onReady,
  className,
}: {
  value: RichDoc | null | undefined;
  onChange: (doc: RichDoc, text: string) => void;
  placeholder?: string;
  onReady?: (editor: Editor) => void;
  className?: string;
}) {
  const editor = useEditor({
    extensions: [StarterKit, Placeholder.configure({ placeholder })],
    content: value ?? { type: 'doc', content: [] },
    immediatelyRender: false,
    editorProps: { attributes: { class: 'nx-prose min-h-[260px] outline-none', 'aria-label': 'Rich text editor' } },
    onUpdate: ({ editor: ed }) => onChange(ed.getJSON() as RichDoc, ed.getText()),
  });

  useEffect(() => {
    if (editor && onReady) onReady(editor);
  }, [editor, onReady]);

  const st = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            h1: e.isActive('heading', { level: 1 }),
            h2: e.isActive('heading', { level: 2 }),
            ul: e.isActive('bulletList'),
            ol: e.isActive('orderedList'),
            quote: e.isActive('blockquote'),
            code: e.isActive('codeBlock'),
            undo: e.can().undo(),
            redo: e.can().redo(),
          }
        : null,
  });

  if (!editor) return <div className="min-h-[300px]" />;
  const c = () => editor.chain().focus();
  const tools = [
    { label: 'Bold', icon: Bold, on: st?.bold, run: () => c().toggleBold().run() },
    { label: 'Italic', icon: Italic, on: st?.italic, run: () => c().toggleItalic().run() },
    { label: 'Heading 1', icon: Heading1, on: st?.h1, run: () => c().toggleHeading({ level: 1 }).run() },
    { label: 'Heading 2', icon: Heading2, on: st?.h2, run: () => c().toggleHeading({ level: 2 }).run() },
    { label: 'Bullet list', icon: List, on: st?.ul, run: () => c().toggleBulletList().run() },
    { label: 'Ordered list', icon: ListOrdered, on: st?.ol, run: () => c().toggleOrderedList().run() },
    { label: 'Quote', icon: Quote, on: st?.quote, run: () => c().toggleBlockquote().run() },
    { label: 'Code block', icon: Code2, on: st?.code, run: () => c().toggleCodeBlock().run() },
    { label: 'Divider', icon: Minus, on: false, run: () => c().setHorizontalRule().run() },
    { label: 'Undo', icon: Undo2, on: false, run: () => c().undo().run(), disabled: !st?.undo },
    { label: 'Redo', icon: Redo2, on: false, run: () => c().redo().run(), disabled: !st?.redo },
  ];
  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-1 p-1 rounded-xl border border-white/5 bg-white/[0.02]">
        {tools.map((t) => (
          <button
            key={t.label}
            type="button"
            title={t.label}
            aria-label={t.label}
            aria-pressed={!!t.on}
            disabled={t.disabled}
            onClick={t.run}
            className={cx('size-8 grid place-items-center rounded-lg transition-colors disabled:opacity-30', t.on ? 'bg-accent/20 text-white' : 'text-mist hover:text-white hover:bg-white/5')}
          >
            <t.icon size={15} />
          </button>
        ))}
      </div>
      <EditorContent editor={editor} className="px-1" />
    </div>
  );
}
