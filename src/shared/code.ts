/** Patterns that hardly occur in ordinary writing. Each is tried on one line at a time. */
const SIGNS: Record<string, RegExp[]> = {
  python: [/^\s*(async )?def \w+\(.*/, /^\s*class \w+(\(.*\))?:\s*$/, /^\s*from [\w.]+ import [\w*(]/, /^\s*import \w[\w.]*( as \w+)?(, \w[\w.]*( as \w+)?)*\s*$/, /^\s*(if|elif|for|while|with|except|try|else|finally)\b.*:\s*(#.*)?$/, /^\s*print\(.*\)\s*$/, /^\s*@\w[\w.]*(\(.*\))?\s*$/, /\bself\.\w+/, /^\s*(return|yield|raise|assert) .*[\w)\]'"]$/],
  javascript: [/^\s*(export )?(default )?(const|let|var) [\w{[].*=/, /=>\s*[{(\w[]/, /^\s*(export )?(default )?(async )?function\*?\s*\w*\(/, /\bconsole\.\w+\(/, /^\s*import .* from ['"]/, /\brequire\(['"]/, /^\s*(if|for|while|switch) \(.*\)\s*\{\s*$/, /^\s*(return|await) .*;\s*$/, /===|!==/],
  typescript: [/^\s*(export )?interface \w+(<.*>)?( extends .*)?\s*\{/, /^\s*(export )?type \w+(<.*>)? = /, /[\w)]\??: (string|number|boolean|unknown|any|void|never)\b(\[\])?\s*[,;)}=|]/, /^\s*import type /, /\bas const\b/],
  sql: [/^\s*SELECT\b.+/, /^\s*select\b.+\bfrom\b.*;\s*$/, /^\s*(FROM|WHERE|GROUP BY|ORDER BY|HAVING|LIMIT|(LEFT |RIGHT |INNER |OUTER |FULL )*JOIN)\b/, /^\s*(INSERT INTO|UPDATE \w+ SET|DELETE FROM|CREATE (TABLE|INDEX|VIEW)|ALTER TABLE|WITH \w+ AS)\b/i],
  bash: [/^#!.*\b(ba|z)?sh\b/, /^\s*(\$ )?(sudo )?(pip3?|npm|npx|pnpm|yarn|uv|conda|brew|apt|apt-get|git|docker|kubectl|curl|wget|cd|mkdir|chmod|export|source|python3?|node|ollama) (-|\.|\/|\w+([ =/.:-]|$)).*[^.?!:]$/, /^\s*echo ["'$]/, /^\s*(fi|done|esac)\s*$/, /^\s*if \[\[? .* \]\]?; then/, /^\s*set -\w+/],
  dockerfile: [/^FROM [\w./-]+(:[\w.-]+)?( AS \w+)?\s*$/, /^(WORKDIR|COPY|ADD|ENTRYPOINT|CMD|EXPOSE|ENV|ARG) [\w./["$-]/, /^RUN \S+/],
  java: [/^\s*(public|private|protected) (static |final |abstract )*(class|interface|enum|void|int|String|[A-Z]\w*(<.*>)?)\b/, /\bSystem\.out\.print/, /^\s*import (static )?[a-z]+(\.\w+)+(\.\*)?;\s*$/, /^\s*(final )?[A-Z]\w*(<.*>)? \w+ = new /],
  cpp: [/^\s*#include\s*[<"]/, /\bstd::\w+/, /^\s*(int|void|double|float|char|bool|auto|size_t) [\w*&]+\s*\(.*\)\s*\{?\s*$/, /^\s*using namespace /, /^\s*template\s*</, /\bprintf\(/],
  rust: [/^\s*(pub )?(async )?fn \w+(<.*>)?\(/, /^\s*let mut \w+/, /\b(println|vec|format|panic)!\s*[([]/, /^\s*impl\b.*\{/, /^\s*use \w+(::[\w{}*, ]+)+;/, /^\s*#\[\w+/],
  go: [/^package \w+\s*$/, /^\s*func (\(.*\) )?\w*\(/, /\w+ := /, /\bfmt\.\w+\(/, /^import \($/, /^\s*if err != nil \{/],
  html: [/^\s*<!doctype html/i, /^\s*<\/?[a-z][\w-]*(\s+[\w:-]+(=("[^"]*"|'[^']*'))?)*\s*\/?>/],
  css: [/^\s*([.#@:*]?[\w-]+[\w\s.#:>,()[\]="'*-]*)\{\s*$/, /^\s*(--)?[a-z-]+: [^;]+;\s*$/],
  yaml: [/^\s*(- )?[\w.-]+:\s*$/, /^\s{2,}(- )?[\w.-]+: \S/, /^---\s*$/],
};
/** A language that is a part of another needs to win clearly, or more exactly, to be looked at first. */
const FIRST = ['dockerfile', 'rust', 'go', 'java', 'cpp', 'typescript', 'javascript', 'python', 'sql', 'html', 'css', 'bash', 'yaml'];
const PLAIN_CODE = /[;{}]\s*$|^\s*[)\]}]+[;,]?\s*$|^\s*[\w.[\]'"]+(, \w+)* [-+*/%|&]?= \S|^\s*[\w.]+\([^ ]*.*\)\s*$|^\s{2,}\S|^\s*(\/\/|#|--|\/\*|\*)/;
/** A whole sentence, a list, a heading, a table or a link to another note. */
const WRITING = /^\s*(#{1,6} \S|[-*+] \[[ x]\] |[-*+] \w+( \w+)*$|\d+\. |> |\|.*\|\s*$)|\[\[.+\]\]|^\s*[A-Z][a-z']*( [\w',"()-]+){3,}.*[.?!:]\s*$/;
const MOST = 400;

/** The language of a pasted text, or null when it reads like ordinary writing. */
export function codeLanguage(text: string): string | null {
  if (/^\s*```/m.test(text)) return null;
  const body = text.trim();
  if (/^[{[]/.test(body) && body.length < 2_000_000) try { const v: unknown = JSON.parse(body); if (v && typeof v === 'object' && (body.startsWith('{') || body.includes('\n'))) return 'json'; } catch { /* Not JSON. */ }
  const lines = body.slice(0, 40_000).split(/\r?\n/, MOST).filter((l) => l.trim()).map((l) => l.slice(0, 300));
  if (!lines.length) return null;
  let best = '';
  let most = 0;
  for (const language of FIRST) {
    const count = lines.filter((l) => SIGNS[language]!.some((s) => s.test(l))).length;
    const score = count + (language === 'typescript' && count ? lines.filter((l) => SIGNS['javascript']!.some((s) => s.test(l))).length : 0);
    if (score > most) { best = language; most = score; }
  }
  if (!most) return null;
  const signs = SIGNS[best]!;
  const like = lines.filter((l) => signs.some((s) => s.test(l)) || (PLAIN_CODE.test(l) && !WRITING.test(l))).length;
  const comment = best === 'python' || best === 'bash' || best === 'yaml' || best === 'dockerfile';
  const written = lines.filter((l) => WRITING.test(l) && !signs.some((s) => s.test(l)) && !(comment && /^\s*#/.test(l))).length;
  // YAML looks most like a list of notes, so it has to be all of it, and nested.
  if (best === 'yaml') return like === lines.length && lines.length > 2 && lines.some((l) => /^\s{2,}/.test(l)) ? best : null;
  return like / lines.length >= 0.6 && written / lines.length <= 0.15 ? best : null;
}

/** Fenced code, without the indent that all its lines share. */
export function asBlock(text: string, language: string): string {
  const lines = text.replaceAll('\r\n', '\n').replace(/^(\s*\n)+|\s+$/g, '').split('\n');
  const indent = lines.filter((l) => l.trim()).map((l) => l.match(/^[ \t]*/)![0]).reduce((a, b) => { let n = 0; while (n < a.length && a[n] === b[n]) n++; return a.slice(0, n); });
  const longest = Math.max(2, ...[...text.matchAll(/`{3,}/g)].map((m) => m[0].length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}${language}\n${lines.map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l.trimStart())).join('\n')}\n${fence}`;
}
