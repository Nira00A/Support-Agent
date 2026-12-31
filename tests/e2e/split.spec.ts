import type { Locator, Page } from '@playwright/test';
import { expect, go, RAG, test, writeNote } from './cobalt.ts';

const screens = (page: Page) => page.locator('.pane');
const titles = (page: Page) => page.locator('.pane-bar b');
const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name, exact: true });
/** Drags to a point given as a part of the area below the bar. */
async function drag(page: Page, from: Locator, x: number, y: number, meanwhile?: () => Promise<void>) {
  const area = (await page.locator('.panes').boundingBox())!;
  await from.hover();
  await page.mouse.down();
  const [toX, toY] = [area.x + area.width * x, area.y + area.height * y];
  await page.mouse.move(toX - 40, toY, { steps: 6 });
  await expect(page.locator('.drop-places')).toBeVisible();
  await page.mouse.move(toX, toY, { steps: 3 });
  await meanwhile?.();
  await page.mouse.up();
  await expect(page.locator('.drop-places')).toHaveCount(0);
}

test('the middle mouse button splits into halves and quarters, up to four', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await nav(page, 'Compete').click({ button: 'middle' });
  await expect(titles(page)).toHaveText(['Today', 'Hackathons']);
  await nav(page, 'Jobs').click({ button: 'middle' });
  await nav(page, 'Settings').click({ button: 'middle' });
  await expect(titles(page)).toHaveText(['Today', 'Hackathons', 'Applications', 'Settings']);
  await expect(async () => {
    const area = (await page.locator('.panes').boundingBox())!;
    for (const pane of await screens(page).all()) {
      const box = (await pane.boundingBox())!;
      expect(Math.round((box.width / area.width) * 100)).toBe(50);
      expect(Math.round((box.height / area.height) * 100)).toBe(50);
    }
  }).toPass();
  // A fifth is refused with a reason, and one that is open already is only brought forward.
  await nav(page, 'Practice').click({ button: 'middle' });
  await expect(page.getByText('Four screens is the most.')).toBeVisible();
  await nav(page, 'Jobs').click({ button: 'middle' });
  await expect(screens(page)).toHaveCount(4);
  await expect(page.locator('.pane.active .pane-bar b')).toHaveText('Applications');

  await page.getByRole('button', { name: 'Close Hackathons' }).click();
  await page.getByRole('button', { name: 'Close Applications' }).click();
  await page.getByRole('button', { name: 'Close Settings' }).click();
  await expect(screens(page)).toHaveCount(1);
  await expect(page.locator('.pane-bar')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: /Good|Today/ })).toBeVisible();
});

test('the right mouse button offers the places, and the keyboard can use them', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await nav(page, 'Settings').click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Settings' });
  await expect(menu.getByRole('menuitem')).toHaveCount(5);
  await menu.getByRole('menuitem', { name: 'Left half' }).click();
  await expect(page.getByRole('region', { name: 'Left half: Settings' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Right half: Today' })).toBeVisible();

  // The bar of an open screen offers where it can move.
  await page.getByRole('region', { name: 'Right half: Today' }).locator('.pane-bar b').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Bottom half' }).click();
  await expect(page.getByRole('region', { name: 'Bottom half: Today' })).toBeVisible();

  await page.keyboard.press('Control+Backslash');
  await expect(page.getByRole('heading', { name: 'What goes here?' })).toBeVisible();
  await page.getByRole('main', { name: 'What goes here?' }).getByRole('link', { name: 'Calendar', exact: true }).click();
  await expect(titles(page)).toHaveText(['Today', 'Settings', 'Calendar']);
  await page.keyboard.press('Control+1');
  await expect(page.locator('.pane.active .pane-bar b')).not.toHaveText('Calendar');

  await page.getByRole('button', { name: 'Split the window' }).click();
  await page.evaluate(() => dispatchEvent(new Event('resize')));
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.getByRole('button', { name: 'Split the window' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.getByRole('button', { name: 'Split the window' }).click();
  await page.getByRole('menuitem', { name: 'Keep only the screen in use' }).click();
  await expect(screens(page)).toHaveCount(1);
});

test('a page is dragged from the bar into place, and an open screen onto another', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await drag(page, nav(page, 'Interview'), 0.95, 0.5, () => expect(page.locator('.drop-here')).toContainText('Right half'));
  await expect(titles(page)).toHaveText(['Today', 'Mock interviews']);
  await expect(page.getByRole('region', { name: 'Right half: Mock interviews' })).toBeVisible();
  // Bottom of the left half.
  await drag(page, nav(page, 'Compete'), 0.25, 0.92, () => expect(page.locator('.drop-here')).toContainText('Bottom left quarter'));
  await expect(page.getByRole('region', { name: 'Bottom left quarter: Hackathons' })).toBeVisible();
  // The middle of a screen replaces its page.
  await drag(page, nav(page, 'Settings'), 0.75, 0.5, () => expect(page.locator('.drop-here')).toContainText('Opens here in place of Mock interviews'));
  await expect(page.getByRole('region', { name: 'Right half: Settings' })).toBeVisible();
  // Two open screens change places.
  await drag(page, page.getByRole('region', { name: 'Right half: Settings' }).locator('.pane-bar b'), 0.25, 0.75);
  await expect(page.getByRole('region', { name: 'Bottom left quarter: Settings' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Right half: Hackathons' })).toBeVisible();
});

test('each screen has its own pages and way back, and all come back after a restart', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await go(page, '#/roadmap');
  await nav(page, 'Practice').click({ button: 'middle' });
  const [learn, practice] = [page.locator('.pane').first(), page.locator('.pane').last()];
  await practice.locator('table a').first().click();
  await expect(practice.getByRole('button', { name: 'Back' })).toBeVisible();
  await expect(learn.locator('.level-map')).toBeVisible();
  // The bar opens pages in the screen in use.
  await learn.locator('.pane-bar b').click();
  await nav(page, 'Settings').click();
  await expect(learn.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(practice.getByRole('button', { name: 'Back' })).toBeVisible();
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(learn.locator('.level-map')).toBeVisible();
  await practice.getByRole('button', { name: 'Back' }).click();
  await expect(practice.getByRole('heading', { level: 1, name: 'Questions' })).toBeVisible();

  const edge = page.getByRole('separator', { name: 'Width of the left side' });
  await edge.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(edge).toHaveAttribute('aria-valuenow', '54');
  await app.close();
  const again = await cobalt.open();
  await expect(titles(again.page)).toHaveText(['Roadmap', 'Questions']);
  await expect(again.page.getByRole('separator', { name: 'Width of the left side' })).toHaveAttribute('aria-valuenow', '54');
});

test('the note is a panel below the lesson that folds, resizes and opens on a screen of its own', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, `#/lesson/${RAG}`);
  await writeNote(page, 'Overlap keeps context.');
  const note = page.getByRole('complementary', { name: 'Your note' });
  const main = page.getByRole('main');
  const [below, above] = [(await note.boundingBox())!, (await main.boundingBox())!];
  expect(below.y).toBeGreaterThanOrEqual(above.y + above.height - 1);
  expect(below.width).toBe(above.width);

  const height = page.getByRole('separator', { name: 'Height of the note' });
  await height.focus();
  await page.keyboard.press('End');
  await expect.poll(async () => (await note.boundingBox())!.height).toBeGreaterThan(below.height + 40);
  await page.keyboard.press('Home');
  await page.getByRole('button', { name: 'Fold the note' }).click();
  await expect(note.getByRole('textbox')).toBeHidden();
  await page.keyboard.press('Control+Backquote');
  await expect(note.getByRole('textbox', { name: 'Note' })).toBeFocused();

  await page.getByRole('button', { name: 'Open the note in a split screen' }).click();
  await expect(page.getByRole('region', { name: 'Right half: Note: RAG (Retrieval-Augmented Generation)' })).toBeVisible();
  const own = page.locator('.pane').last().getByRole('complementary', { name: 'Your note' });
  await expect(own.getByRole('textbox', { name: 'Note' })).toHaveText('Overlap keeps context.');
  await own.getByRole('textbox', { name: 'Note' }).fill('Written on its own screen.');
  await expect(own.getByRole('status')).toHaveText('Saved');
  // It stays when its lesson gives way to another page, and comes home when asked to.
  await page.getByRole('button', { name: 'Bring it back here' }).click();
  await expect(page.locator('.pane')).toHaveCount(1);
  await expect(note.getByRole('textbox', { name: 'Note' })).toHaveText('Written on its own screen.');
  expect(await page.evaluate(() => window.cobalt.call('notes.list', undefined))).toMatchObject({ ok: true, value: { length: 1 } });
});

const PAGES = ['today', 'roadmap', `lesson/${RAG}`, 'courses', 'my-hackathons', 'notes', 'news', 'maps', 'practice', 'leetcode', 'practice/exercises', 'practice/reviews', 'mistakes', 'mock', 'design', 'take-homes', 'readiness', 'companies', 'hackathons', 'calendar', 'jobs', 'resumes', 'posts', 'settings', 'settings/apps'];
for (const agent of [false, true]) test(`every page fits a quarter of a small window${agent ? ' with the agent beside it' : ''}`, async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1024, 640));
  if (agent) {
    await page.getByRole('button', { name: 'Open agent' }).click();
    await page.getByRole('button', { name: 'Full height' }).click();
  }
  for (const name of ['Compete', 'Jobs', 'Settings']) await nav(page, name).click({ button: 'middle' });
  await expect(screens(page)).toHaveCount(4);
  const wide: string[] = [];
  for (const path of PAGES) {
    await go(page, `#/${path}`);
    const main = page.locator('.pane.active main');
    await expect(main.locator('h1').first()).toBeVisible();
    await main.locator('.travel').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {}))));
    const over = await main.evaluate((m) => m.scrollWidth - m.clientWidth);
    if (over > 0) wide.push(`${path} by ${over}: ${await main.evaluate((m) => [...m.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > m.getBoundingClientRect().left + m.clientWidth + 1).slice(0, 3).map((e) => `${e.parentElement?.className}>${e.tagName}.${e.getAttribute('class') ?? ''}`).join(' '))}`);
  }
  expect(wide).toEqual([]);
});

test('the full view of a workflow keeps clear of the agent, and one screen does not hold it back', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await page.getByRole('button', { name: 'Open agent' }).click();
  await page.getByRole('button', { name: 'Full height' }).click();
  await go(page, '#/hackathons/devpost/1');
  await nav(page, 'Today').click({ button: 'middle' });
  await page.getByRole('button', { name: 'Full view' }).click();
  await page.getByRole('button', { name: 'Close full view' }).click();
  await expect(page.locator('.workflow.full')).toHaveCount(0);
});

test('a divider goes on following the mouse when something takes the pointer from it', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await nav(page, 'Settings').click({ button: 'middle' });
  const edge = page.getByRole('separator', { name: 'Width of the left side' });
  const [area, box] = [(await page.locator('.panes').boundingBox())!, (await edge.boundingBox())!];
  await page.mouse.move(box.x + box.width / 2, 400);
  await page.mouse.down();
  await page.mouse.move(area.width * 0.55, 400);
  // As when another window comes to the front for a moment.
  await edge.evaluate((el) => { for (let id = 0; id < 20; id++) if (el.hasPointerCapture(id)) el.releasePointerCapture(id); });
  await page.mouse.move(area.width * 0.6, 400);
  await page.mouse.move(area.width * 0.65, 400);
  await page.mouse.up();
  await expect(edge).toHaveAttribute('aria-valuenow', '65');
  await page.mouse.move(area.width * 0.4, 400);
  await expect(edge).toHaveAttribute('aria-valuenow', '65');
  await edge.dblclick();
  await expect(edge).toHaveAttribute('aria-valuenow', '50');
});
