import { lazy, useState, type ComponentType } from 'react';

const waiting: (() => Promise<unknown>)[] = [];

/**
 * A part of the app that is fetched when it is first needed, or earlier when there is nothing else to do.
 * React holds a page that it has to wait for back for 300 ms, so one that is already here is drawn without waiting.
 */
export function soon<P extends object>(get: () => Promise<ComponentType<P>>): ComponentType<P> {
  let ready: ComponentType<P> | undefined;
  const fetch = async () => (ready ??= await get());
  const Later = lazy(async () => ({ default: await fetch() })) as unknown as ComponentType<P>;
  waiting.push(fetch);
  return function Soon(props: P) {
    // Chosen once, so that what is on screen is never built again.
    const [Part] = useState<ComponentType<P>>(() => ready ?? Later);
    return <Part {...props} />;
  };
}

/** Fetches the rest of the app one part at a time, in moments when the window has nothing to do. */
export function fetchRest(): () => void {
  let stopped = false;
  const next = () => {
    const get = waiting.shift();
    if (get && !stopped) requestIdleCallback(() => void get().catch(() => { /* It is tried again when it is opened. */ }).then(next), { timeout: 2000 });
  };
  next();
  return () => { stopped = true; };
}
