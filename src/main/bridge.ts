import { existsSync, readFileSync } from 'node:fs';
import { basename, join, parse } from 'node:path';
import { app, clipboard, ClipboardItem, dialog, ipcMain, session as browser, shell, type BrowserWindow, type OpenDialogOptions, type WebContents } from 'electron';
import { ZodError } from 'zod';
import { API, JOBS, type Handlers, type Input, type Method, type Reply } from '../shared/api.ts';
import { writeFileAtomic } from './services/files.ts';
import { image, SHARE_BOX } from './services/posts.ts';
import { readResume, RESUME_TYPES } from './services/resumes.ts';
import { listBackups } from './services/database.ts';
import { checkEditor, detectEditors, openInEditor } from './services/exercises.ts';
import type { AppUpdates } from './services/app-updates.ts';
import type { Secrets } from './services/secrets.ts';
import { AGENTS } from '../shared/types.ts';
import type { Agents } from './services/agents.ts';
import { YOUTUBE_EMBED } from './protocol.ts';
import type { Session } from './session.ts';

const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

export function registerBridge({ session, agents, secrets, updates }: { session: Session; agents: Agents; secrets: Secrets; updates: AppUpdates }, getWindow: () => BrowserWindow | null, isTrusted: (sender: WebContents, url: string) => boolean): void {
  const s = () => session.services;
  const online = () => session.online;
  const settings = () => s().settings.get();
  /** What the agent is writing now, so that it can be stopped. */
  const jobs = new Map<(typeof JOBS)[number], AbortController>();
  const work = async <T>(job: (typeof JOBS)[number], start: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    if (jobs.has(job)) throw new Error('The agent is still busy with the last request.');
    const stop = new AbortController();
    jobs.set(job, stop);
    try { return await start(AbortSignal.any([stop.signal, online().signal])); } finally { jobs.delete(job); }
  };
  const coach = () => online().coach;

  const pick = async (options: OpenDialogOptions) => {
    const window = getWindow();
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
    return result.canceled ? null : result.filePaths[0] ?? null;
  };

  const saveAs = async (title: string, name: string, extension: string) => {
    const options = { title, defaultPath: name, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] };
    const window = getWindow();
    return (window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options)).filePath || null;
  };

  const show = async (dir: string) => { const problem = await shell.openPath(dir); if (problem) throw new Error(problem); };

  /** Opens a folder in the owner's editor, or in Windows when there is none. */
  const openFolder = async (dir: string) => {
    const editor = settings().editor || detectEditors()[0]?.path;
    if (!editor) { await show(dir); return { editor: null, dir }; }
    await openInEditor(editor, dir);
    return { editor: basename(editor).replace(/\.exe$/i, ''), dir };
  };

  const handlers: Handlers = {
    'app.info': () => ({ version: app.getVersion(), commit: session.content.index.commit, source: session.content.index.source }),
    'updates.state': () => updates.state,
    'updates.check': () => updates.check(),
    'updates.download': () => updates.download(),
    'updates.install': () => {
      if (session.moving) throw new Error('Wait until your data folder has finished moving.');
      // A new version may change how the database is stored, so there is always a copy from before.
      if (updates.state.status === 'ready' && session.state.status === 'ready') s().db.backup(new Date(), 'manual');
      updates.install();
    },
    'app.openLink': (url) => shell.openExternal(url),

    'storage.state': () => session.state,
    'storage.retry': () => session.start(),
    'storage.startFresh': (target) => {
      if (session.state.status === 'ready') throw new Error('Your data folder is already open.');
      if (target) {
        const check = session.location.check(target);
        if (check.status !== 'ok') throw new Error(check.status === 'refused' ? check.reason : 'That folder already holds Cobalt data.');
        return session.open(check.target);
      }
      if (session.state.status === 'damaged') throw new Error('Restore a backup, or choose another folder.');
      if (!existsSync(parse(session.state.dir).root)) throw new Error('That drive is not connected. Choose another folder.');
      return session.open(session.state.dir);
    },
    'storage.restore': (name) => session.restore(name),
    'storage.pick': async () => {
      const dir = await pick({ title: 'Choose a folder for your Cobalt data', properties: ['openDirectory', 'createDirectory'] });
      return dir ? session.location.check(dir) : null;
    },
    'storage.move': async (target) => {
      s();
      session.moving = true;
      return session.location.move(target, {
        close: () => session.close(),
        open: (dir) => { session.open(dir); },
        discard: (dir) => shell.trashItem(dir),
        onProgress: (done, total) => getWindow()?.webContents.send('move-progress', { done, total }),
      }).finally(() => { session.moving = false; });
    },
    'storage.useExisting': (target) => {
      const check = session.location.check(target);
      if (check.status !== 'existing') throw new Error('That folder has no Cobalt data.');
      return session.switchTo(check.target);
    },
    'storage.openFolder': () => show(session.state.dir),
    'storage.backupNow': () => basename(s().db.backup(new Date(), 'manual')),
    'storage.backups': () => listBackups(session.state.dir),

    'settings.get': settings,
    'settings.update': (changes) => {
      if (changes.role && !session.content.index.roles.some((r) => r.id === changes.role)) throw new Error('Unknown role.');
      if (changes.paths?.some((p) => !session.content.index.roles.some((r) => r.id === p))) throw new Error('Unknown path.');
      if (changes.editor) checkEditor(changes.editor);
      return s().settings.update(changes as Parameters<ReturnType<typeof s>['settings']['update']>[0]);
    },

    'content.index': () => session.content.index,
    'content.lesson': (id) => ({ body: session.content.lessonBody(id), quiz: session.content.quiz(id), questions: session.content.sectionQuestions(id), more: session.content.lessonQuestions(id).slice(session.content.sectionQuestions(id).length) }),
    'content.question': (id) => session.content.question(id),
    'content.search': (text) => {
      if (!text.trim()) return [];
      const words = text.toLowerCase().split(/\s+/).filter(Boolean);
      return [
        ...s().notes.search(text, 8).map((n) => ({ kind: 'note' as const, id: n.id, title: n.title, detail: 'Note' })),
        ...s().courses.list().flatMap((c) => (words.every((w) => c.title.toLowerCase().includes(w)) ? [{ kind: 'course' as const, id: String(c.id), title: c.title, detail: 'Course' }] : [])).slice(0, 5),
        ...session.content.search(text),
      ];
    },

    'placement.questions': () => s().learning.placementQuestions(),
    'placement.grade': (answers) => s().learning.gradePlacement(answers),

    'progress.map': () => s().learning.map(settings()),
    'progress.path': (role) => s().learning.path(role),
    'progress.all': () => Object.fromEntries(s().learning.allProgress(session.content.index.lessons.map((l) => l.id))),
    'progress.lesson': (id) => s().learning.progress(id),
    'progress.read': (id) => s().learning.markRead(id),
    'progress.known': ({ id, known }) => s().learning.setKnown(id, known),
    'progress.quiz': ({ id, answers }) => s().learning.submitQuiz(id, answers),
    'progress.answer': ({ id, rating, text }) => s().learning.answerQuestion(id, rating, text, s().today.isTodaysQuestion(id) ? 'daily-question' : 'question-answered'),
    'progress.lastAnswer': (id) => s().learning.lastAnswer(id),
    'progress.ratings': () => s().learning.ratings(),
    'progress.strengths': () => s().learning.strengths(settings()),
    'progress.reviews': () => s().learning.dueReviews(s().today.today()),

    'activity.range': ({ from, to }) => s().activity.days(from, to),
    'activity.day': (day) => ({ events: s().activity.day(day), log: s().today.readLog(day) }),

    'today.get': () => s().today.get(),
    'today.tick': ({ id, done }) => s().today.tick(id, done),
    'today.replan': () => s().today.replan(),

    'exercises.view': (id) => s().exercises.view(id),
    'exercises.open': (id) => openFolder(s().exercises.prepare(id)),
    'exercises.collect': () => s().exercises.collect(),
    'exercises.passed': () => s().exercises.passed(),
    'editors.list': () => detectEditors(),
    'editors.pick': async () => {
      const file = await pick({ title: 'Choose your code editor', properties: ['openFile'], ...(process.platform === 'win32' ? { filters: [{ name: 'Programs', extensions: ['exe'] }] } : {}) });
      if (file) checkEditor(file);
      return file;
    },

    'maps.list': () => {
      const progress = s().learning.allProgress(session.content.index.lessons.map((l) => l.id));
      return s().roadmaps.list((id) => Boolean(progress.get(id)?.completed || progress.get(id)?.known));
    },
    'maps.get': (id) => s().roadmaps.get(id),
    'maps.create': ({ title, fromPath }) => s().roadmaps.create(title, fromPath ? s().learning.map(settings()) : []),
    'maps.save': (map) => s().roadmaps.save(map),
    'maps.remove': (id) => s().roadmaps.remove(id),

    'applications.list': () => s().applications.list(),
    'applications.save': (input) => s().applications.save(input),
    'applications.remove': (id) => s().applications.remove(id),
    'applications.platforms': () => s().applications.platforms(),
    'applications.savePlatform': (input) => s().applications.savePlatform(input),
    'applications.removePlatform': (id) => s().applications.removePlatform(id),
    'applications.detect': (link) => s().applications.detectPlatform(link),
    'applications.search': async ({ role, city, platforms }) => {
      const links = s().applications.searchLinks(role, city, platforms);
      for (const { url } of links) await shell.openExternal(url);
      return links.length;
    },
    'applications.import': async (platformId) => {
      const file = await pick({ title: 'Choose a CSV file', properties: ['openFile'], filters: [{ name: 'CSV', extensions: ['csv', 'tsv', 'txt'] }] });
      if (!file) return null;
      const data = readFileSync(file);
      if (data.length > MAX_IMPORT_BYTES) throw new Error('That file is larger than 20 MB, so it is probably not a list of applications.');
      return s().applications.importCsv(data.toString('utf8'), platformId);
    },
    'applications.export': async () => {
      const file = await saveAs('Save applications', `applications-${s().today.today()}.csv`, 'csv');
      if (file) writeFileAtomic(file, s().applications.exportCsv());
      return file;
    },

    'notes.list': () => s().notes.list(),
    'notes.get': (id) => s().notes.get(id),
    'notes.forItem': (item) => s().notes.forItem(item),
    'notes.create': ({ title, item, body }) => s().notes.create(title, item, body),
    'notes.save': ({ id, body, version }) => s().notes.save(id, body, version),
    'notes.rename': ({ id, title }) => s().notes.rename(id, title),
    'notes.remove': async (id) => {
      try { await shell.trashItem(s().notes.file(id)); } catch { throw new Error('The note could not be moved to the Recycle Bin, so it is still here.'); }
    },
    'notes.search': (text) => s().notes.search(text),
    'notes.graph': () => s().notes.graph(),
    'notes.resolve': (name) => s().notes.resolve(name),
    'notes.openFolder': async () => {
      s().notes.list();
      const problem = await shell.openPath(join(session.state.dir, 'notes'));
      if (problem) throw new Error(problem);
    },

    'stars.list': (kind) => s().collections.stars(kind),
    'stars.set': ({ kind, ref, on }) => s().collections.star(kind, ref, on),
    'playlists.list': () => s().collections.playlists(),
    'playlists.save': (input) => s().collections.savePlaylist(input),
    'playlists.remove': (id) => s().collections.removePlaylist(id),
    'focus.get': () => s().collections.focus(),
    'focus.set': (goal) => s().collections.setFocus(goal),
    'focus.clear': () => s().collections.clearFocus(),

    'leetcode.problems': () => [...session.content.leetcode],
    'leetcode.state': () => online().leetState(),
    'leetcode.mark': ({ slug, done }) => s().leetcode.mark(slug, done),
    'leetcode.review': ({ slug, rating }) => s().leetcode.review(slug, rating),
    'leetcode.saveList': (input) => s().leetcode.saveList(input),
    'leetcode.removeList': (id) => s().leetcode.removeList(id),
    'leetcode.connect': async ({ user, cookie }) => {
      // An empty cookie field keeps the saved one, since the interface can never show it.
      if (cookie.trim()) secrets.set('leetcode', cookie.trim().replace(/^LEETCODE_SESSION=/, '').replace(/;.*$/, ''));
      s().settings.update({ leetcodeUser: user });
      await online().refresh('leetcode');
      return online().leetState();
    },
    'leetcode.disconnect': () => { secrets.set('leetcode', null); s().settings.update({ leetcodeUser: '' }); s().updates.forget('leetcode'); },
    'leetcode.sync': async () => { await online().refresh('leetcode'); return online().leetState(); },

    'courses.list': () => s().courses.list(),
    'courses.add': (input) => online().addCourse(input),
    'courses.addVideos': ({ id, links }) => online().addVideos(id, links),
    'courses.rename': ({ id, title }) => s().courses.rename(id, title),
    'courses.schedule': ({ id, startsOn, endsOn }) => s().courses.schedule(id, startsOn, endsOn),
    'courses.remove': (id) => s().courses.remove(id),
    'courses.removeVideo': ({ id, video }) => s().courses.removeVideo(id, video),
    'courses.playlist': ({ id, videos }) => online().setPlaylist(id, videos),
    'courses.progress': ({ id, video, seconds, duration }) => s().courses.progress(id, video, seconds, duration),
    'courses.watched': ({ id, video, on }) => s().courses.watched(id, video, on),
    'youtube.clear': async () => {
      // Only YouTube ever stores anything here. The app's own pages keep no cookies.
      await browser.defaultSession.clearStorageData({ storages: ['cookies'] });
      await browser.defaultSession.clearStorageData({ origin: new URL(YOUTUBE_EMBED).origin });
    },

    'calendar.items': ({ from, to }) => s().calendar.items(from, to),
    'calendar.events': () => s().calendar.events(),
    'calendar.save': (input) => s().calendar.save(input),
    'calendar.remove': (id) => s().calendar.remove(id),
    'calendar.move': ({ id, start }) => s().calendar.move(id, start),

    'hackathons.list': () => s().hackathons.list(),
    'hackathons.state': () => online().hackathonState(),
    'hackathons.add': (input) => s().hackathons.add(input),
    'hackathons.join': ({ id, on }) => s().hackathons.join(id, on),
    'hackathons.steps': ({ id, steps }) => s().hackathons.setSteps(id, steps),
    'hackathons.tick': ({ id, done }) => s().hackathons.tick(id, done),
    'hackathons.ideas': (id) => online().assistant.ideas([s().hackathons.get(id)], 3, online().signal),
    'hackathons.workflow': (id) => s().hackathons.workflow(id),
    'hackathons.saveWorkflow': ({ id, ...flow }) => s().hackathons.saveWorkflow(id, flow),
    'hackathons.refresh': () => online().refresh('hackathons'),
    'kaggle.state': () => ({ connected: secrets.has('kaggle'), sync: s().updates.get('kaggle') }),
    'kaggle.connect': async (token) => { await online().kaggle(token); secrets.set('kaggle', token); },
    'kaggle.disconnect': () => { secrets.set('kaggle', null); s().updates.forget('kaggle'); },

    'news.state': () => online().newsState(),
    'news.edition': (day) => s().news.edition(day),
    'news.article': (id) => s().news.article(id),
    'news.search': (text) => s().news.search(text),
    'news.refresh': () => online().refresh('news'),

    'agent.status': async (id) => ({
      status: await agents.get(id).status(), usage: agents.get(id).usage,
      callsToday: s().db.get<{ n: number }>('SELECT COUNT(*) AS n FROM claude_calls WHERE day = ? AND agent = ?', s().today.today(), id)!.n,
    }),
    'agent.pick': async (id) => {
      const file = await pick({ title: `Choose the ${AGENTS[id].program} program`, properties: ['openFile'], ...(process.platform === 'win32' ? { filters: [{ name: 'Programs', extensions: ['exe'] }] } : {}) });
      if (!file) return;
      const program = { claude: 'claude', gpt: 'codex', gemini: 'agy' }[id];
      if (basename(file).toLowerCase().replace(/\.exe$/, '') !== program) throw new Error(`Choose the program called ${program}.exe.`);
      s().settings.update({ [`${id}Path`]: file });
    },
    'chat.list': () => online().assistant.chats(),
    'chat.messages': (id) => online().assistant.messages(id),
    'chat.remove': (id) => online().assistant.removeChat(id),
    'chat.send': (input) => online().assistant.send(input),
    'chat.stop': () => online().assistant.stop(),
    'problems.write': (input) => work('problems', (signal) => online().assistant.writeProblems(input, signal)),
    'work.stop': (job) => jobs.get(job)?.abort(),
    'problems.remove': (id) => online().assistant.removeProblem(id),

    'interviews.list': (kind) => s().interviews.list(kind),
    'interviews.get': (id) => s().interviews.get(id),
    'interviews.start': ({ plan, ...input }) => {
      const p = plan ? s().companies.get(plan) : null;
      return s().interviews.start({ ...input, company: p ? `${p.company}\n${p.posting.slice(0, 5000)}` : '' }, settings().role);
    },
    'interviews.answer': ({ id, text, seconds }) => s().interviews.answer(id, text, seconds),
    'interviews.reply': (id) => work('interview', (signal) => coach().reply(id, signal)),
    'interviews.end': (id) => s().interviews.end(id),
    'interviews.score': (id) => work('interview', (signal) => coach().score(id, signal)),
    'interviews.remove': (id) => s().interviews.remove(id),
    'interviews.designs': () => s().interviews.designs(settings().role),
    'interviews.board': (id) => s().interviews.board(id),
    'interviews.saveBoard': ({ id, ...board }) => s().interviews.saveBoard(id, board),

    'readiness.get': (role) => s().readiness.get(role),

    'mistakes.list': () => s().mistakes.list(),
    'mistakes.add': (input) => s().mistakes.addOwn(input),
    'mistakes.rate': ({ id, rating }) => s().mistakes.rate(id, rating),
    'mistakes.note': ({ id, text }) => s().mistakes.note(id, text),
    'mistakes.remove': (id) => s().mistakes.remove(id),

    'takeHomes.library': () => s().takeHomes.library(settings().role),
    'takeHomes.list': () => s().takeHomes.list(),
    'takeHomes.get': (id) => s().takeHomes.get(id),
    'takeHomes.start': async ({ question, about, ...rest }) => {
      if (question) return s().takeHomes.start({ question, ...rest });
      const own = await work('take-home', (signal) => coach().writeTakeHome({ about: about ?? '', ...rest }, signal));
      return s().takeHomes.start({ own, ...rest });
    },
    'takeHomes.open': (id) => openFolder(s().takeHomes.prepare(id)),
    'takeHomes.handIn': (id) => s().takeHomes.handIn(id),
    'takeHomes.review': (id) => work('take-home', (signal) => coach().reviewTakeHome(id, signal)),
    'takeHomes.remove': (id) => s().takeHomes.remove(id),

    'sheets.get': (lessons) => s().sheets.many(lessons),
    'sheets.write': async (lesson) => { await work('sheet', (signal) => coach().writeSheet(lesson, signal)); },
    'sheets.reset': (lesson) => s().sheets.reset(lesson),
    'sheets.savePdf': async (title) => {
      const file = await saveAs('Save revision sheets', `${title.replace(/[^\p{L}\p{N} -]+/gu, '').trim() || 'revision'}.pdf`, 'pdf');
      if (!file) return null;
      writeFileAtomic(file, await getWindow()!.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } }));
      return file;
    },

    'projects.list': () => s().projects.list(),
    'projects.start': (role) => s().projects.start(role),
    'projects.link': ({ role, link }) => s().projects.link(role, link),
    'projects.tick': ({ role, milestone, proof }) => s().projects.tick(role, milestone, proof),

    'companies.list': () => s().companies.list(),
    'companies.write': (input) => work('company', (signal) => coach().writePlan(input, signal)),
    'companies.tick': ({ id, task, on }) => s().companies.tick(id, task, on),
    'companies.reschedule': ({ id, interviewOn }) => s().companies.reschedule(id, interviewOn),
    'companies.remove': (id) => s().companies.remove(id),

    'resumes.list': () => s().resumes.list(),
    'resumes.read': async () => {
      const file = await pick({ title: 'Choose your resume', properties: ['openFile'], filters: [{ name: 'Resume', extensions: RESUME_TYPES }] });
      return file ? readResume(file) : null;
    },
    'resumes.save': (input) => s().resumes.save(input),
    'resumes.remove': (id) => s().resumes.remove(id),
    'resumes.matches': () => s().resumes.matches(),
    'resumes.match': (input) => work('match', (signal) => coach().matchResume(input, signal)),
    'resumes.removeMatch': (id) => s().resumes.removeMatch(id),
    'applications.stats': () => s().applications.stats(),

    'posts.list': () => s().posts.list(),
    'posts.learned': (since) => coach().learned(since),
    'posts.write': (input) => work('post', (signal) => coach().writePost(input, signal)),
    'posts.save': (input) => s().posts.save(input),
    'posts.remove': (id) => s().posts.remove(id),
    'posts.addShot': ({ id, data }) => s().posts.addShot(id, data),
    'posts.removeShot': ({ id, name }) => s().posts.removeShot(id, name),
    'posts.shot': ({ id, name }) => s().posts.shot(id, name),
    'posts.copyPicture': (data) => clipboard.write([new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(image(data).bytes)], { type: 'image/png' }) })]),
    'posts.openFolder': ({ id, picture }) => show(s().posts.putPicture(id, picture)),
    'posts.share': async ({ id, picture }) => {
      s().posts.putPicture(id, picture);
      await clipboard.writeText(s().posts.get(id).text);
      await shell.openExternal(SHARE_BOX);
    },
    'posts.shared': ({ id, on }) => s().posts.shared(id, on),
  };

  const run = async <M extends Method>(method: M, input: unknown): Promise<unknown> => handlers[method](API[method].parse(input) as Input<M>);

  ipcMain.handle('call', async (event, method: unknown, input: unknown): Promise<Reply> => {
    if (!event.senderFrame || event.senderFrame.parent || !isTrusted(event.sender, event.senderFrame.url)) return { ok: false, message: 'Not allowed.' };
    if (typeof method !== 'string' || !Object.hasOwn(API, method)) return { ok: false, message: 'Unknown request.' };
    try {
      return { ok: true, value: await run(method as Method, input) };
    } catch (error) {
      console.error(`${method}:`, error);
      if (error instanceof ZodError) return { ok: false, message: error.issues[0]?.message ?? 'That input is not valid.' };
      return { ok: false, message: error instanceof Error ? error.message : 'Something went wrong.' };
    }
  });
}
