import { existsSync, readFileSync } from 'node:fs';
import { basename, parse } from 'node:path';
import { app, dialog, ipcMain, shell, type BrowserWindow, type OpenDialogOptions, type WebContents } from 'electron';
import { ZodError } from 'zod';
import { API, type Handlers, type Input, type Method, type Reply } from '../shared/api.ts';
import { writeFileAtomic } from './services/files.ts';
import { listBackups } from './services/database.ts';
import { checkEditor, detectEditors, openInEditor } from './services/exercises.ts';
import type { Session } from './session.ts';

const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

export function registerBridge(session: Session, getWindow: () => BrowserWindow | null, isTrusted: (sender: WebContents, url: string) => boolean): void {
  const s = () => session.services;
  const settings = () => s().settings.get();

  const pick = async (options: OpenDialogOptions) => {
    const window = getWindow();
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
    return result.canceled ? null : result.filePaths[0] ?? null;
  };

  const handlers: Handlers = {
    'app.info': () => ({ version: app.getVersion(), commit: session.content.index.commit, source: session.content.index.source }),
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
    'storage.openFolder': async () => {
      const problem = await shell.openPath(session.state.dir);
      if (problem) throw new Error(problem);
    },
    'storage.backupNow': () => basename(s().db.backup(new Date(), 'manual')),
    'storage.backups': () => listBackups(session.state.dir),

    'settings.get': settings,
    'settings.update': (changes) => {
      if (changes.role && !session.content.index.roles.some((r) => r.id === changes.role)) throw new Error('Unknown role.');
      if (changes.editor) checkEditor(changes.editor);
      return s().settings.update(changes as Parameters<ReturnType<typeof s>['settings']['update']>[0]);
    },

    'content.index': () => session.content.index,
    'content.lesson': (id) => ({ body: session.content.lessonBody(id), quiz: session.content.quiz(id), questions: session.content.sectionQuestions(id) }),
    'content.question': (id) => session.content.question(id),
    'content.search': (text) => session.content.search(text),

    'placement.questions': () => s().learning.placementQuestions(),
    'placement.grade': (answers) => s().learning.gradePlacement(answers),

    'progress.map': () => s().learning.map(settings()),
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
    'today.writeLog': ({ day, text }) => s().today.writeLog(day, text),

    'exercises.view': (id) => s().exercises.view(id),
    'exercises.open': async (id) => {
      const dir = s().exercises.prepare(id);
      const editor = settings().editor || detectEditors()[0]?.path;
      if (!editor) {
        const problem = await shell.openPath(dir);
        if (problem) throw new Error(problem);
        return { editor: null, dir };
      }
      await openInEditor(editor, dir);
      return { editor: basename(editor).replace(/\.exe$/i, ''), dir };
    },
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
      const options = { title: 'Save applications', defaultPath: `applications-${s().today.today()}.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] };
      const window = getWindow();
      const { filePath } = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
      if (!filePath) return null;
      writeFileAtomic(filePath, s().applications.exportCsv());
      return filePath;
    },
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
