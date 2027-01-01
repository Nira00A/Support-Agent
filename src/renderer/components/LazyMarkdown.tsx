import { Suspense } from 'react';
import { soon } from '../soon.tsx';

const Full = soon(async () => (await import('./Markdown.tsx')).Markdown);
/** The Markdown reader with its maths and code colours, fetched when a page first needs it. */
export const Markdown = (props: { text: string; folds?: boolean }) => <Suspense fallback={<div className="prose waiting" />}><Full {...props} /></Suspense>;
