import type { Page } from '@playwright/test';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { choosing, collectLinks, expect, go, openedLinks, test } from './cobalt.ts';

const JOB = 'Acme is hiring an AI Engineer. You will ship retrieval systems to production, write Python every day, measure quality with evaluations, and work with our platform team on Kubernetes.';
const RESUME = 'Priya Example. Applied AI engineer. Built a search service in Python that answers 2,000 questions a day. Wrote an evaluation set of 300 questions and raised recall at five from 61% to 84%.';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const answerOnce = async (page: Page, text: string) => {
  const box = page.getByRole('textbox', { name: 'Your answer' });
  await box.fill(text);
  await page.getByRole('button', { name: 'Send answer' }).click();
  await expect(box.or(page.getByRole('heading', { name: 'The round is over' }))).toBeVisible();
};

test('a mock interview asks follow-ups, scores the answers and fills the mistake notebook', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/mock');
  await page.getByRole('radio', { name: /One topic/ }).click();
  await page.getByRole('combobox', { name: 'Topic' }).selectOption('rag');
  await page.getByRole('radio', { name: 'Junior' }).click();
  await page.getByRole('radio', { name: '15 min' }).click();
  await page.getByRole('button', { name: 'Start the interview' }).click();
  await expect(page.getByRole('heading', { name: 'Question 1' })).toBeVisible();
  await expect(page.getByRole('timer')).toHaveAccessibleName('15 minutes left');

  await answerOnce(page, 'I would split the documents and embed them.');
  await expect(page.getByText('How would you measure that?')).toBeVisible();
  // A draft and the clock survive leaving the page.
  await page.getByRole('textbox', { name: 'Your answer' }).fill('With recall at five');
  await go(page, '#/today');
  await go(page, '#/mock');
  await page.getByRole('complementary', { name: 'Your rounds' }).getByRole('link').click();
  await expect(page.getByRole('textbox', { name: 'Your answer' })).toHaveValue('With recall at five');

  const over = page.getByRole('heading', { name: 'The round is over' });
  for (let i = 0; i < 12 && !await over.isVisible(); i++) await answerOnce(page, `Answer ${i}, with a number.`);
  await expect(over).toBeVisible();
  await page.getByRole('button', { name: 'Get my score' }).click();
  await expect(page.getByRole('img', { name: /Score: \d+ of 100/ })).toBeVisible();
  await expect(page.getByText('You were clear and used numbers.')).toBeVisible();

  await page.getByRole('link', { name: 'mistake notebook' }).click();
  await page.getByRole('tab', { name: 'Coming later (1)' }).click();
  await expect(page.getByRole('heading', { name: 'Freshness of the index' })).toBeVisible();
  await go(page, '#/readiness');
  await expect(page.getByRole('radio')).toHaveCount(3);
  await expect(page.getByRole('img', { name: /^Junior: [1-9]\d* of 100/ })).toBeVisible();
});

test('a design round keeps the drawing and can be ended early', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/design');
  await page.getByRole('radio', { name: 'Write my own' }).click();
  await page.getByRole('textbox', { name: 'Your problem' }).fill('Design a service that answers questions about contracts.');
  await page.getByRole('button', { name: 'Start the round' }).click();
  await expect(page.getByRole('list', { name: 'Parts of the round' })).toBeVisible();
  const board = page.getByRole('region', { name: 'Drawing board' });
  await board.getByRole('button', { name: 'Add a card' }).click();
  await board.getByRole('textbox').first().fill('Vector index');
  await answerOnce(page, 'Requirements first. Who asks, and how fast must it be?');
  await expect(page.getByText('How would you measure that?')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Drawing board' }).getByText('Vector index')).toBeVisible();
  await page.getByRole('button', { name: 'End round' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'End round' }).click();
  await page.getByRole('button', { name: 'Get my score' }).click();
  await expect(page.getByText('Your drawing had 1 part: Vector index.')).toBeVisible();
});

test('a take-home is built in a folder, handed in and reviewed', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/take-homes');
  await page.getByRole('button', { name: 'Write one for me' }).click();
  await page.getByRole('button', { name: 'Write it and start the clock' }).click();
  await expect(page.getByRole('heading', { name: 'Rank support tickets' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hand in' })).toBeDisabled();
  await expect(page.getByText('A strong solution measures itself')).toBeHidden();
  const dir = join(cobalt.data, 'take-homes');
  const folder = join(dir, readdirSync(dir)[0]!);
  expect(statSync(folder).isDirectory()).toBe(true);
  writeFileSync(join(folder, 'rank.py'), 'print("urgent first")\n');
  await expect(page.getByText('rank.py')).toBeVisible();
  await page.getByRole('button', { name: 'Hand in' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hand in' }).click();
  await page.getByRole('button', { name: 'Get the review' }).click();
  await expect(page.getByText('Why did you pick this structure?')).toBeVisible();
  await page.getByText('What a strong solution looks like').click();
  await expect(page.getByText('A strong solution measures itself')).toBeVisible();
});

test('a company plan is made from the job description and followed day by day', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/companies');
  await page.getByRole('button', { name: 'New plan' }).click();
  await page.getByRole('textbox', { name: 'Company' }).fill('Acme');
  await page.getByRole('textbox', { name: 'Job description' }).fill(JOB);
  await page.getByRole('button', { name: 'Make the plan' }).click();
  await expect(page.getByText('They want someone who ships and measures.')).toBeVisible();
  const first = page.getByRole('checkbox', { name: 'Read the lesson done' }).first();
  await first.click();
  await expect(first).toBeChecked();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Read the lesson done' }).first()).toBeChecked();
  await page.getByRole('button', { name: 'Start' }).first().click();
  await expect(page.getByText(/This round is for Acme/)).toBeVisible();
  await expect(page.getByRole('radio', { name: /One topic/ })).toBeChecked();
});

test('a portfolio project moves one milestone at a time', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await go(page, '#/projects');
  await page.getByRole('button', { name: 'Start this project' }).click();
  const proof = page.getByRole('textbox', { name: /^Proof for/ });
  await expect(proof).toHaveCount(1);
  await proof.fill('https://github.com/example/project');
  await page.getByRole('button', { name: 'Mark as reached' }).click();
  await expect(page.getByText(/^1 of 6 milestones/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/^1 of 6 milestones/)).toBeVisible();
});

test('a revision sheet hides its answers, is rewritten by the agent and saved as PDF', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await go(page, '#/revision');
  const sheet = page.locator('.sheet').first();
  await expect(sheet.getByRole('heading', { name: 'Know this' })).toBeVisible();
  await page.getByRole('button', { name: 'Write a better one' }).click();
  await expect(sheet.getByText('Look it up, then answer.')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Ask me first' }).check();
  await expect(sheet.getByText('Look it up, then answer.')).toBeHidden();
  await page.getByRole('button', { name: 'Show the sheet' }).click();
  await expect(sheet.getByText('Look it up, then answer.')).toBeVisible();
  const file = join(cobalt.root, 'sheets.pdf');
  await app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, file);
  const all = page.getByRole('button', { name: /^All \d+ as PDF/ });
  const lessons = Number((await all.innerText()).match(/\d+/)![0]);
  await all.click();
  await expect(page.getByText(`Saved to ${file}`)).toBeVisible({ timeout: 20_000 });
  expect(readFileSync(file).subarray(0, 4).toString()).toBe('%PDF');
  // One page for each lesson, however long it is.
  expect(readFileSync(file, 'latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(lessons);
  await expect(page.locator('.print-pages')).toHaveCount(0);

  // The same file shows that the installed app can read a PDF resume.
  await choosing(app, file);
  await go(page, '#/resumes');
  await page.getByRole('button', { name: 'Add from a file' }).click();
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Text' })).toHaveValue(/Look it up, then answer\./);
});

test('a LinkedIn post is written, illustrated, given a screenshot and opened for posting by hand', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await collectLinks(app);
  await go(page, '#/settings/apps');
  await page.getByRole('textbox', { name: 'Name on pictures' }).fill('Priya Example');
  await page.locator('form').filter({ hasText: 'Name on pictures' }).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Signed as you')).toBeVisible();
  await go(page, '#/posts');
  await page.getByRole('textbox', { name: 'What should it say?' }).fill('Chunk size, short and casual');
  await page.getByRole('button', { name: 'Write the post' }).click();
  const text = page.getByRole('textbox', { name: 'Text' });
  await expect(text).toHaveValue(/changed my mind/);
  await expect(page.getByRole('img', { name: 'Card: Chunk size is a trade-off' })).toBeVisible();
  await page.getByRole('radio', { name: 'mint' }).click();
  await text.fill('I changed my mind about chunk size today.');
  await page.locator('input[type=file]').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.getByRole('img', { name: 'screenshot-1.png' })).toBeVisible();
  await page.getByRole('button', { name: 'Copy and open LinkedIn' }).click();
  await expect.poll(() => openedLinks(app)).toEqual(['https://www.linkedin.com/feed/?shareActive=true']);
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe('I changed my mind about chunk size today.');
  const dir = join(cobalt.data, 'posts', '1');
  expect(readdirSync(dir).sort()).toEqual(['picture.png', 'screenshot-1.png']);
  expect(statSync(join(dir, 'picture.png')).size).toBeGreaterThan(20_000);
  await page.getByRole('checkbox', { name: 'I posted it' }).click();
  await expect(page.getByRole('complementary', { name: 'Your posts' }).getByText(/^Shared/)).toBeVisible();
});

test('a resume is matched with a job, and statistics show which resume gets replies', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  const file = join(cobalt.root, 'Applied AI.txt');
  writeFileSync(file, RESUME);
  await choosing(app, file);
  await go(page, '#/resumes');
  await page.getByRole('button', { name: 'Add from a file' }).click();
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Name' })).toHaveValue('Applied AI');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.getByRole('textbox', { name: 'Job description' }).fill(JOB);
  await page.getByRole('button', { name: 'Check the match' }).click();
  await expect(page.getByRole('heading', { name: 'AI Engineer at Acme' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Match: 67 of 100' })).toBeVisible();

  await go(page, '#/jobs');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Company' }).fill('Acme');
  await dialog.getByRole('combobox', { name: 'Resume you sent' }).selectOption({ label: 'Applied AI' });
  await dialog.getByRole('combobox', { name: 'Status' }).selectOption('interview');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await go(page, '#/statistics');
  await expect(page.getByText('1 of 1 application got a reply, 100%.')).toBeVisible();
  await expect(page.getByRole('row', { name: /Applied AI/ })).toContainText('too few to judge');
});

test('every page can be reached from the bar, the strip and the search', async ({ cobalt }) => {
  const { page } = await cobalt.start();
  await page.getByRole('navigation', { name: 'Sections' }).getByText('Interview', { exact: true }).click();
  const strip = page.getByRole('navigation', { name: 'Pages in this section' });
  for (const [name, title] of [['System design', 'System design'], ['Take-homes', 'Take-homes'], ['Readiness', 'Readiness'], ['Company plans', 'Company plans']] as const) {
    await strip.getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back' })).toBeHidden();
  }
  await page.keyboard.press('Control+k');
  await page.getByRole('dialog').getByRole('combobox').or(page.getByRole('dialog').getByRole('searchbox')).or(page.getByRole('dialog').getByRole('textbox')).first().fill('linkedin');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'LinkedIn posts' })).toBeVisible();
});

test('the new pages fit a small window with the agent open beside them', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1024, 700));
  await page.getByRole('button', { name: 'Open agent' }).click();
  await page.getByRole('button', { name: 'Full height' }).click();
  for (const screen of ['today', 'mock', 'design', 'take-homes', 'readiness', 'companies', 'projects', 'revision', 'mistakes', 'jobs', 'statistics', 'resumes', 'posts']) {
    await go(page, `#/${screen}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const over = await page.locator('main').evaluate((m) => m.scrollWidth - m.clientWidth);
    expect(over, `${screen} is wider than the window`).toBeLessThanOrEqual(1);
  }
});

test('a post that is still being written is kept when the page is left', async ({ cobalt }) => {
  cobalt.env['FAKE_WAIT_ALL'] = '1500';
  const { page } = await cobalt.start();
  await go(page, '#/posts');
  await page.getByRole('textbox', { name: 'What should it say?' }).fill('Chunk size');
  await page.getByRole('button', { name: 'Write the post' }).click();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
  await go(page, '#/mistakes');
  await expect(page.getByText('Your post is ready under LinkedIn posts')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Mistakes' })).toBeVisible();
  await go(page, '#/posts');
  await expect(page.getByRole('complementary', { name: 'Your posts' }).getByText(/changed my mind/)).toBeVisible();
});
