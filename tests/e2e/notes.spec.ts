import type { Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, go, RAG, test } from './cobalt.ts';

const note = (page: Page) => page.getByRole('textbox', { name: 'Note' });
/** Pastes without the clipboard of the computer, which other tests share. */
const paste = (page: Page, text: string, more: Record<string, string> = {}) => note(page).evaluate((el, data) => {
  const d = new DataTransfer();
  for (const [type, value] of Object.entries(data)) d.setData(type, value);
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
}, { 'text/plain': text, ...more });
const onDisk = (dir: string): string => readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.md')).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
const PYTHON = 'def softmax(x):\n    # Keep it stable\n    e = np.exp(x - x.max())\n    return e / e.sum()';

test('pasted code becomes a coloured block, and writing stays writing', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, `lesson/${RAG}`);
  await note(page).click();
  await paste(page, 'Overlap keeps context.\nSmall pieces are easier to find.');
  await expect(page.locator('.cm-coded')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await paste(page, PYTHON);
  await expect(page.locator('.cm-code-bar')).toContainText('Python');
  // The language arrives a moment later. Then a keyword, a name and a comment each have a colour of their own.
  const color = (text: string) => page.locator('.cm-coded span', { hasText: new RegExp(`^${text}$`) }).first().evaluate((el) => getComputedStyle(el).color);
  await expect.poll(async () => new Set([await color('def'), await color('softmax'), await color('# Keep it stable'), await note(page).evaluate((el) => getComputedStyle(el).color)]).size).toBe(4);
  // The cursor is below the block, so writing goes on there.
  await page.keyboard.type('After the code.');
  await expect.poll(() => onDisk(cobalt.data)).toContain(`find.\n\`\`\`python\n${PYTHON}\n\`\`\`\nAfter the code.`);

  // An editor says which language it is, even when one cannot tell by reading.
  await page.keyboard.press('Enter');
  await paste(page, 'a\nb', { 'vscode-editor-data': JSON.stringify({ version: 1, mode: 'rust' }) });
  await expect(page.locator('.cm-code-bar').last()).toContainText('Rust');
  // With Shift held it is pasted as it is.
  await page.keyboard.down('Shift');
  await paste(page, 'print(1)\nprint(2)');
  await page.keyboard.up('Shift');
  await expect(page.locator('.cm-code-bar')).toHaveCount(2);
  // Inside a block it is only more code.
  await page.locator('.cm-coded', { hasText: 'return e' }).click();
  await page.keyboard.press('End');
  await paste(page, '\nprint(softmax(scores))');
  await expect(page.locator('.cm-code-bar')).toHaveCount(2);
  await expect(page.locator('.cm-coded', { hasText: 'print(softmax(scores))' })).toBeVisible();
});

test('code in a note can be copied', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, `lesson/${RAG}`);
  await page.evaluate(() => { const w = window as unknown as { copied: string }; navigator.clipboard.writeText = async (t) => { w.copied = t; }; });
  await note(page).click();
  await paste(page, PYTHON);
  await page.locator('.cm-code-bar button').click();
  await expect(page.locator('.cm-code-bar button')).toHaveText('Copied');
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(PYTHON);
});

test('headings in a note close, stay closed, and open again', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, `lesson/${RAG}`);
  await note(page).fill('# One\nfirst text\n## Inner\ninner text\n# Two\nsecond text');
  await page.getByRole('button', { name: 'Collapse Inner' }).click();
  await expect(note(page)).not.toContainText('inner text');
  await expect(note(page)).toContainText('second text');
  await page.getByRole('button', { name: 'Expand Inner' }).click();
  await expect(note(page)).toContainText('inner text');
  await page.getByRole('button', { name: 'Collapse One' }).click();
  await expect(note(page)).not.toContainText('first text');
  await expect(note(page)).not.toContainText('inner text');
  await expect(note(page)).toContainText('second text');
  // Only the view changes, never the file.
  await expect.poll(() => onDisk(cobalt.data)).toContain('# One\nfirst text\n## Inner\ninner text\n# Two\nsecond text');

  await go(page, 'today');
  await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
  await go(page, `lesson/${RAG}`);
  await expect(page.getByRole('button', { name: 'Expand One' })).toBeVisible();
  await expect(note(page)).not.toContainText('first text');
  await page.locator('.cm-folded').click();
  await expect(note(page)).toContainText('first text');
  await note(page).click();
  await page.keyboard.press('Control+Alt+[');
  await expect(note(page)).not.toContainText('second text');
  await page.keyboard.press('Control+Alt+]');
  await expect(note(page)).toContainText('second text');
});

test('headings in a lesson close, and the outline opens them', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  // The outline needs a wide window, so this one is made wide wherever the test runs.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1440, 800));
  await go(page, `lesson/${RAG}`);
  const part = page.locator('.notes .part').first();
  const body = part.locator('> .part-body');
  const name = (await part.getByRole('heading').first().textContent())!;
  await expect(body).toBeVisible();
  await part.getByRole('button', { name: `Collapse ${name}` }).click();
  await expect(body).toBeHidden();
  await page.getByRole('navigation', { name: 'In this lesson' }).getByRole('button', { name, exact: true }).click();
  await expect(body).toBeVisible();
  await part.getByRole('heading').first().click();
  await expect(body).toBeHidden();
});
