import { useEffect, useRef, useState } from 'react';
import type { Resume } from '../../shared/career.ts';
import { useCall } from '../lib.ts';
import { Markdown } from './LazyMarkdown.tsx';

/** The resume as its owner made it: PDF pages, a Word document, or plain text on a page. */
export function ResumeSheet({ resume }: { resume: Resume }) {
  const { data: bytes, error } = useCall('resumes.file', resume.id);
  if (error) return <p className="notice">{error.message}</p>;
  if (resume.file === '' || resume.file === 'txt') return <div className="sheet text">{resume.text}</div>;
  if (resume.file === 'md') return <div className="sheet"><Markdown text={resume.text} /></div>;
  if (!bytes) return <div className="sheet" aria-busy="true" />;
  return resume.file === 'pdf' ? <Pdf bytes={bytes} name={resume.name} /> : <Word bytes={bytes} name={resume.name} />;
}

function Pdf({ bytes, name }: { bytes: Uint8Array; name: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    const el = holder.current!;
    let stopped = false;
    let close = () => {};
    void (async () => {
      try {
        const [{ getDocument, GlobalWorkerOptions }, { default: worker }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
        GlobalWorkerOptions.workerSrc = worker;
        // The reader takes the bytes for itself, so it gets a copy.
        const task = getDocument({ data: bytes.slice(), useSystemFonts: true });
        close = () => void task.destroy();
        const pdf = await task.promise;
        const pages: HTMLCanvasElement[] = [];
        for (let n = 1; n <= Math.min(pdf.numPages, 12) && !stopped; n++) {
          const page = await pdf.getPage(n);
          const size = page.getViewport({ scale: 1 });
          // Drawn once at a width that stays sharp when the page is as wide as it gets.
          const viewport = page.getViewport({ scale: (900 * Math.min(2, Math.max(1, devicePixelRatio))) / size.width });
          const canvas = Object.assign(document.createElement('canvas'), { width: Math.floor(viewport.width), height: Math.floor(viewport.height) });
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', `${name}, page ${n} of ${pdf.numPages}`);
          await page.render({ canvas, viewport }).promise;
          pages.push(canvas);
        }
        if (!stopped) el.replaceChildren(...pages);
      } catch (error) { if (!stopped) setProblem(`This PDF could not be drawn here (${(error as Error).message}). You can still open it in its own app.`); }
    })();
    return () => { stopped = true; close(); };
  }, [bytes, name]);
  return problem ? <p className="notice">{problem}</p> : <div ref={holder} className="sheet-pages"><div className="sheet" aria-busy="true" /></div>;
}

function Word({ bytes, name }: { bytes: Uint8Array; name: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    const el = holder.current!;
    let stopped = false;
    void (async () => {
      try {
        const { renderAsync } = await import('docx-preview');
        const page = document.createElement('div');
        await renderAsync(bytes.slice(), page, page, { className: 'word', inWrapper: false, ignoreHeight: true, useBase64URL: true, renderAltChunks: false, renderComments: false, renderChanges: false });
        // It is here to be looked at. A link in it must not lead the window away.
        for (const link of page.querySelectorAll('a')) link.removeAttribute('href');
        if (!stopped) el.replaceChildren(page);
      } catch (error) { if (!stopped) setProblem(`This document could not be drawn here (${(error as Error).message}). You can still open it in its own app.`); }
    })();
    return () => { stopped = true; };
  }, [bytes]);
  return problem ? <p className="notice">{problem}</p> : <div ref={holder} className="sheet-pages word-pages" role="document" aria-label={name}><div className="sheet" aria-busy="true" /></div>;
}
