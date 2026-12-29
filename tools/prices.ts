/**
 * Escapes dollar signs that are money, so "$1,000-$100,000" is not drawn as a formula.
 * A pair of dollars is a formula only if the text inside touches both of them, no digit
 * follows the second, and it does not read like a sentence.
 */
export function escapePrices(prose: string): string {
  return prose
    .split(/(`+[^`]+`+|\$\$[\s\S]*?\$\$|\n[ \t]*\n)/)
    .map((part, i) => {
      if (i % 2) return part;
      let out = '';
      let at = 0;
      while (at < part.length) {
        const c = part[at]!;
        if (c === '\\') { out += part.slice(at, at + 2); at += 2; continue; }
        if (c !== '$') { out += c; at++; continue; }
        const formula = part.slice(at).match(/^\$(?![\s$])((?:\\.|[^$\\])*?(?:\\.|[^\s$\\]))\$(?!\d)/);
        if (formula && !isMoney(formula[1]!)) { out += formula[0]; at += formula[0].length; } else { out += '\\$'; at++; }
      }
      return out;
    })
    .join('');
}

const isMoney = (inside: string) => /^\d/.test(inside) && !/[\\^_=]/.test(inside) && /[A-Za-z]{3,}|[|]/.test(inside);
