import { QueryClient, type Query, useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { startOf } from '../shared/scoring.ts';
import type { Bridge, Input, Method, Results } from '../shared/api.ts';
import type { ContentIndex, LessonMeta, Level, QuestionMeta } from '../shared/types.ts';

declare global { interface Window { cobalt: Bridge } }

export async function call<M extends Method>(method: M, ...args: undefined extends Input<M> ? [input?: Input<M>] : [input: Input<M>]): Promise<Results[M]> {
  const reply = await window.cobalt.call(method, args[0]);
  if (!reply.ok) throw new Error(reply.message);
  return reply.value as Results[M];
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, networkMode: 'always', staleTime: 5_000 }, mutations: { networkMode: 'always' } },
});

export function useCall<M extends Method>(method: M, ...args: undefined extends Input<M> ? [input?: Input<M>] : [input: Input<M>]) {
  const fixed = method.startsWith('content.');
  return useQuery({ queryKey: [method, args[0] ?? null], queryFn: async () => (await call(method, ...args)) ?? null, staleTime: fixed ? Infinity : APART.includes(method) ? 300_000 : 5_000 });
}

/** Who is connected, for work that starts by itself. It waits for the first answer, which takes a moment after the app opens. */
export const agentsNow = () => queryClient.ensureQueryData({ queryKey: ['agent.status', null], queryFn: () => call('agent.status') });

/** Asking who is connected starts four programs, and a resume is a whole file, so these are only read again when there is a reason. */
const APART: readonly string[] = ['agent.status', 'resumes.file'];
/** Everything else is local and quick to read, so a change simply refreshes all but the curriculum. */
const changes = (q: Query) => !String(q.queryKey[0]).startsWith('content.') && !APART.includes(String(q.queryKey[0]));
export const refresh = () => queryClient.invalidateQueries({ predicate: changes });

export function useAction<M extends Method>(method: M, onDone?: (result: Results[M]) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationKey: [method],
    mutationFn: (input: Input<M>) => (call as (m: M, i: Input<M>) => Promise<Results[M]>)(method, input),
    onSuccess: async (result) => { onDone?.(result); await client.invalidateQueries({ predicate: changes }); },
    onError: (error) => toast(error.message, 'error'),
  });
}

/** What is still being worked on, also when the owner left the page that started it. */
export function useRunning<M extends Method>(method: M): { input: Input<M>; since: number }[] {
  return useMutationState({ filters: { mutationKey: [method], status: 'pending' }, select: (m) => ({ input: m.state.variables as Input<M>, since: m.state.submittedAt }) });
}

// ---------- Curriculum lookups ----------

let lookup: { index: ContentIndex; lessons: Map<string, LessonMeta>; questions: Map<string, QuestionMeta> } | undefined;

export function setIndex(index: ContentIndex) {
  lookup = { index, lessons: new Map(index.lessons.map((l) => [l.id, l])), questions: new Map(index.questions.map((q) => [q.id, q])) };
}
/** The app shell loads the index before any screen renders. */
export const content = () => lookup!;

export const DIFFICULTY: Record<Level, 'easy' | 'medium' | 'hard'> = { 1: 'easy', 2: 'medium', 3: 'hard', 4: 'hard' };
export const ORIGINS = { curriculum: 'From the curriculum', cobalt: 'Written for Cobalt', claude: 'Written by AI' } as const;
export const LEVELS: Record<Level, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard', 4: 'Expert' };

export function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest && hours < 10 ? `${hours} h ${rest} min` : `${Math.round(minutes / 60)} h`;
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------- Address ----------

/** Each page in the history has a number, so going back can restore where it was scrolled to. */
const placeOf = () => (history.state as { place?: number } | null)?.place;
let place = placeOf() ?? 0;
let replacing = false;
export const scrolls = new Map<number, number>();
export const currentPlace = () => place;
if (placeOf() === undefined) history.replaceState({ place }, '');
// Registered before any screen listens, so the direction is known when the new page draws.
addEventListener('hashchange', () => {
  const next = placeOf() ?? (replacing ? place : place + 1);
  replacing = false;
  if (placeOf() === undefined) { history.replaceState({ place: next }, ''); scrolls.delete(next); }
  document.documentElement.style.setProperty('--travel', next < place ? '-1' : '1');
  place = next;
});

const subscribe = (changed: () => void) => { addEventListener('hashchange', changed); return () => removeEventListener('hashchange', changed); };

export function useRoute(): { screen: string; id: string } {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const [, screen = '', id = ''] = hash.match(/^#\/([a-z-]*)\/?(.*)$/) ?? [];
  return { screen: screen || 'today', id: decodeURIComponent(id) };
}
/** Opens what an agent finished, unless the owner has gone somewhere else meanwhile. Then it only says so. */
export const arrive = (from: string, to: string, ready: string) => { if (location.hash.slice(2).split('/')[0] === from) go(to); else toast(ready); };
export const go = (path: string) => { location.hash = `#/${path}`; };
/** Changes a tab without adding a step to go back through. */
export const swap = (path: string) => { if (location.hash !== `#/${path}`) { replacing = true; location.replace(`#/${path}`); } };
export const goBack = (parent = 'today') => { if (place > 0) history.back(); else swap(parent); };

const kept = new Map<string, unknown>();
/** Leaves something for the next page to start with. */
export const keep = (name: string, value: unknown) => { kept.set(name, value); };
/** Opens Practice on one topic the next time it is shown. */
export const practiseTopic = (topic: string) => { keep('q-find', { query: '', topic, unsolved: false }); keep('q-page', 0); };
/** State that is still there when the owner comes back to the page. */
export function useKept<T>(name: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => (kept.has(name) ? kept.get(name) as T : initial));
  return [value, (next) => { kept.set(name, next); setValue(next); }];
}

/** The agent's panel starts at a fifth of the window and can be drawn out to half of it. */
export const DOCK = { least: 20, most: 50 };
export const dockShare = (percent: number) => Math.min(DOCK.most, Math.max(DOCK.least, Number.isFinite(percent) ? percent : DOCK.least));

/** The list a question was opened from, so the next one can be offered. */
let queue: string[] = [];
export const setQueue = (ids: string[]) => { queue = ids; };
export const nextInQueue = (id: string) => { const at = queue.indexOf(id); return at < 0 ? undefined : queue[at + 1]; };

/** Where the thing a note or star belongs to can be opened. */
export const routeOf = (item: string) => {
  const kind = item.slice(0, item.indexOf('/'));
  const id = item.slice(kind.length + 1);
  return kind === 'video' ? `video/${id}` : `${kind === 'hackathon' ? 'hackathons' : kind}/${id}`;
};
export const noteRoute = (id: string) => `notes/${encodeURIComponent(id)}`;
export const openLink = (url: string) => void call('app.openLink', url).catch((e: Error) => toast(e.message, 'error'));
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const totalPoints = (l: { level: number; into: number }) => startOf(l.level) + l.into;
export const ago = (at: string | null) => {
  if (!at) return 'never';
  const minutes = Math.round((Date.now() - Date.parse(at)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 36 * 60) return `${Math.round(minutes / 60)} h ago`;
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

// ---------- Messages ----------

export interface Toast { id: number; text: string; tone: 'info' | 'error' }
let toasts: Toast[] = [];
let nextToast = 1;
const listeners = new Set<() => void>();
const publish = (next: Toast[]) => { toasts = next; listeners.forEach((l) => l()); };

export const dismiss = (id: number) => publish(toasts.filter((t) => t.id !== id));
export function toast(text: string, tone: Toast['tone'] = 'info') {
  const id = nextToast++;
  publish([...toasts.filter((t) => t.text !== text), { id, text, tone }].slice(-3));
  setTimeout(() => dismiss(id), tone === 'error' ? 9000 : 4500);
}
export const useToasts = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => toasts);

// ---------- Small hooks ----------

/** Text kept on this PC until it is saved, so leaving a screen loses nothing. */
export function useDraft(key: string): [string, (text: string) => void] {
  const name = `draft:${key}`;
  const [text, setText] = useState(() => localStorage.getItem(name) ?? '');
  return [text, (next) => {
    setText(next);
    if (next) localStorage.setItem(name, next); else localStorage.removeItem(name);
  }];
}

const unsaved = new Set<() => Promise<boolean>>();
/** Saves everything still waiting. False if something could not be saved. */
export const saveAll = async () => (await Promise.all([...unsaved].map((save) => save()))).every(Boolean);

/** Saves shortly after typing stops, on leaving the screen, and before the window closes. */
export function useAutosave(text: string, what: string, write: (text: string) => Promise<unknown>) {
  const [status, setStatus] = useState<'Saved' | 'Saving' | 'Not saved'>('Saved');
  const latest = useRef({ text, write });
  latest.current = { text, write };
  const saved = useRef(text);
  const save = useRef(async () => {
    const sending = latest.current.text;
    if (sending === saved.current) return true;
    try {
      await latest.current.write(sending);
      saved.current = sending;
      if (latest.current.text === sending) setStatus('Saved');
      void refresh();
      return true;
    } catch (error) {
      setStatus('Not saved');
      toast(`${what} was not saved. ${(error as Error).message}`, 'error');
      return false;
    }
  }).current;
  useEffect(() => {
    if (text === saved.current) return;
    setStatus('Saving');
    const timer = setTimeout(() => void save(), 700);
    return () => clearTimeout(timer);
  }, [text, save]);
  useEffect(() => {
    unsaved.add(save);
    return () => { unsaved.delete(save); void save(); };
  }, [save]);
  /** Takes text that is already saved, from outside. Refused while something here is not. */
  const settle = useRef((next: string) => { if (latest.current.text !== saved.current) return false; saved.current = next; return true; }).current;
  return { status, save, settle };
}

export function useTheme(): 'dark' | 'light' {
  return useSyncExternalStore(
    (changed) => { const o = new MutationObserver(changed); o.observe(document.documentElement, { attributeFilter: ['data-theme'] }); return () => o.disconnect(); },
    () => (document.documentElement.dataset['theme'] === 'light' ? 'light' : 'dark'),
  );
}

export function useKey(match: (event: KeyboardEvent) => boolean, run: () => void) {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (match(event)) { event.preventDefault(); run(); } };
    addEventListener('keydown', handler);
    return () => removeEventListener('keydown', handler);
  });
}
