/** Reads CSV with quoted cells, line breaks inside cells, and comma, semicolon or tab separators. */
export function parseCsv(text: string): { line: number; cells: string[] }[] {
  const input = text.replace(/^\uFEFF/, '');
  const separator = guessSeparator(input);
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let start = 1;
  const endRow = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim())) rows.push({ line: start, cells });
    cells = [];
    cell = '';
  };
  for (let i = 0; i < input.length; i++) {
    const c = input[i]!;
    if (c === '\n') line++;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (input[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === separator) { cells.push(cell); cell = ''; }
    else if (c === '\n') { endRow(); start = line; }
    else if (c !== '\r') cell += c;
  }
  if (cell || cells.length) endRow();
  return rows;
}

function guessSeparator(text: string): string {
  const header = text.slice(0, text.indexOf('\n') < 0 ? undefined : text.indexOf('\n')).replace(/"[^"]*"/g, '');
  return [',', ';', '\t'].map((s) => ({ s, n: header.split(s).length })).sort((a, b) => b.n - a.n)[0]!.s;
}

/** Spreadsheets run cells that start with these characters as formulas, so they get a leading apostrophe. */
const RISKY = /^[=+\-@\t\r]/;

export function formatCsv(rows: readonly (readonly string[])[]): string {
  const cell = (value: string) => {
    const safe = RISKY.test(value) ? `'${value}` : value;
    return /[",\n\r;]/.test(safe) || safe !== safe.trim() ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  // The mark at the start makes Excel read the file as UTF-8.
  return `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}

export const unescapeCell = (value: string) => (/^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value);
