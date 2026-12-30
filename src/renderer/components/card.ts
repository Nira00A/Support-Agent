import type { CardPalette, PostCard, PostPicture } from '../../shared/career.ts';

/** Paints the picture of a post. The agent only chooses the words and the layout, so text is always spelled right and always fits. */
export const CARD_SIZE = [1080, 1350] as const;
const [WIDTH, HEIGHT] = CARD_SIZE;
const EDGE = 84;
const INNER = WIDTH - EDGE * 2;
const FOOT = 150;

interface Paint { ground: string; panel: string; text: string; soft: string; accent: string; onAccent: string; line: string }
export const PALETTES: Record<CardPalette, Paint> = {
  night: { ground: '#050608', panel: '#14161c', text: '#f7f8fa', soft: '#a9aeb9', accent: '#7ea0ff', onAccent: '#060a18', line: '#2b2f3a' },
  paper: { ground: '#ffffff', panel: '#f1f3f7', text: '#0d1220', soft: '#56607a', accent: '#2453d6', onAccent: '#ffffff', line: '#d6dbe6' },
  cobalt: { ground: '#1b3fae', panel: '#16348f', text: '#ffffff', soft: '#cbd8ff', accent: '#ffd166', onAccent: '#2a1c00', line: '#4a6ad0' },
  mint: { ground: '#d8f5e5', panel: '#bfebd3', text: '#07291a', soft: '#2f6049', accent: '#0b7a4b', onAccent: '#ffffff', line: '#93d3b2' },
  sunset: { ground: '#33132b', panel: '#481c3d', text: '#fff4ec', soft: '#e7bfca', accent: '#ff9d6c', onAccent: '#33132b', line: '#6d3560' },
};

const SANS = "'Inter Variable', 'Segoe UI', sans-serif";
const MONO = "'Cascadia Code', Consolas, 'DejaVu Sans Mono', monospace";
type Ctx = CanvasRenderingContext2D;
interface Style { size: number; weight?: number; face?: string; color: string; lead?: number }

function lines(ctx: Ctx, text: string, width: number, s: Style): string[] {
  ctx.font = `${s.weight ?? 450} ${s.size}px ${s.face ?? SANS}`;
  ctx.letterSpacing = s.face ? '0px' : `${(s.size > 50 ? -0.028 : -0.01) * s.size}px`;
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= width) { line = next; continue; }
      if (line) out.push(line);
      line = word;
      // A word wider than the space, such as a long address, is broken where it has to be.
      while (ctx.measureText(line).width > width) {
        let fits = line.length - 1;
        while (fits > 1 && ctx.measureText(line.slice(0, fits)).width > width) fits--;
        out.push(line.slice(0, fits));
        line = line.slice(fits);
      }
    }
    out.push(line);
  }
  return out;
}

/** Writes text and returns how tall it is. Without `at` it only measures. */
function write(ctx: Ctx, text: string, width: number, s: Style, at?: { x: number; y: number }): number {
  const rows = lines(ctx, text, width, s);
  const lead = s.size * (s.lead ?? 1.35);
  if (at) { ctx.fillStyle = s.color; rows.forEach((row, i) => ctx.fillText(row, at.x, at.y + lead * i + (lead + s.size * 0.7) / 2)); }
  return rows.length * lead;
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, color: string) { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); }

/** The layout of one card at a given text size. Draws when `y` is given, and always says how tall it is. */
function body(ctx: Ctx, card: PostCard, p: Paint, k: number, top?: number): number {
  const drawing = top !== undefined;
  let y = top ?? 0;
  const from = y;
  const put = (text: string, s: Style, x = EDGE, width = INNER) => { y += write(ctx, text, width, s, drawing ? { x, y } : undefined); };
  const title = (size: number) => { if (card.title) { put(card.title, { size: size * k, weight: 720, color: p.text, lead: 1.12 }); y += 56 * k; } };
  const note = () => { if (card.note) { y += 44 * k; put(card.note, { size: 34 * k, color: p.soft }); } };

  if (card.layout === 'points' || card.layout === 'steps') {
    title(84);
    const steps = card.layout === 'steps';
    const mark = 64 * k;
    const text: Style = { size: 42 * k, weight: 480, color: p.text, lead: 1.32 };
    card.items.forEach((item, i) => {
      const tall = Math.max(mark, write(ctx, item, INNER - mark - 32 * k, text));
      if (drawing) {
        if (steps && i < card.items.length - 1) box(ctx, EDGE + mark / 2 - 2, y + mark, 4, tall - mark + 40 * k, 0, p.line);
        if (steps) {
          box(ctx, EDGE, y, mark, mark, mark / 2, p.accent);
          ctx.font = `700 ${30 * k}px ${SANS}`; ctx.fillStyle = p.onAccent; ctx.textAlign = 'center';
          ctx.fillText(String(i + 1), EDGE + mark / 2, y + mark / 2 + 11 * k);
          ctx.textAlign = 'left';
        } else box(ctx, EDGE, y + text.size * 0.42, 26 * k, 26 * k, 7 * k, p.accent);
      }
      const inset = steps ? mark + 32 * k : 56 * k;
      write(ctx, item, INNER - (steps ? inset : mark + 32 * k), text, drawing ? { x: EDGE + inset, y: y + (steps ? Math.max(0, (mark - text.size * 1.32) / 2) : 0) } : undefined);
      y += tall + 40 * k;
    });
    y -= 40 * k;
    note();
  } else if (card.layout === 'compare') {
    title(76);
    const gap = 28;
    const width = (INNER - gap) / 2;
    const text: Style = { size: 34 * k, weight: 470, color: p.text, lead: 1.32 };
    const column = (name: string, items: string[], x: number, first: boolean, height?: number): number => {
      let at = y + 36 * k;
      if (height !== undefined) box(ctx, x, y, width, height, 24, first ? p.accent : p.panel);
      const color = first ? p.onAccent : p.text;
      const line = (t: string, s: Style) => { at += write(ctx, t, width - 72, s, height === undefined ? undefined : { x: x + 36, y: at }); };
      line(name, { size: 40 * k, weight: 700, color, lead: 1.2 });
      for (const item of items) { at += 24 * k; line(item, { ...text, color }); }
      return at + 40 * k - y;
    };
    const height = Math.max(column(card.leftTitle, card.items, EDGE, true), column(card.rightTitle, card.others, EDGE + width + gap, false));
    if (drawing) { column(card.leftTitle, card.items, EDGE, true, height); column(card.rightTitle, card.others, EDGE + width + gap, false, height); }
    y += height;
    note();
  } else if (card.layout === 'code') {
    title(72);
    const rows = card.code.replace(/\s+$/, '').split('\n');
    ctx.font = `450 100px ${MONO}`; ctx.letterSpacing = '0px';
    const widest = Math.max(1, ...rows.map((r) => ctx.measureText(r).width));
    // Code is never wrapped, because that would change it.
    const size = Math.min(34 * k, ((INNER - 88) / widest) * 100);
    const height = rows.length * size * 1.55 + 88;
    if (drawing) {
      box(ctx, EDGE, y, INNER, height, 24, p.panel);
      ctx.font = `450 ${size}px ${MONO}`; ctx.fillStyle = p.text;
      rows.forEach((r, i) => ctx.fillText(r, EDGE + 44, y + 44 + size * 1.55 * i + size * 1.12));
    }
    y += height;
    note();
  } else if (card.layout === 'number') {
    put(card.big, { size: 230 * k, weight: 760, color: p.accent, lead: 1.02 });
    y += 24 * k;
    put(card.title, { size: 66 * k, weight: 700, color: p.text, lead: 1.16 });
    note();
  } else {
    if (drawing) box(ctx, EDGE, y, 88 * k, 12 * k, 0, p.accent);
    y += 60 * k;
    put(card.title, { size: 82 * k, weight: 650, color: p.text, lead: 1.2 });
    note();
  }
  return y - from;
}

function drawCard(canvas: HTMLCanvasElement, card: PostCard, who: { name: string; headline: string }) {
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const p = PALETTES[card.palette];
  box(ctx, 0, 0, WIDTH, HEIGHT, 0, p.ground);
  const signed = Boolean(who.name);
  const room = HEIGHT - EDGE * 2 - (signed ? FOOT : 0);
  // The largest size at which everything fits, found in a few halvings.
  let low = 0.25;
  let high = 1.25;
  for (let i = 0; i < 12; i++) { const k = (low + high) / 2; if (body(ctx, card, p, k) <= room) low = k; else high = k; }
  const height = body(ctx, card, p, low);
  body(ctx, card, p, low, EDGE + Math.max(0, (room - height) * (['number', 'quote'].includes(card.layout) ? 0.5 : 0.28)));
  if (signed) {
    const y = HEIGHT - EDGE - 76;
    box(ctx, EDGE, y - 34, INNER, 2, 0, p.line);
    const one = (text: string, s: Style) => { const rows = lines(ctx, text, INNER, s); return rows.length > 1 ? `${rows[0]}…` : text; };
    const name: Style = { size: 34, weight: 680, color: p.text, lead: 1.2 };
    const headline: Style = { size: 28, color: p.soft, lead: 1.25 };
    write(ctx, one(who.name, name), INNER + 40, name, { x: EDGE, y });
    if (who.headline) write(ctx, one(who.headline, headline), INNER + 40, headline, { x: EDGE, y: y + 43 });
  }
}

/** Draws into the canvas and returns the picture as a PNG. */
export async function paint(canvas: HTMLCanvasElement, picture: PostPicture, who: { name: string; headline: string }): Promise<string> {
  if (picture.type === 'card') {
    await Promise.all([document.fonts.load(`600 40px ${SANS}`), document.fonts.load(`40px ${MONO}`)]);
    drawCard(canvas, picture.card, who);
    return canvas.toDataURL('image/png');
  }
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(picture.svg)}`;
  await image.decode().catch(() => { throw new Error('The drawing could not be read. Ask for another one.'); });
  const [, , w, h] = /viewBox=["']\s*([\d.-]+)[\s,]+([\d.-]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(picture.svg)?.slice(1).map(Number) ?? [0, 0, 1200, 1200];
  canvas.width = 1200;
  canvas.height = Math.round(1200 * Math.min(2, Math.max(0.4, (h ?? 1) / (w || 1))));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}
