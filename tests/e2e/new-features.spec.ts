import type { LeetState } from '../../src/shared/types.ts';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { addDays, formatDay, localDay } from '../../src/shared/dates.ts';
import { collectLinks, expect, go, openedLinks, RAG, test, writeNote } from './cobalt.ts';
import { PLAYLIST_LINK } from './web.ts';

const dayName = (n: number) => formatDay(addDays(localDay(), n), { day: 'numeric', month: 'long' });

test('news: one edition a day, with a summary, kept in the library', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await go(page, '#/news');
  await expect(page.getByText('A quiet day, with one release that matters.')).toBeVisible();
  await expect(page.locator('.story')).toHaveCount(7);
  await page.getByRole('link', { name: 'Sample: a smaller model for long tasks' }).click();
  await expect(page.getByText('A new model is out.')).toBeVisible();
  await writeNote(page, 'Try this in my agent.');
  const calls = readFileSync(join(cobalt.root, 'claude.jsonl'), 'utf8').trim().split('\n').length;
  await app.close();

  // Within a day nothing is fetched or summarised again, and the library needs no internet.
  cobalt.env = { COBALT_REPLIES: '' };
  const { page: again } = await cobalt.open();
  await go(again, '#/news');
  await expect(again.getByText('A quiet day, with one release that matters.')).toBeVisible();
  await expect(again.getByText('The last update failed')).toBeHidden();
  await again.getByLabel('Search the library').fill('planner');
  await expect(again.locator('.story')).toHaveCount(1);
  expect(readFileSync(join(cobalt.root, 'claude.jsonl'), 'utf8').trim().split('\n')).toHaveLength(calls);
});

test('hackathons: join one, tick a step, get ideas, and see it on the calendar', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await go(page, '#/hackathons');
  const card = page.getByRole('article').filter({ hasText: 'Sample Agents Challenge' });
  await expect(card.getByText('9 days left')).toBeVisible();
  await card.getByRole('button', { name: 'I joined this' }).click();
  await card.getByRole('link', { name: 'Open steps' }).click();
  await page.getByRole('checkbox', { name: 'Choose an idea' }).click();
  await expect(page.getByText('1 of 5 done')).toBeVisible();
  await expect(page.getByText('Ship log')).toBeVisible();
  await collectLinks(app);
  await page.getByRole('button', { name: 'Open its page' }).click();
  await expect.poll(() => openedLinks(app)).toEqual(['https://sample-1.devpost.com/']);

  await go(page, '#/calendar');
  const bar = page.locator('.bar', { hasText: 'Sample Agents Challenge' }).first();
  await expect(bar).toHaveAttribute('title', /20% done/);
  await expect(bar.locator('i')).toHaveAttribute('style', /scaleX\(0\.2\)/);
});

test('calendar: add an event, drag it to another day, change it, delete it', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/calendar');
  // The middle of the month is never at the edge of the page.
  const middle = `${localDay().slice(0, 8)}15`;
  await page.getByRole('button', { name: 'Add event' }).click();
  await page.getByLabel('Name').fill('Mock interview');
  await page.getByLabel('From').fill(middle);
  await page.getByLabel('To', { exact: true }).fill(middle);
  await page.getByRole('button', { name: 'Save event' }).click();
  const bar = page.locator('.bar', { hasText: 'Mock interview' });
  const cell = page.getByRole('button', { name: `Add an event on ${formatDay(addDays(middle, 1), { day: 'numeric', month: 'long' })}`, exact: true });
  await bar.dragTo(cell);
  await expect(bar).toHaveAttribute('title', new RegExp(formatDay(addDays(middle, 1))));
  // A drag so quick that the page has had no time to redraw since it began.
  await page.evaluate(([from, to]) => {
    const dataTransfer = new DataTransfer();
    const { left, top } = from!.getBoundingClientRect();
    const send = (el: Element, type: string) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, clientX: left + 5, clientY: top + 5 }));
    send(from!, 'dragstart'); send(to!, 'dragover'); send(to!, 'drop'); send(from!, 'dragend');
  }, [await bar.elementHandle(), await page.getByRole('button', { name: `Add an event on ${formatDay(addDays(middle, 2), { day: 'numeric', month: 'long' })}`, exact: true }).elementHandle()] as const);
  await expect(bar).toHaveAttribute('title', new RegExp(formatDay(addDays(middle, 2))));
  await expect(bar).not.toHaveClass(/moving/);
  await bar.click();
  await page.getByRole('slider').fill('40');
  await page.getByRole('button', { name: 'Save event' }).click();
  await expect(bar).toHaveAttribute('title', /40% done/);
  await bar.click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(bar).toHaveCount(0);
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: 'This month' }).click();
});

test('courses: add a playlist, watch, note the time, and pick up where it stopped', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await go(page, '#/courses');
  await page.getByRole('button', { name: 'Add course' }).click();
  await page.getByLabel('YouTube links').fill(PLAYLIST_LINK);
  await page.getByRole('dialog', { name: 'Add course' }).getByRole('button', { name: 'Add course' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sample: Transformers in three parts' })).toBeVisible();
  const videos = page.getByRole('list', { name: 'Videos' });
  await expect(videos.getByRole('listitem')).toHaveCount(3);

  // One click plays in the stand-in player and moves it to 1:05. The second pauses at 2:10.
  const player = page.frameLocator('.player iframe').locator('body');
  await player.click();
  await player.click();
  await expect(page.getByRole('button', { name: 'Insert time' })).toBeEnabled();
  await page.getByRole('button', { name: 'Insert time' }).click();
  await expect(page.getByRole('textbox', { name: 'Note' })).toContainText('2:10');
  await page.keyboard.type('tokens are not words');
  await expect(page.getByRole('complementary', { name: 'Your note' }).getByRole('status')).toHaveText('Saved');
  await videos.getByRole('button', { name: /Part 2/ }).first().click();
  await expect(page.getByRole('textbox', { name: 'Note' })).not.toContainText('2:10');
  await page.getByRole('button', { name: 'Mark as watched' }).click();
  await expect(page.getByText(/^1 of 3 videos watched/)).toBeVisible();
  await app.close();

  const { page: again } = await cobalt.open();
  await go(again, '#/courses');
  await expect(again.getByText('Next: Part 1: Tokens at 2:10')).toBeVisible();
  await go(again, '#/notes');
  await again.getByRole('link', { name: /Part 1/ }).click();
  await again.getByRole('link', { name: 'Open its page' }).click();
  await expect(again.getByRole('heading', { name: 'Part 1: Tokens' })).toBeVisible();
  expect(readdirSync(join(cobalt.data, 'notes'), { recursive: true }).map(String).some((f) => f.includes('Part 1'))).toBe(true);
});

test('LeetCode: connect, see what is solved, and plan a review', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/settings/apps');
  await page.getByLabel('LeetCode username').fill('sample-user');
  await page.getByRole('button', { name: 'Connect LeetCode' }).click();
  await expect(page.getByText('Connected as sample-user')).toBeVisible();
  // Waits for the helper to finish, and shows its own words if it could not.
  await expect.poll(async () => { const s = await page.evaluate(() => window.cobalt.call('leetcode.state', undefined)); const sync = s.ok ? (s.value as LeetState).sync : null; return sync ? sync.error || Boolean(sync.succeededAt) : s; }, { timeout: 60_000 }).toBe(true);
  await expect(page.getByText('Updated just now.').first()).toBeVisible();
  await go(page, '#/leetcode');
  await expect(page.getByText('2 of 150 solved in NeetCode 150')).toBeVisible({ timeout: 20_000 });
  await go(page, '#/leetcode/two-sum');
  await expect(page.getByText('LeetCode reported this one.')).toBeVisible();
  await page.getByRole('button', { name: 'Shaky' }).click();
  await expect(page.getByText('Due today: how well did it go this time?')).toBeHidden();
  await go(page, '#/leetcode/contains-duplicate');
  await page.getByRole('button', { name: 'Mark as solved' }).click();
  await expect(page.getByRole('heading', { name: `Solved on ${dayName(0)}` })).toBeVisible();
});

test('Claude: ask in the dock, get new problems, and delete one', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await page.getByRole('button', { name: 'Open Claude Code' }).click();
  const dock = page.getByRole('dialog', { name: 'Claude Code' });
  await dock.getByRole('button', { name: 'Got it' }).click();
  await dock.getByLabel('Message Claude').fill('Please write problems on chunking');
  await page.keyboard.press('Enter');
  await expect(dock.getByText('2 new problems in Practice')).toBeVisible();
  await dock.getByRole('link', { name: 'Split a list' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Split a list' })).toBeVisible();
  await expect(page.getByText('Written by Claude')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open in editor' })).toBeVisible();
  await dock.getByRole('button', { name: 'Delete Split a list' }).click();
  await expect(dock.getByText('1 new problem in Practice')).toBeVisible();
  const last = JSON.parse(readFileSync(join(cobalt.root, 'claude.jsonl'), 'utf8').trim().split('\n').at(-1)!) as { args: string[] };
  expect(last.args).toContain('--restricted');
  expect(last.args[last.args.indexOf('--tools') + 1]).toBe('Read,Glob,Grep');

  // The form in Practice does the same without a chat.
  await dock.getByRole('button', { name: 'Close' }).click();
  await go(page, '#/practice');
  await page.getByRole('button', { name: 'New problems' }).click();
  await page.getByLabel('What about?').fill('Caching');
  await page.getByRole('button', { name: 'Write 5 problems' }).click();
  await expect(page.getByText('Why did the cache miss?').first()).toBeVisible();
});

test('Claude: a reached limit is explained and nothing else stops', async ({ cobalt }) => {
  cobalt.env['FAKE_CLAUDE'] = 'limit';
  const { page } = await cobalt.start();
  await page.getByRole('button', { name: 'Open Claude Code' }).click();
  await page.getByLabel('Message Claude').fill('Hello');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Your Claude plan has reached its limit');
  await expect(page.getByLabel('Message Claude')).toHaveValue('Hello');
  await go(page, '#/news');
  await expect(page.locator('.story')).toHaveCount(7);
});

test('notes: links lead to other notes, tags filter, and the graph shows both', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, `#/lesson/${RAG}`);
  await writeNote(page, '# Mine\nSee [[Chunking]] first.\n#rag');
  await page.getByRole('heading', { level: 1 }).click();
  await page.locator('.cm-wiki').click();
  await expect(page.getByLabel('Note name')).toHaveValue('Chunking');
  await expect(page.getByText('Linked from')).toBeVisible();
  await page.getByRole('button', { name: '#rag' }).click();
  await expect(page.locator('.note-list li')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Graph' }).click();
  await expect(page.locator('.note-graph').first()).toBeVisible();
});

test('back: deeper pages return to where you were, main pages have no button', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  const back = page.getByRole('button', { name: 'Back', exact: true });
  for (const main of ['today', 'roadmap', 'courses', 'notes', 'maps', 'practice', 'leetcode', 'hackathons', 'calendar', 'news', 'jobs', 'settings']) {
    await go(page, `#/${main}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(back).toHaveCount(0);
  }
  await go(page, '#/practice');
  await page.getByLabel('Search questions').fill('reranker');
  await page.getByRole('link', { name: 'The retriever model and the reranker model' }).click();
  await back.click();
  await expect(page.getByLabel('Search questions')).toHaveValue('reranker');
});

test('practice: star a question, put it in a playlist, and find both again', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/practice');
  await page.getByRole('button', { name: 'New playlist' }).click();
  await page.getByLabel('Name').fill('RAG round');
  await page.getByRole('dialog').getByRole('button', { name: /playlist/i }).click();
  await go(page, '#/practice');
  await page.getByLabel('Search questions').fill('reranker');
  await page.getByRole('link', { name: 'The retriever model and the reranker model' }).click();
  await page.getByRole('button', { name: 'Star', exact: true }).click();
  await page.getByLabel('Add to playlist').selectOption({ label: 'RAG round' });
  await go(page, '#/practice');
  await page.getByLabel('Search questions').fill('');
  await page.getByRole('button', { name: 'Starred' }).click();
  await expect(page.getByRole('link', { name: 'The retriever model and the reranker model' })).toBeVisible();
  await page.getByRole('link', { name: /RAG round/ }).click();
  await expect(page.getByText('0 of 1 question answered')).toBeVisible();
});

test('without internet the app opens and says what it could not do', async ({ cobalt }) => {
  cobalt.env = { COBALT_REPLIES: '' };
  const { page } = await cobalt.start();
  await go(page, '#/news');
  await expect(page.getByText('The last update failed')).toBeVisible();
  await go(page, `#/lesson/${RAG}`);
  await expect(page.locator('.figure').first()).toBeVisible();
});

test('updates: found on opening, downloaded, and installed after saving', async ({ cobalt }) => {
  cobalt.env['COBALT_UPDATE'] = '9.0.0';
  const { app, page } = await cobalt.start();
  await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
  await go(page, '#/settings');
  await expect(page.getByText('Version 9.0.0 is out.')).toBeVisible();
  await page.getByRole('button', { name: 'Download update' }).click();
  await expect(page.getByText('Version 9.0.0 is downloaded and ready.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Restart to update' })).toBeVisible();
  await page.screenshot({ path: 'test-results/updates.png' });
  const closed = app.waitForEvent('close');
  await page.getByRole('button', { name: 'Restart and update' }).click();
  await closed;
  expect(readdirSync(join(cobalt.data, 'backups')).some((f) => f.includes('manual'))).toBe(true);
});

test('updates: checking by hand, and switching the check off', async ({ cobalt }) => {
  cobalt.env['COBALT_UPDATE'] = '';
  const { page } = await cobalt.start();
  await go(page, '#/settings');
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await expect(page.getByText('This is the newest version.')).toBeVisible();
  await page.getByRole('checkbox', { name: /Look for updates by itself/ }).or(page.getByRole('switch', { name: /Look for updates by itself/ })).first().click();
  await expect.poll(() => page.evaluate(async () => { const s = await window.cobalt.call('settings.get', undefined); return s.ok && (s.value as { updatesOn: boolean }).updatesOn; })).toBe(false);
});
