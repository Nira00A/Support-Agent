import { autocompletion, type CompletionContext } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { search, searchKeymap } from '@codemirror/search';
import { Annotation, EditorState, type Range } from '@codemirror/state';
import { Decoration, type DecorationSet, drawSelection, EditorView, highlightActiveLine, keymap, placeholder, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';

export interface NoteEditorHandle { insert: (text: string) => void; focus: () => void }
interface Props { value: string; label: string; hint: string; titles: () => string[]; tags: () => string[]; onChange: (text: string) => void; onNote: (name: string) => void; onLink: (url: string) => void; ref?: Ref<NoteEditorHandle> }

const outside = Annotation.define<boolean>();
const WIKI = /\[\[([^\][\n|#]+)(?:#[^\][|\n]*)?(?:\|([^\][\n]*))?\]\]/g;
const TAG = /(?<=^|\s)#[\p{L}][\p{L}\p{N}/_-]*/gu;
/** Marks that disappear on every line but the one being written. */
const HIDDEN = new Set(['HeaderMark', 'EmphasisMark', 'CodeMark', 'LinkMark', 'URL', 'StrikethroughMark', 'QuoteMark']);

class TaskBox extends WidgetType {
  readonly done: boolean;
  constructor(done: boolean) { super(); this.done = done; }
  override eq(other: TaskBox) { return other.done === this.done; }
  toDOM(view: EditorView) {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = this.done;
    box.setAttribute('aria-label', 'Done');
    box.onmousedown = (e) => {
      e.preventDefault();
      const at = view.posAtDOM(box);
      view.dispatch({ changes: { from: at + 1, to: at + 2, insert: this.done ? ' ' : 'x' } });
    };
    return box;
  }
  override ignoreEvent() { return true; }
}

function decorate(view: EditorView): DecorationSet {
  const { state } = view;
  const active = new Set(view.hasFocus ? state.selection.ranges.flatMap((r) => { const lines = []; for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) lines.push(n); return lines; }) : []);
  const editing = (at: number) => active.has(state.doc.lineAt(at).number);
  const found: Range<Decoration>[] = [];
  for (const { from, to } of view.visibleRanges) {
    const code: { from: number; to: number }[] = [];
    const text = state.sliceDoc(from, to);
    // To Markdown, the inner half of [[Name]] is a link of its own. It is drawn below instead.
    const wiki = [...text.matchAll(WIKI)].map((m) => ({ from: from + m.index, to: from + m.index + m[0].length }));
    syntaxTree(state).iterate({ from, to, enter: (node) => {
      if (node.name === 'Link' && wiki.some((w) => node.from >= w.from && node.to <= w.to)) return false;
      const heading = node.name.match(/^ATXHeading(\d)$/);
      if (heading) found.push(Decoration.line({ class: `cm-h${heading[1]}` }).range(state.doc.lineAt(node.from).from));
      if (node.name === 'Blockquote') for (let n = state.doc.lineAt(node.from).number; n <= state.doc.lineAt(node.to).number; n++) found.push(Decoration.line({ class: 'cm-quoted' }).range(state.doc.line(n).from));
      if (node.name === 'FencedCode') { code.push({ from: node.from, to: node.to }); for (let n = state.doc.lineAt(node.from).number; n <= state.doc.lineAt(node.to).number; n++) found.push(Decoration.line({ class: 'cm-coded' }).range(state.doc.line(n).from)); return false; }
      if (node.name === 'InlineCode') code.push({ from: node.from, to: node.to });
      if (node.name === 'Link') { const url = node.node.getChild('URL'); if (url) found.push(Decoration.mark({ class: 'cm-weblink', attributes: { 'data-url': state.sliceDoc(url.from, url.to), title: state.sliceDoc(url.from, url.to) } }).range(node.from, node.to)); }
      if (node.name === 'URL' && node.node.parent?.name !== 'Link') { found.push(Decoration.mark({ class: 'cm-weblink', attributes: { 'data-url': state.sliceDoc(node.from, node.to) } }).range(node.from, node.to)); return; }
      if (node.name === 'TaskMarker' && !editing(node.from)) found.push(Decoration.replace({ widget: new TaskBox(/x/i.test(state.sliceDoc(node.from, node.to))) }).range(node.from, node.to));
      if (HIDDEN.has(node.name) && !editing(node.from) && node.to > node.from) found.push(Decoration.replace({}).range(node.from, node.name === 'HeaderMark' && state.sliceDoc(node.to, node.to + 1) === ' ' ? node.to + 1 : node.to));
    } });
    const inCode = (at: number) => code.some((c) => at >= c.from && at < c.to);
    for (const m of text.matchAll(WIKI)) {
      const start = from + m.index;
      const end = start + m[0].length;
      if (inCode(start)) continue;
      found.push(Decoration.mark({ class: 'cm-wiki', attributes: { 'data-note': m[1]!.trim() } }).range(start, end));
      if (!editing(start)) {
        found.push(Decoration.replace({}).range(start, m[2] === undefined ? start + 2 : end - 2 - m[2].length));
        found.push(Decoration.replace({}).range(end - 2, end));
      }
    }
    for (const m of text.matchAll(TAG)) if (!inCode(from + m.index)) found.push(Decoration.mark({ class: 'cm-tag' }).range(from + m.index, from + m.index + m[0].length));
  }
  return Decoration.set(found, true);
}

const preview = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = decorate(view); }
  update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = decorate(u.view); }
}, { decorations: (p) => p.decorations });

const look = HighlightStyle.define([
  { tag: t.strong, fontWeight: '650' }, { tag: t.emphasis, fontStyle: 'italic' }, { tag: t.strikethrough, textDecoration: 'line-through' }, { tag: t.monospace, fontFamily: 'var(--mono)', fontSize: '0.92em' },
  { tag: [t.keyword, t.bool], color: 'var(--blue)' }, { tag: t.string, color: 'var(--green)' }, { tag: t.comment, color: 'var(--muted)' }, { tag: t.number, color: 'var(--gold)' }, { tag: t.processingInstruction, color: 'var(--muted)' },
]);

/** Markdown that looks finished on every line except the one being typed. */
export function NoteEditor({ value, label, hint, titles, tags, onChange, onNote, onLink, ref }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const latest = useRef({ titles, tags, onChange, onNote, onLink });
  latest.current = { titles, tags, onChange, onNote, onLink };

  useEffect(() => {
    const complete = (c: CompletionContext) => {
      const link = c.matchBefore(/\[\[[^\][\n]*/);
      if (link) return { from: link.from + 2, options: latest.current.titles().map((title) => ({ label: title, apply: (v: EditorView, _: unknown, from: number, to: number) => { const closed = v.state.sliceDoc(to, to + 2) === ']]'; v.dispatch({ changes: { from, to, insert: title + (closed ? '' : ']]') }, selection: { anchor: from + title.length + 2 } }); } })), validFor: /^[^\][\n]*$/ };
      const tag = c.matchBefore(/(?:^|\s)#[\p{L}\p{N}/_-]*/u);
      if (tag) return { from: tag.to - tag.text.trimStart().length + 1, options: latest.current.tags().map((name) => ({ label: name })), validFor: /^[\p{L}\p{N}/_-]*$/u };
      return null;
    };
    const open = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-note], [data-url]');
      if (!el || e.button !== 0) return false;
      const line = view.current!.state.doc.lineAt(view.current!.posAtDOM(el)).number;
      const writing = view.current!.hasFocus && view.current!.state.doc.lineAt(view.current!.state.selection.main.head).number === line;
      // On the line being written, a plain click places the cursor. Ctrl+click still opens.
      if (writing && !e.ctrlKey && !e.metaKey) return false;
      e.preventDefault();
      if (el.dataset['note']) latest.current.onNote(el.dataset['note']); else latest.current.onLink(el.dataset['url']!);
      return true;
    };
    const editor = new EditorView({
      parent: holder.current!,
      state: EditorState.create({ doc: value, extensions: [
        history(), drawSelection(), highlightActiveLine(), EditorView.lineWrapping, markdown({ base: markdownLanguage }), syntaxHighlighting(look), preview, search({ top: true }), autocompletion({ override: [complete], icons: false }),
        placeholder(hint), keymap.of([...searchKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]), EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false' }),
        EditorView.domEventHandlers({ mousedown: open }),
        EditorView.updateListener.of((u) => { if (u.docChanged && !u.transactions.some((tr) => tr.annotation(outside))) latest.current.onChange(u.state.doc.toString()); }),
      ] }),
    });
    view.current = editor;
    return () => editor.destroy();
  }, []);

  // Text that changed elsewhere, such as in Obsidian, replaces what is shown.
  useEffect(() => {
    const editor = view.current;
    if (editor && editor.state.doc.toString() !== value) editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value }, annotations: outside.of(true) });
  }, [value]);

  useImperativeHandle(ref, () => ({
    insert: (text) => { const editor = view.current!; const { from, to } = editor.state.selection.main; editor.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length } }); editor.focus(); },
    focus: () => view.current?.focus(),
  }), []);
  return <div ref={holder} className="note-editor" />;
}
