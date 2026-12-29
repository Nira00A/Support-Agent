import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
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
  return useQuery({ queryKey: [method, args[0] ?? null], queryFn: async () => (await call(method, ...args)) ?? null, staleTime: fixed ? Infinity : 5_000 });
}

/** Everything is local and quick to read, so a change simply refreshes all but the curriculum. */
export const refresh = () => queryClient.invalidateQueries({ predicate: (q) => !String(q.queryKey[0]).startsWith('content.') });

export function useAction<M extends Method>(method: M, onDone?: (result: Results[M]) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Input<M>) => (call as (m: M, i: Input<M>) => Promise<Results[M]>)(method, input),
    onSuccess: async (result) => { onDone?.(result); await client.invalidateQueries({ predicate: (q) => !String(q.queryKey[0]).startsWith('content.') }); },
    onError: (error) => toast(error.message, 'error'),
  });
}

// ---------- Curriculum lookups ----------

let lookup: { index: ContentIndex; lessons: Map<string, LessonMeta>; questions: Map<string, QuestionMeta> } | undefined;

export function setIndex(index: ContentIndex) {
  lookup = { index, lessons: new Map(index.lessons.map((l) => [l.id, l])), questions: new Map(index.questions.map((q) => [q.id, q])) };
}
/** The app shell loads the index before any screen renders. */
export const content = () => lookup!;

export const LEVELS: Record<Level, string> = { 1: 'Screen', 2: 'Working', 3: 'Senior', 4: 'Staff' };

export function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest && hours < 10 ? `${hours} h ${rest} min` : `${Math.round(minutes / 60)} h`;
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------- Address ----------

const subscribe = (changed: () => void) => { addEventListener('hashchange', changed); return () => removeEventListener('hashchange', changed); };

export function useRoute(): { screen: string; id: string } {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const [, screen = '', id = ''] = hash.match(/^#\/([a-z-]*)\/?(.*)$/) ?? [];
  return { screen: screen || 'today', id: decodeURIComponent(id) };
}
export const go = (path: string) => { location.hash = `#/${path}`; };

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
  return { status, save };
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
