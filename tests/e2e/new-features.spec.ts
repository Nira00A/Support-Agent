import type { LeetState } from '../../src/shared/types.ts';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { addDays, formatDay, localDay } from '../../src/shared/dates.ts';
import { collectLinks, expect, go, openApp, openedLinks, RAG, test, writeNote } from './cobalt.ts';
import { fakeOllama } from '../fixtures/agents/fake-ollama.ts';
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
  const row = page.getByRole('region', { name: 'Hackathons' }).locator('.time-row').filter({ hasText: 'Sample Agents Challenge' });
  const short = (n: number) => formatDay(addDays(localDay(), n), { day: 'numeric', month: 'short' });
  await expect(row).toContainText(`${short(-4)} to ${short(9)}, 20% done`);
  await expect(row.locator('.time-bar i')).toHaveAttribute('style', /width: 20%/);
});

test('hackathons: filter by prize money, star, and find the starred ones again', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/hackathons');
  const cards = page.getByRole('article');
  await expect(cards.filter({ hasText: 'Sample Agents Challenge' })).toBeVisible();
  const total = await cards.count();
  const prize = page.getByRole('combobox', { name: 'Prize money' });
  await prize.selectOption('paid');
  const paid = await cards.count();
  for (const text of await cards.allInnerTexts()) expect(text).toMatch(/Prize: .*[1-9]/);
  await prize.selectOption('unpaid');
  expect(paid).toBeGreaterThan(0);
  expect(await cards.count()).toBe(total - paid);
  await prize.selectOption('');

  await cards.filter({ hasText: 'Sample Voice Hack' }).getByRole('button', { name: 'Star' }).click();
  await page.getByRole('navigation', { name: 'Sections' }).getByText('Learn', { exact: true }).hover();
  await page.getByRole('link', { name: 'My hackathons' }).first().click();
  await expect(page.getByRole('heading', { name: 'My hackathons', level: 1 })).toBeVisible();
  await expect(cards).toHaveCount(1);
  await cards.getByRole('link', { name: 'Sample Voice Hack' }).click();
  await page.getByRole('button', { name: 'Starred' }).click();
  await go(page, '#/my-hackathons');
  await expect(page.getByText('Nothing is starred yet')).toBeVisible();
});

test('hackathons: ideas are new each time, and the agent is seen working', async ({ cobalt }) => {
  cobalt.env['FAKE_WAIT'] = '1500';
  const { page } = await cobalt.start();
  await go(page, '#/hackathons');
  await page.getByRole('article').filter({ hasText: 'Sample Agents Challenge' }).getByRole('heading').getByRole('link').click();
  await expect(page.getByRole('heading', { name: 'Ship log' })).toBeVisible();
  await page.getByRole('button', { name: 'Three more ideas' }).click();
  const working = page.getByRole('status', { name: 'Working on new ideas' });
  await expect(working).toContainText('your 1 earlier idea');
  // Leaving and coming back does not lose sight of it.
  await go(page, '#/today');
  await go(page, '#/hackathons/devpost/1');
  await expect(working).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Orchard Frost Watch' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Braille Menu Maker' })).toBeVisible();
  await expect(working).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Ship log' })).toHaveCount(1);
});

test('hackathons: draw a workflow with cards and lines, and find it again', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  const flow = page.getByRole('region', { name: 'Workflow' });
  const cards = flow.locator('.flow-card');
  await go(page, '#/hackathons');
  await page.getByRole('article').filter({ hasText: 'Sample Agents Challenge' }).getByRole('heading').getByRole('link').click();
  await page.getByRole('button', { name: 'Fold the note' }).click();
  await flow.scrollIntoViewIfNeeded();
  const pane = flow.locator('.react-flow__pane');
  await pane.dblclick({ position: { x: 200, y: 200 } });
  await page.keyboard.type('Collect the data');
  await page.keyboard.press('Escape');
  // The canvas stays where it was while a card is added and written on.
  const spot = (await cards.first().boundingBox())!;
  const canvas = (await pane.boundingBox())!;
  expect(Math.abs(spot.x + spot.width / 2 - canvas.x - 200)).toBeLessThan(3);
  await expect(cards).toHaveText(['Collect the data']);

  // A line pulled into empty space makes the next card.
  const from = (await cards.first().locator('[data-handleid="right"]').boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 200, from.y + 60, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.type('Train');
  await page.keyboard.press('Escape');
  await expect(cards).toHaveText(['Collect the data', 'Train']);
  await expect(flow.locator('.react-flow__edge')).toHaveCount(1);

  // The button can be dragged in, and two cards joined by hand.
  await flow.getByRole('button', { name: 'Add a card' }).dragTo(pane, { targetPosition: { x: 330, y: 390 } });
  await expect(cards).toHaveCount(3);
  const [dropped, board] = [(await cards.nth(2).boundingBox())!, (await pane.boundingBox())!];
  expect(Math.abs(dropped.y + dropped.height / 2 - board.y - 390)).toBeLessThan(6);
  await page.keyboard.type('Show it');
  await page.keyboard.press('Escape');
  await expect(cards.nth(2)).toHaveText('Show it');
  const [a, b] = [(await cards.nth(1).locator('[data-handleid="bottom"]').boundingBox())!, (await cards.nth(2).locator('[data-handleid="top"]').boundingBox())!];
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(flow.locator('.react-flow__edge')).toHaveCount(2);

  // Moving, deleting, taking the deletion back, and an idea as a card.
  const before = (await cards.first().boundingBox())!;
  await page.mouse.move(before.x + 60, before.y + 30);
  await page.mouse.down();
  await page.mouse.move(before.x + 60, before.y + 110, { steps: 6 });
  await page.mouse.up();
  expect((await cards.first().boundingBox())!.y).toBeGreaterThan(before.y + 50);
  await page.keyboard.press('Delete');
  await expect(cards).toHaveCount(2);
  await expect(flow.locator('.react-flow__edge')).toHaveCount(1);
  await flow.getByRole('button', { name: 'Undo delete' }).click();
  await expect(cards).toHaveCount(3);
  await expect(flow.locator('.react-flow__edge')).toHaveCount(2);
  await page.getByRole('button', { name: 'Add to workflow' }).click();
  await expect(cards.filter({ hasText: 'Ship log' })).toHaveCount(1);
  await expect(flow.getByRole('status')).toHaveText('Saved');

  await go(page, '#/today');
  await go(page, '#/hackathons/devpost/1');
  await expect(cards).toHaveCount(4);
  await flow.getByRole('button', { name: 'Full view' }).click();
  await expect(flow).toHaveClass(/full/);
  await page.keyboard.press('Escape');
  await expect(flow).not.toHaveClass(/full/);
});

test('today follows the chosen path, and every chosen path is kept with its progress', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  const plan = page.locator('.plan li');
  const path = page.getByLabel('Path', { exact: true });
  await expect(plan.first()).toContainText('Core for Applied AI engineer');
  const before = await plan.allInnerTexts();
  const first = await plan.first().getByRole('link').first().getAttribute('href');
  await page.evaluate(async (id) => window.cobalt.call('progress.known', { id, known: true }), first!.replace('#/lesson/', ''));
  await path.selectOption({ label: 'AI data engineer' });
  await expect(plan.first()).toContainText('Core for AI data engineer');
  expect(await plan.allInnerTexts()).not.toEqual(before);

  await go(page, '#/roadmap');
  const mine = page.getByRole('list', { name: 'My paths' });
  await expect(mine.getByRole('listitem')).toHaveCount(3);
  await expect(mine.getByRole('listitem').filter({ hasText: 'AI data engineer' })).toContainText('Today follows this path');
  await expect(mine.getByRole('listitem').filter({ hasText: 'Applied AI engineer' })).toContainText('1 of 108 lessons');
  await expect(page.locator('.level')).toHaveCount(103);
  await mine.getByRole('button', { name: 'Switch to this path' }).click();
  await expect(page.locator('.level')).toHaveCount(108);
  await expect(mine.getByRole('listitem').filter({ hasText: 'Applied AI engineer' })).toContainText('1 of 108 lessons');

  // Settings does the same.
  await go(page, '#/settings');
  await page.getByLabel('Role').selectOption({ label: 'Agentic AI engineer' });
  await go(page, '#/today');
  await expect(plan.first()).toContainText('Core for Agentic AI engineer');
  await go(page, '#/roadmap');
  await expect(mine.getByRole('listitem')).toHaveCount(4);
  await mine.getByRole('button', { name: 'Remove AI data engineer' }).click();
  await expect(mine.getByRole('listitem')).toHaveCount(3);
});

test('roadmap: every role has a path, and they show how to get from one to another', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/roadmap');
  await page.getByRole('tab', { name: 'Paths to every role' }).click();
  const lines = page.getByRole('group', { name: 'Paths to every role' }).getByRole('link');
  await expect(lines).toHaveCount(6);
  const agentic = page.getByRole('button', { name: /Agentic AI engineer/ });
  await expect(agentic).toContainText(/Learn \d+ more clusters: \d+ lessons/);
  await agentic.click();
  await expect(page.locator('.bridge').getByText('Run agents in production')).toBeVisible();
  await page.getByRole('button', { name: 'See the Agentic AI engineer path' }).click();
  await expect(page.getByRole('heading', { name: 'Agentic AI engineer', level: 2, exact: true })).toBeVisible();
  await expect(page.locator('.stage').first()).toContainText('From scratch');
  await expect(page.locator('.stage').last()).toContainText('Advanced');
  await page.getByRole('button', { name: 'Choose this path' }).click();
  await expect(page.getByText('Today follows this path')).toBeVisible();
  await page.locator('.level .key').first().click();
  await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
});

test('calendar: every thing has its own row, says when it starts and ends, and can be dragged', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  const at = (n: number) => addDays(localDay(), n);
  const short = (n: number) => formatDay(at(n), { day: 'numeric', month: 'short' });
  await page.evaluate(async (days) => { for (const [i, [from, to]] of days.entries()) await window.cobalt.call('calendar.save', { title: `Event ${i + 1}`, startsOn: from!, endsOn: to!, progress: 0, color: 'blue', details: '' }); }, [[at(1), at(6)], [at(2), at(6)], [at(2), at(4)]]);
  await go(page, '#/calendar');
  await page.getByRole('button', { name: 'Add event' }).click();
  await page.getByLabel('Name').fill('Mock interview');
  await page.getByLabel('From').fill(at(5));
  await page.getByLabel('To', { exact: true }).fill(at(6));
  await page.getByRole('button', { name: 'Save event' }).click();
  const row = page.locator('.time-row').filter({ hasText: 'Mock interview' });
  await expect(row).toContainText(`${short(5)} to ${short(6)}`);

  // Events on the same days, and the stages of the path, never touch each other.
  const boxes = await page.locator('.time-row').evaluateAll((rows) => rows.map((r) => { const { top, bottom } = r.getBoundingClientRect(); return { top, bottom, bars: r.querySelectorAll('.time-bar').length }; }));
  expect(boxes.length).toBeGreaterThan(4);
  for (const [i, box] of boxes.entries()) { expect(box.bars).toBe(1); if (i > 0) expect(box.top).toBeGreaterThanOrEqual(boxes[i - 1]!.bottom - 0.5); }

  // The bar begins on the day that the row names.
  const bar = row.locator('.time-bar');
  const under = async (n: number) => (await page.getByRole('button', { name: `Add an event on ${dayName(n)}`, exact: true }).boundingBox())!;
  const left = async () => (await bar.boundingBox())!.x;
  expect(Math.abs(await left() - (await under(5)).x)).toBeLessThan(3);
  await bar.scrollIntoViewIfNeeded();
  const [box, step] = [(await bar.boundingBox())!, (await under(5)).width];
  await page.mouse.move(box.x + 8, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + 8 + step * 2, box.y + 8, { steps: 4 });
  await page.mouse.up();
  await expect(row).toContainText(`${short(7)} to ${short(8)}`);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => page.evaluate(async () => { const e = await window.cobalt.call('calendar.events', undefined); return e.ok && (e.value as { title: string; startsOn: string }[]).find((x) => x.title === 'Mock interview')!.startsOn; })).toBe(at(7));

  await row.getByRole('button', { name: /Mock interview/ }).click();
  await page.getByRole('slider').fill('40');
  await page.getByRole('button', { name: 'Save event' }).click();
  await expect(row).toContainText('40% done');

  // A kind can be left out, and the month names first and last days.
  await page.getByRole('button', { name: 'Your path' }).click();
  await expect(page.getByRole('region', { name: 'Your path' })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Month' }).click();
  for (const n of [7, 8]) if (at(n).slice(0, 7) !== localDay().slice(0, 7)) { await page.getByRole('button', { name: 'Next month' }).click(); break; }
  await page.locator('.day', { hasText: 'Ends: Mock interview' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Mock interview/ }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.day', { hasText: 'Mock interview' })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Timeline' }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: 'Later' }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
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

  // One click plays in the stand-in player and moves it to 1:05. The second pauses at 2:10. The browser drops a click on a frame that has only just loaded, so one that did nothing is made again.
  const player = page.frameLocator('.player iframe').locator('body');
  const click = (to: number) => expect(async () => {
    if (await player.getAttribute('data-at') !== String(to)) await player.click();
    await expect(player).toHaveAttribute('data-at', String(to), { timeout: 500 });
  }).toPass();
  await expect(player).toContainText('player');
  await click(65);
  await click(130);
  // The player says where it is a moment after the click.
  await expect(page.getByRole('button', { name: 'Insert time' })).toHaveAttribute('title', /2:10/);
  await page.getByRole('button', { name: 'Insert time' }).click();
  await expect(page.getByRole('textbox', { name: 'Note' })).toContainText('2:10');
  await page.keyboard.type('tokens are not words');
  await expect(page.getByRole('complementary', { name: 'Your note' }).getByRole('status')).toHaveText('Saved');
  await videos.getByRole('button', { name: /Part 2/ }).first().click();
  await expect(page.getByRole('textbox', { name: 'Note' })).not.toContainText('2:10');
  // On a screen of its own the note still takes the time from the video, which goes on where it was.
  // For a moment the frame still holds the video before this one.
  await expect(player).toContainText('player of aaaaaaaaaa2');
  await click(65);
  await expect(page.getByRole('button', { name: 'Insert time' })).toHaveAttribute('title', /1:05/);
  await page.getByRole('button', { name: 'Open the note in a split screen' }).click();
  await expect(page.locator('.pane')).toHaveCount(2);
  await page.locator('.pane').last().getByRole('textbox', { name: 'Note' }).click();
  await page.keyboard.press('Alt+t');
  await expect(page.locator('.pane').last().getByRole('textbox', { name: 'Note' })).toContainText('1:05');
  await page.getByRole('button', { name: 'Bring it back here' }).click();
  await expect(page.getByRole('textbox', { name: 'Note' })).toContainText('1:05');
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
  await openApp(page, 'LeetCode');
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
  await page.getByRole('button', { name: 'Open agent' }).click();
  const dock = page.getByRole('dialog', { name: 'Agent', exact: true });
  await dock.getByRole('button', { name: 'Got it' }).click();
  await dock.getByLabel('Message', { exact: true }).fill('Please write problems on chunking');
  await page.keyboard.press('Enter');
  await expect(dock.getByText('2 new problems in Practice')).toBeVisible();
  await dock.getByRole('link', { name: 'Split a list' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Split a list' })).toBeVisible();
  await expect(page.getByText('Written by AI')).toBeVisible();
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
  await page.getByRole('button', { name: 'Open agent' }).click();
  await page.getByLabel('Message', { exact: true }).fill('Hello');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Your Claude plan has reached its limit');
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue('Hello');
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

test('agent: GPT down the right side of the window, from top to bottom', async ({ cobalt }) => {
  cobalt.env['COBALT_CODEX'] = resolve('tests/fixtures/agents/fake-codex.mjs');
  const first = await cobalt.start();
  let { page } = first;
  await page.getByRole('button', { name: 'Open agent' }).click();
  const dock = page.getByRole('dialog', { name: 'Agent', exact: true });
  await dock.getByLabel('Agent', { exact: true }).selectOption({ label: 'GPT' });
  await expect(dock).toContainText('Your ChatGPT plan');
  await expect(dock).toContainText('goes to OpenAI');
  await dock.getByRole('button', { name: 'Got it' }).click();
  await dock.getByLabel('Model for GPT').selectOption({ label: 'GPT-6 Astra' });
  await dock.getByRole('button', { name: 'Full height' }).click();
  const fills = async () => {
    await expect(dock).toHaveClass(/full/);
    await expect.poll(async () => {
      const [box, main, window] = [await dock.boundingBox(), await page.locator('main').boundingBox(), await page.evaluate(() => [innerWidth, innerHeight])];
      const width = Math.max(320, window[0]! * 0.2);
      return [box!.y, box!.height - window[1]!, Math.round(box!.width - width), Math.round(box!.x + box!.width - window[0]!), Math.round(main!.x + main!.width - box!.x)];
    }).toEqual([0, 0, 0, 0, 0]);
  };
  await fills();
  // Text is wider on some PCs. In the smallest window, the top bar still ends where the agent begins.
  await first.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1024, 720));
  await page.addStyleTag({ content: '.top nav a { letter-spacing: .06em; }' });
  await fills();
  const [moon, last] = [await page.getByRole('button', { name: /Use the (light|dark) theme/ }).boundingBox(), await dock.boundingBox()];
  expect(moon!.x + moon!.width).toBeLessThanOrEqual(last!.x);
  await expect(page.getByRole('button', { name: 'Close agent' })).toBeHidden();
  await dock.getByLabel('Message', { exact: true }).fill('What matters in chunking?');
  await page.keyboard.press('Enter');
  await expect(dock.getByText('Measure it on your own questions.')).toBeVisible();
  const call = JSON.parse(readFileSync(join(cobalt.root, 'claude.jsonl'), 'utf8').trim().split('\n').at(-1)!) as { args: string[] };
  expect(call.args).toEqual(expect.arrayContaining(['gpt-6-astra', 'features.shell_tool=false']));

  // It is part of the window, so it is still there after a restart.
  await first.app.close();
  ({ page } = await cobalt.open());
  await expect(page.getByRole('dialog', { name: 'Agent', exact: true })).toHaveClass(/open/);
  await page.getByRole('button', { name: 'Small window' }).click();
  await expect(page.getByRole('dialog', { name: 'Agent', exact: true })).not.toHaveClass(/full/);
  await expect(page.getByRole('button', { name: 'Close agent' })).toBeVisible();
});

test('agents: only connected ones are offered, anywhere, and the others wait quietly in Settings', async ({ cobalt }) => {
  const ollama = await fakeOllama();
  cobalt.env['COBALT_OLLAMA'] = ollama.url;
  cobalt.env['COBALT_AGY'] = join(cobalt.root, 'nothing.exe');
  cobalt.env['COBALT_CODEX'] = resolve('tests/fixtures/agents/fake-codex.mjs');
  const { page } = await cobalt.start();
  // Chosen once, and gone since: the others take over without a word about it.
  await page.evaluate(() => window.cobalt.call('settings.update', { agent: 'gemini' }));
  await page.reload();
  await go(page, '#/practice');
  await page.getByRole('button', { name: 'New problems' }).click();
  const picker = page.getByRole('dialog').getByLabel('Agent', { exact: true });
  await expect(picker.locator('option')).toHaveText(['Claude', 'GPT', 'DeepSeek and local', 'Connect another']);
  await expect(page.getByText(/not found|not connected|Antigravity|Gemini/)).toHaveCount(0);
  await picker.selectOption({ label: 'GPT' });
  await page.getByLabel('What about?').fill('Caching');
  await page.getByRole('button', { name: 'Write 5 problems' }).click();
  await expect(page.getByText('Why did the cache miss?').first()).toBeVisible();
  expect(JSON.parse(readFileSync(join(cobalt.root, 'claude.jsonl'), 'utf8').trim().split('\n').at(-1)!).args).toContain('--output-schema');
  await page.getByRole('button', { name: 'Done' }).click();

  await go(page, '#/settings/apps');
  const agents = page.locator('.connection').filter({ has: page.getByRole('heading', { name: 'Agents', exact: true }) }).first();
  await expect(agents.locator('summary').first()).toContainText('Claude, GPT, DeepSeek and local connected');
  const gemini = agents.locator('.connection.inner').filter({ has: page.getByRole('heading', { name: 'Gemini', exact: true }) });
  await expect(gemini.getByText('Antigravity CLI was not found on this PC.')).toBeHidden();
  await openApp(page, 'Gemini');
  await expect(gemini.getByText('Antigravity CLI was not found on this PC.')).toBeVisible();
  await openApp(page, 'DeepSeek and local');
  await page.getByRole('button', { name: 'Use DeepSeek and local' }).click();
  await openApp(page, 'Agents');
  await expect(gemini).toBeHidden();

  await page.getByRole('button', { name: 'Open agent' }).click();
  const dock = page.getByRole('dialog', { name: 'Agent', exact: true });
  await expect(dock.getByLabel('Model for DeepSeek and local')).toContainText('Automatic (deepseek-r1:8b)');
  await dock.getByLabel('Message', { exact: true }).fill('What matters in chunking?');
  await page.keyboard.press('Enter');
  await expect(dock.getByText('Small chunks win.')).toBeVisible();
  await expect(dock.getByText('secret plan')).toHaveCount(0);
  ollama.close();
});

test('agents: with nobody connected, a page says so in one line and nothing pops up', async ({ cobalt }) => {
  cobalt.env['FAKE_CLAUDE'] = 'signed-out';
  for (const name of ['COBALT_CODEX', 'COBALT_AGY']) cobalt.env[name] = join(cobalt.root, 'nothing.exe');
  cobalt.env['COBALT_OLLAMA'] = 'http://127.0.0.1:9';
  const { page } = await cobalt.start();
  await go(page, '#/mock');
  await expect(page.getByText('This needs an agent.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start the interview' })).toBeDisabled();
  await expect(page.locator('.notice, .toast')).toHaveCount(0);
  await page.getByRole('link', { name: 'Choose one in Settings' }).click();
  await expect(page.getByText('None connected')).toBeVisible();
});

test('starred: anything can be kept to do again, in one place, and comes back in the plan', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/leetcode/two-sum');
  await page.getByRole('button', { name: 'Star', exact: true }).click();
  await expect(page.getByText(/^Starred\. It comes back on/)).toBeVisible();
  const back = page.getByLabel('Do it again');
  await expect(back).toContainText(`Again on ${formatDay(addDays(localDay(), 3), { day: 'numeric', month: 'short' })}`);
  await back.selectOption({ label: 'In 2 days' });
  await expect(back.locator('option').first()).toHaveText(`Again on ${formatDay(addDays(localDay(), 2), { day: 'numeric', month: 'short' })}`);
  await go(page, `#/lesson/${RAG}`);
  await page.getByRole('tab', { name: 'Quiz' }).click();
  await page.locator('.quiz li').nth(1).getByRole('button', { name: 'Star' }).click();
  await page.getByRole('tab', { name: /Interview questions/ }).click();
  await page.locator('.question').first().getByRole('button', { name: 'Star' }).click();
  await page.evaluate(async () => { const index = await window.cobalt.call('content.index', undefined); if (index.ok) location.hash = `#/exercise/${(index.value as { exercises: { id: string }[] }).exercises[0]!.id}`; });
  await page.getByRole('button', { name: 'Star', exact: true }).click();

  await go(page, '#/mistakes');
  await expect(page.getByRole('tab', { name: 'Do again (4)' })).toHaveAttribute('aria-selected', 'true');
  const rows = page.getByRole('region', { name: 'Coming back' }).getByRole('listitem');
  await expect(rows).toHaveCount(4);
  await page.getByRole('button', { name: 'LeetCode 1' }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: 'Everything' }).click();
  await rows.filter({ hasText: 'Quiz question' }).getByRole('link').click();
  await expect(page.locator('.quiz')).toBeVisible();
  await go(page, '#/mistakes');
  await page.getByRole('button', { name: 'Done with Two Sum' }).click();
  await expect(rows).toHaveCount(3);
});

test('two stars point to the next lesson, with nothing locked', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/roadmap');
  const here = page.locator('[aria-current="step"]');
  const first = (await here.getAttribute('href'))!;
  const id = first.replace('#/lesson/', '');
  const second = (await page.locator('.level').nth(1).getAttribute('href'))!;
  await here.locator('.key').click();
  await page.getByRole('button', { name: 'I have read the notes' }).click();
  const move = page.getByRole('status', { name: 'You can move on' });
  await expect(page.getByRole('tab', { name: 'Quiz' })).toHaveAttribute('aria-selected', 'true');
  await expect(move).toHaveCount(0);
  const right = await page.evaluate(async (i) => { const r = await window.cobalt.call('content.lesson', i); return r.ok ? (r.value as { quiz: { correct: number }[] }).quiz.map((q) => q.correct) : []; }, id);
  for (const [i, answer] of right.entries()) await page.locator('.quiz li').nth(i).getByRole('radio').nth(answer).check();
  await page.getByRole('button', { name: 'Check answers' }).click();
  await expect(move).toContainText('2 of 3 stars. You can move on.');
  await expect(move.getByRole('link', { name: 'Go to the next lesson' })).toHaveAttribute('href', second);
  await move.getByRole('button', { name: 'Stay for the last star' }).click();
  await expect(page.getByRole('link', { name: 'Next lesson' })).toHaveAttribute('href', second);

  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(here).toHaveAttribute('href', second);
  await expect(page.locator('.walker')).toHaveCount(1);
  // Coming back later, the pointer simply stands there.
  await go(page, '#/today');
  await go(page, '#/roadmap');
  await expect(here).toHaveAttribute('href', second);
  await expect(page.locator('.walker')).toHaveCount(0);
  // A lesson much further on opens like any other.
  await page.locator('.level').nth(20).locator('.key').click();
  await expect(page.getByRole('button', { name: 'I have read the notes' })).toBeVisible();
});
