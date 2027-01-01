import { ensureSyntaxTree, foldable, foldedRanges, foldEffect, syntaxTree, unfoldEffect } from '@codemirror/language';
import type { EditorState, StateEffect } from '@codemirror/state';
import { EditorView, WidgetType } from '@codemirror/view';
import { asBlock, codeLanguage } from '../../shared/code.ts';

// ---------- Code ----------

/** The line above a block of code, while it is not being edited. */
export class CodeBar extends WidgetType {
  readonly name: string;
  constructor(name: string) { super(); this.name = name; }
  override eq(other: CodeBar) { return other.name === this.name; }
  toDOM(view: EditorView) {
    const bar = document.createElement('span');
    bar.className = 'cm-code-bar';
    const name = document.createElement('span');
    name.textContent = this.name;
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.tabIndex = -1;
    copy.textContent = 'Copy';
    copy.onmousedown = (e) => e.preventDefault();
    copy.onclick = () => {
      const at = view.posAtDOM(bar);
      let node = syntaxTree(view.state).resolveInner(at, 1);
      while (node.name !== 'FencedCode' && node.parent) node = node.parent;
      const from = view.state.doc.lineAt(node.from).number + 1;
      const to = view.state.doc.lineAt(node.to).number - 1;
      void navigator.clipboard.writeText(from > to ? '' : view.state.sliceDoc(view.state.doc.line(from).from, view.state.doc.line(to).to)).then(() => {
        copy.textContent = 'Copied';
        setTimeout(() => { copy.textContent = 'Copy'; }, 1500);
      });
    };
    bar.append(name, copy);
    return bar;
  }
  // A click on the name goes to the editor, which then shows the line to change the language on.
  override ignoreEvent(e: Event) { return (e.target as Element).tagName === 'BUTTON'; }
}

/** What an editor or a web page says about the text it put on the clipboard. Null when it does not look like code there. */
function fromSource(data: DataTransfer): string | null {
  try {
    const mode = (JSON.parse(data.getData('vscode-editor-data') || '{}') as { mode?: unknown }).mode;
    if (typeof mode === 'string' && /^[\w+#-]{1,30}$/.test(mode) && !/^(plaintext|markdown|log)$/.test(mode)) return mode === 'shellscript' ? 'bash' : mode;
  } catch { /* Not from VS Code. */ }
  const html = data.getData('text/html');
  if (!/<(pre|code)\b|monospace/i.test(html) || html.length > 1_000_000) return null;
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  const all = body.textContent?.trim();
  const block = [...body.querySelectorAll<HTMLElement>('pre, [style*="monospace"]')].find((el) => el.textContent?.trim() === all);
  if (!all?.includes('\n') || !block) return null;
  return block.outerHTML.match(/\b(?:language|lang|highlight-source)-([\w+#]{1,20})/)?.[1]?.toLowerCase() ?? '';
}

/** True between ``` and ```, where everything is code already. */
function inCode(state: EditorState, at: number): boolean {
  for (let node: ReturnType<typeof syntaxTree>['topNode'] | null = syntaxTree(state).resolveInner(at, -1); node; node = node.parent) if (/^(FencedCode|InlineCode|CodeBlock)$/.test(node.name)) return true;
  return false;
}

let shift = false;
/** Pasted code becomes a block in its own language. Ctrl+Shift+V pastes the text as it is. */
export const pasteCode = EditorView.domEventHandlers({
  keydown: (e) => { shift = e.shiftKey; return false; },
  keyup: (e) => { shift = e.shiftKey; return false; },
  blur: () => { shift = false; return false; },
  paste: (e, view) => {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    const { state } = view;
    const { from, to } = state.selection.main;
    if (shift || !text.trim() || state.selection.ranges.length > 1 || inCode(state, from)) return false;
    const before = state.sliceDoc(state.doc.lineAt(from).from, from);
    const after = state.sliceDoc(to, state.doc.lineAt(to).to);
    // One line in the middle of a sentence is a part of that sentence.
    if (!text.trim().includes('\n') && (before + after).trim()) return false;
    const said = /^\s*```/m.test(text) ? null : fromSource(e.clipboardData!);
    const language = said || codeLanguage(text) || said;
    if (language === null) return false;
    e.preventDefault();
    const block = `${before.trim() ? '\n' : ''}${asBlock(text, language)}\n`;
    const start = before.trim() ? from : from - before.length;
    view.dispatch({ changes: { from: start, to, insert: block }, selection: { anchor: start + block.length }, scrollIntoView: true, userEvent: 'input.paste' });
    return true;
  },
});

// ---------- Headings that close ----------

const isHeading = (state: EditorState, at: number) => /^#{1,6}\s/.test(state.doc.lineAt(at).text);

/** The arrow in front of a heading. */
export class FoldArrow extends WidgetType {
  readonly open: boolean;
  readonly name: string;
  constructor(open: boolean, name: string) { super(); this.open = open; this.name = name; }
  override eq(other: FoldArrow) { return other.open === this.open && other.name === this.name; }
  toDOM(view: EditorView) {
    const arrow = document.createElement('button');
    arrow.type = 'button';
    arrow.tabIndex = -1;
    arrow.className = 'cm-fold';
    arrow.setAttribute('aria-expanded', String(this.open));
    arrow.setAttribute('aria-label', `${this.open ? 'Collapse' : 'Expand'} ${this.name}`);
    arrow.title = this.open ? 'Collapse (Ctrl+Shift+[). Ctrl+Alt+[ collapses all.' : 'Expand (Ctrl+Shift+]). Ctrl+Alt+] expands all.';
    arrow.onmousedown = (e) => e.preventDefault();
    arrow.onclick = () => {
      const line = view.state.doc.lineAt(view.posAtDOM(arrow));
      const closed = foldAt(view.state, line.to);
      const range = closed ?? foldable(view.state, line.from, line.to);
      if (!range) return;
      const { head } = view.state.selection.main;
      // A cursor inside what closes would open it again with the next key.
      view.dispatch({ effects: (closed ? unfoldEffect : foldEffect).of(range), ...(!closed && head > range.from && head <= range.to ? { selection: { anchor: range.from } } : {}) });
    };
    return arrow;
  }
  override ignoreEvent() { return true; }
}

/** The closed part that starts at the end of a line. */
export function foldAt(state: EditorState, end: number): { from: number; to: number } | null {
  let found: { from: number; to: number } | null = null;
  foldedRanges(state).between(end, end, (from, to) => { if (from === end) found = { from, to }; });
  return found;
}

/** Closed headings by their text, which still finds them after the note changed. */
export function closedHeadings(state: EditorState): string[] {
  const names: string[] = [];
  foldedRanges(state).between(0, state.doc.length, (from) => { if (isHeading(state, from)) names.push(state.doc.lineAt(from).text); });
  return names;
}

export function closeHeadings(view: EditorView, names: readonly string[]): void {
  if (!names.length) return;
  const left = [...names];
  ensureSyntaxTree(view.state, view.state.doc.length, 100);
  const effects: StateEffect<unknown>[] = [];
  for (let n = 1; n <= view.state.doc.lines && left.length; n++) {
    const line = view.state.doc.line(n);
    const at = left.indexOf(line.text);
    if (at < 0) continue;
    const range = foldable(view.state, line.from, line.to);
    if (range) { effects.push(foldEffect.of(range)); left.splice(at, 1); }
  }
  if (effects.length) view.dispatch({ effects });
}
