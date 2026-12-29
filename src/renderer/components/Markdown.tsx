import 'katex/dist/katex.min.css';
import { Children, isValidElement, memo, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { call, toast, useTheme } from '../lib.ts';

const textOf = (node: ReactNode): string =>
  Children.toArray(node).map((c) => (isValidElement(c) ? textOf((c as ReactElement<{ children?: ReactNode }>).props.children) : String(c))).join('');

const components: Components = {
  a({ href = '', children }) {
    if (href.startsWith('#/')) return <a href={href}>{children}</a>;
    if (/^https?:\/\//.test(href)) return <a href={href} title={href} onClick={(e) => { e.preventDefault(); call('app.openLink', href).catch((err: Error) => toast(err.message, 'error')); }}>{children}</a>;
    return <span>{children}</span>;
  },
  pre({ children }) {
    const code = Children.toArray(children)[0];
    if (isValidElement<{ className?: string; children?: ReactNode }>(code)) {
      const language = code.props.className?.match(/language-(\w+)/)?.[1];
      const source = textOf(code.props.children).replace(/\n$/, '');
      if (language === 'figure') return <Figure source={source} />;
      if (language === 'mermaid') return <Diagram source={source} />;
      return <CodeBlock source={source}>{children}</CodeBlock>;
    }
    return <pre>{children}</pre>;
  },
  table: ({ children }) => <div className="table-scroll"><table>{children}</table></div>,
  img: ({ src, alt }) => (typeof src === 'string' && src.startsWith('cobalt://') ? <img src={src} alt={alt ?? ''} loading="lazy" /> : <span className="muted">[Picture not shown{alt ? `: ${alt}` : ''}]</span>),
};

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }], [rehypeHighlight, { plainText: ['figure', 'mermaid', 'text', 'math'] }]]}
        components={components}
        urlTransform={(url) => (url.startsWith('cobalt://content/') ? url : defaultUrlTransform(url))}
      >{text}</ReactMarkdown>
    </div>
  );
});

function CodeBlock({ source, children }: { source: string; children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(source);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return <div className="code"><button type="button" className="quiet" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</button><pre tabIndex={0}>{children}</pre></div>;
}

/** True once the element has come near the screen, so long lessons load their figures as you read. */
function useNear(ref: React.RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!ref.current || near) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) setNear(true); }, { rootMargin: '600px' });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, near]);
  return near;
}

/** Runs the lesson's own drawing code in a frame that cannot reach the app, files or network. */
function Figure({ source }: { source: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const near = useNear(holder);
  const theme = useTheme();
  const [ready, setReady] = useState(false);
  const [height, setHeight] = useState(360);
  const [failed, setFailed] = useState(false);
  const name = source.trim().split(/\s+/)[0] ?? 'figure';

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const data = event.data as { ready?: boolean; drawn?: boolean; height?: number };
      if (data.ready) setReady(true);
      if (data.drawn === false) setFailed(true);
      if (typeof data.height === 'number' && data.height > 0) setHeight(Math.min(4000, Math.ceil(data.height)));
    };
    addEventListener('message', listen);
    return () => removeEventListener('message', listen);
  }, []);

  useEffect(() => { if (ready) frame.current?.contentWindow?.postMessage({ figure: source.trim(), theme }, '*'); }, [ready, source, theme]);

  if (failed) return <p className="notice">The interactive figure "{name}" could not be drawn.</p>;
  return (
    <div ref={holder} className="figure" style={{ minHeight: height }}>
      {near && <iframe ref={frame} title={`Interactive figure: ${name.replaceAll('-', ' ')}`} src="cobalt://content/figures/frame.html" sandbox="allow-scripts" style={{ height }} />}
    </div>
  );
}

const DIAGRAM_COLORS = {
  dark: { background: '#0b0b0d', primaryColor: '#17171b', primaryTextColor: '#fafafa', primaryBorderColor: '#4d7dff', lineColor: '#8b8b95', secondaryColor: '#1c1c20', tertiaryColor: '#131316', noteBkgColor: '#1c1c20', noteTextColor: '#fafafa' },
  light: { background: '#ffffff', primaryColor: '#eef2ff', primaryTextColor: '#09090b', primaryBorderColor: '#2453d6', lineColor: '#5b5b66', secondaryColor: '#f4f4f5', tertiaryColor: '#fafafa', noteBkgColor: '#f4f4f5', noteTextColor: '#09090b' },
};

/** Wide diagrams shrink this far, so their text stays readable, and then scroll. */
const SMALLEST_SCALE = 0.75;

function Diagram({ source }: { source: string }) {
  const id = `diagram-${useId().replace(/\W/g, '')}`;
  const holder = useRef<HTMLDivElement>(null);
  const near = useNear(holder);
  const theme = useTheme();
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!near) return;
    let current = true;
    void (async () => {
      try {
        const { default: mermaid } = await import('mermaid');
        mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', darkMode: theme === 'dark', themeVariables: { ...DIAGRAM_COLORS[theme], fontFamily: 'Inter Variable', fontSize: '15px' }, suppressErrorRendering: true });
        const result = await mermaid.render(id, source);
        if (current) setSvg(result.svg.replace(/max-width:\s*([\d.]+)px;?/, (_, px: string) => `max-width: ${px}px; width: 100%; min-width: ${Math.round(Number(px) * SMALLEST_SCALE)}px;`));
      } catch { if (current) setFailed(true); }
    })();
    return () => { current = false; };
  }, [near, theme, source, id]);

  if (failed) return <pre>{source}</pre>;
  return svg ? <div className="diagram" dangerouslySetInnerHTML={{ __html: svg }} /> : <div ref={holder} className="diagram waiting" />;
}
