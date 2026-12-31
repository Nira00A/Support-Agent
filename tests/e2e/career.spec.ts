import type { Page } from '@playwright/test';
import JSZip from 'jszip';
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { choosing, collectLinks, expect, go, openApp, openedLinks, test } from './cobalt.ts';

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
  await page.getByRole('tab', { name: 'Mistakes (1)' }).click();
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

test('a LinkedIn post is written, illustrated, given a screenshot and opened for posting by hand', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  await collectLinks(app);
  await go(page, '#/settings/apps');
  await openApp(page, 'LinkedIn');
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

/** A one-page PDF with real words in it, written out by hand. */
function pdf(lines: string[]): Buffer {
  const drawn = lines.map((l, i) => `BT /F1 ${i === 0 ? 24 : 12} Tf 72 ${740 - i * 26} Td (${l}) Tj ET`).join('\n');
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n';
  const at = objects.map((o, i) => { const start = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return start; });
  const table = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

test('a resume is shown as the PDF it is, read by the agent, and jobs for it are found on the web', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  const file = join(cobalt.root, 'Applied AI.pdf');
  writeFileSync(file, pdf(['Priya Example', 'priya@example.com', ...RESUME.match(/.{1,70}(?: |$)/g)!]));
  await choosing(app, file);
  await collectLinks(app);
  await go(page, '#/resumes');
  await page.getByRole('button', { name: 'Choose a file' }).click();
  const sheet = page.getByRole('img', { name: 'Applied AI, page 1 of 1' });
  await expect(sheet).toBeVisible();
  // Something is really drawn on it: dark letters on white paper.
  const ink = await sheet.evaluate((c) => { const { width, height } = c as HTMLCanvasElement; const { data } = (c as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, width, height); let dark = 0; for (let i = 0; i < data.length; i += 4) if (data[i]! < 90) dark++; return dark / (width * height); });
  expect(ink).toBeGreaterThan(0.002); expect(ink).toBeLessThan(0.2);

  // Adding it is enough: it is read first, and then the search starts by itself.
  const found = page.locator('.found li');
  await expect(found).toHaveCount(2);
  await expect(found.first()).toContainText('Acme Search');
  await expect(page.getByText('Made Up')).toHaveCount(0);
  const calls = readFileSync(join(cobalt.root, 'claude.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { args: string[]; prompt: string });
  const search = calls.find((c) => c.prompt.includes('Search the web for jobs'))!;
  expect(search.args[search.args.indexOf('--tools') + 1]).toBe('WebSearch');
  expect(calls.some((c) => c.prompt.includes('priya@example.com'))).toBe(false);
  await found.first().getByRole('button', { name: 'Open the job' }).click();
  await expect.poll(() => openedLinks(app)).toEqual(['https://boards.greenhouse.io/acmesearch/jobs/4012?gh_src=x']);
  await found.first().getByRole('button', { name: 'Save to Applications' }).click();
  await expect(found.first().getByText('In Applications')).toBeVisible();
  await page.getByRole('tab', { name: 'What it says' }).click();
  await expect(page.getByText('You build search systems and measure them.')).toBeVisible();

  // It is still there, drawn the same, after a restart, even when the first file is gone.
  await app.close();
  rmSync(file);
  const { page: again } = await cobalt.open();
  await go(again, '#/resumes');
  await expect(again.getByRole('img', { name: 'Applied AI, page 1 of 1' })).toBeVisible();
  await go(again, '#/jobs');
  await expect(again.getByRole('button', { name: 'Acme Search' })).toBeVisible();
});

test('a resume added before it is known who is connected is still read, and jobs are still found', async ({ cobalt }) => {
  cobalt.env['FAKE_WAIT_STATUS'] = '4000';
  const { app, page } = await cobalt.start();
  const file = join(cobalt.root, 'Early.txt');
  writeFileSync(file, RESUME);
  await choosing(app, file);
  await go(page, '#/resumes');
  await expect(page.getByText('Looking for your agents')).toBeVisible();
  await page.getByRole('button', { name: 'Choose a file' }).click();
  await expect(page.locator('.found li')).toHaveCount(2, { timeout: 20_000 });
});

test('a Word resume looks like the document, and is held against one job', async ({ cobalt }) => {
  const { app, page } = await cobalt.start();
  const zip = new JSZip();
  const part = (name: string, body: string) => zip.file(name, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${body}`);
  part('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  part('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  part('word/_rels/document.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/priya" TargetMode="External"/></Relationships>');
  part('word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="C00000"/><w:sz w:val="40"/></w:rPr><w:t>Priya Example</w:t></w:r></w:p><w:p><w:hyperlink r:id="rId5"><w:r><w:t>My site</w:t></w:r></w:hyperlink></w:p><w:p><w:r><w:t>${RESUME}</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000"/></w:sectPr></w:body></w:document>`);
  const file = join(cobalt.root, 'General.docx');
  writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  await choosing(app, file);
  await go(page, '#/resumes');
  await page.getByRole('button', { name: 'Choose a file' }).click();
  const name = page.getByRole('document', { name: 'General' }).getByText('Priya Example', { exact: true });
  await expect(name).toHaveCSS('color', 'rgb(192, 0, 0)');
  await expect(name).toHaveCSS('font-weight', /bold|700/);
  await expect(page.getByRole('document', { name: 'General' }).locator('a[href]')).toHaveCount(0);
  await expect(page.locator('.found li')).toHaveCount(2);

  await page.getByRole('tab', { name: 'Check a job' }).click();
  await page.getByRole('textbox', { name: 'Job description' }).fill(JOB);
  await page.getByRole('button', { name: 'Check the match' }).click();
  await expect(page.getByRole('heading', { name: 'AI Engineer at Acme' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Match: 67 of 100' })).toBeVisible();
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
  for (const screen of ['today', 'mock', 'design', 'take-homes', 'readiness', 'companies', 'mistakes', 'jobs', 'resumes', 'posts', 'calendar', 'settings/apps', 'practice', 'leetcode', 'hackathons', 'roadmap']) {
    await go(page, `#/${screen}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const over = await page.locator('main').evaluate((m) => m.scrollWidth - m.clientWidth);
    expect(over, `${screen} is wider than the window`).toBeLessThanOrEqual(1);
  }
});

test('the agent can be drawn out to half of the window, and every page still fits', async ({ cobalt }) => {
  const first = await cobalt.start();
  let { page } = first;
  await first.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1024, 700));
  await page.getByRole('button', { name: 'Open agent' }).click();
  await page.getByRole('button', { name: 'Full height' }).click();
  const width = () => page.evaluate(() => Math.round(((document.querySelector('.dock')?.getBoundingClientRect().width ?? 0) / innerWidth) * 100));
  const drag = async (to: number) => {
    const box = (await page.getByRole('separator', { name: 'Width of the agent' }).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, 400);
    await page.mouse.down();
    await page.mouse.move(to, 380, { steps: 6 });
    await page.mouse.up();
  };
  await expect.poll(width).toBe(31); // 320 px, the least that a chat needs.
  await drag(1024 * 0.6);
  await expect.poll(width).toBe(40);
  await drag(60);
  await expect.poll(width).toBe(50);
  for (const screen of ['today', 'mock', 'design', 'take-homes', 'readiness', 'companies', 'mistakes', 'jobs', 'resumes', 'posts', 'calendar', 'settings/apps', 'practice', 'leetcode', 'hackathons', 'roadmap', 'notes', 'courses', 'news', 'practice/exercises', 'practice/reviews', 'maps', 'lesson/phases/11-llm-engineering/06-rag']) {
    await go(page, `#/${screen}`);
    // The page before slides away first, and that is not to be measured.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.waitForFunction(() => document.querySelector('.travel h1') && !document.querySelector('.travel')!.getAnimations().length);
    await expect(page.getByRole('heading', { level: 1, name: 'Not found' })).toHaveCount(0);
    const over = await page.evaluate(() => { const top = document.querySelector('header.top')!; const main = document.querySelector('main')!; return Math.max(main.scrollWidth - main.clientWidth, top.scrollWidth - top.clientWidth); });
    expect.soft(over, `${screen} is wider than its half of the window`).toBeLessThanOrEqual(1);
  }
  await first.app.close();
  ({ page } = await cobalt.open());
  await expect.poll(width).toBe(50);
  const edge = page.getByRole('separator', { name: 'Width of the agent' });
  await edge.press('Home');
  await expect(edge).toHaveAttribute('aria-valuenow', '20');
  const least = await width();
  await edge.press('ArrowLeft');
  await expect.poll(width).toBe(least + 2);
  await edge.dblclick();
  await expect(edge).toHaveAttribute('aria-valuenow', '20');
  await expect.poll(width).toBe(least);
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
  await expect(page.getByRole('heading', { level: 1, name: 'Starred and mistakes' })).toBeVisible();
  await go(page, '#/posts');
  await expect(page.getByRole('complementary', { name: 'Your posts' }).getByText(/changed my mind/)).toBeVisible();
});
