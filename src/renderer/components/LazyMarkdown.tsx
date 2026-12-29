import { lazy, Suspense } from 'react';

const Full = lazy(async () => ({ default: (await import('./Markdown.tsx')).Markdown }));
/** The Markdown reader with its maths and code colours, fetched when a page first needs it. */
export const Markdown = ({ text }: { text: string }) => <Suspense fallback={<div className="prose waiting" />}><Full text={text} /></Suspense>;
