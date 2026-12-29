import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChatMessage, ScreenPlace } from '../../shared/types.ts';
import { ago, content, openLink, plural, toast, useAction, useCall } from '../lib.ts';
import { Markdown } from './LazyMarkdown.tsx';
import { Icon } from './marks.tsx';
import { Empty, Inline } from './ui.tsx';

const HIDDEN = '```cobalt-problems';
const HELP = 'https://docs.claude.com/en/docs/claude-code/setup';
const suggestions = ({ screen }: ScreenPlace): string[] => ({
  lesson: ['Explain this lesson simply', 'Quiz me on this lesson', 'Write 5 interview problems on this'],
  question: ['Give me a hint', 'Interview me on this question', 'Write 3 harder versions of this'],
  exercise: ['Give me a hint', 'What should I read first?'],
  leetcode: ['Explain the pattern', 'What should I solve next?'],
  article: ['Why does this matter?', 'How could this come up in an interview?'],
  hackathons: ['Which one fits me best?', 'Plan my next hackathon'],
}[screen] ?? ['What should I fix first?', 'Plan my week', 'Write 5 hard RAG debugging problems']);

/** The chat with the owner's own Claude Code. It stays alive while closed, so a reply can finish. */
export function Dock({ open, place, onClose, onBusy }: { open: boolean; place: ScreenPlace; onClose: () => void; onBusy: (busy: boolean) => void }) {
  const [chat, setChat] = useState<string | null>(null);
  const [list, setList] = useState(false);
  const [text, setText] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [live, setLive] = useState('');
  const [doing, setDoing] = useState('');
  const [extra, setExtra] = useState<ChatMessage[]>([]);
  const [error, setError] = useState('');
  const { data: status, refetch } = useCall('claude.status');
  const { data: settings } = useCall('settings.get');
  const { data: saved } = useCall('chat.messages', chat ?? 'none');
  const { data: chats } = useCall('chat.list');
  const update = useAction('settings.update');
  const stop = useAction('chat.stop');
  const removeChat = useAction('chat.remove');
  const send = useAction('chat.send');
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const pending = useRef(false);
  const busy = sent !== null;

  useEffect(() => onBusy(busy), [busy, onBusy]);
  useEffect(() => { if (open) { box.current?.focus(); void refetch(); } }, [open, refetch]);
  useEffect(() => window.cobalt.onEvent((event) => {
    if (!pending.current) return;
    if (event.type === 'chat') setLive((t) => t + event.delta);
    if (event.type === 'chat-tool') setDoing(event.text);
  }), []);
  const messages: ChatMessage[] = chat ? (saved?.length ? saved : extra) : [];
  useLayoutEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [messages.length, live, sent, open]);

  const ask = async (question: string) => {
    if (busy || !question.trim()) return;
    setSent(question); setText(''); setLive(''); setDoing(''); setError('');
    pending.current = true;
    try {
      const reply = await send.mutateAsync({ ...(chat ? { chat } : {}), text: question, place });
      setExtra([...messages, { role: 'you', text: question, added: [] }, reply.message]);
      setChat(reply.chat);
    } catch (e) { setError((e as Error).message); setText(question); }
    pending.current = false;
    setSent(null); setLive('');
  };
  const cut = live.indexOf(HIDDEN);
  const shown = cut < 0 ? live : live.slice(0, cut);
  const state = status?.status;
  const ready = state?.state === 'ready';
  const start = () => { setChat(null); setExtra([]); setList(false); setError(''); box.current?.focus(); };

  return (
    <section className={open ? 'dock open' : 'dock'} role="dialog" aria-label="Claude Code" aria-hidden={!open} inert={!open} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <header>
        <div><b>Claude Code</b><small className="muted">{ready ? `Your ${state.plan || 'Claude'} plan${status!.usage ? `, ${Math.round(status!.usage.percent)}% of this session used` : ''}` : state ? 'Not connected' : 'Checking'}</small></div>
        <button type="button" className="icon-button" aria-label="Earlier chats" aria-pressed={list} onClick={() => setList(!list)}><Icon name="chats" /></button>
        <button type="button" className="icon-button" aria-label="New chat" disabled={busy} onClick={start}><Icon name="plus" /></button>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </header>
      {list ? (
        <div className="dock-log">
          {chats?.length ? <ul className="plain-links">{chats.map((c) => <li key={c.id}><button type="button" className="chat-link" disabled={busy} onClick={() => { setChat(c.id); setExtra([]); setList(false); }}><span>{c.title}</span><small className="muted">{ago(c.updatedAt)}</small></button><button type="button" className="icon-button" aria-label={`Delete ${c.title}`} onClick={() => { removeChat.mutate(c.id); if (c.id === chat) start(); }}><Icon name="trash" size={14} /></button></li>)}</ul> : <Empty>No chats yet.</Empty>}
        </div>
      ) : (
        <div ref={log} className="dock-log" aria-live="polite">
          {state && !ready && <Connect message={state.message} state={state.state} onRetry={() => void refetch()} />}
          {ready && settings && !settings.claudeTold && (
            <div className="notice"><p>Claude can read your progress, plan, applications, notes, calendar, news and the page you are on. Whatever it reads for an answer is sent to Anthropic, as in any Claude Code session. It cannot change your files or browse.</p><div className="actions"><button type="button" className="primary" onClick={() => update.mutate({ claudeTold: true })}>Got it</button><a href="#/settings/apps">Choose what it reads</a></div></div>
          )}
          {messages.length === 0 && !busy && ready && <><p className="muted">Ask about your progress, this page or how Cobalt works. You can also ask for new problems.</p><div className="chips">{suggestions(place).map((s) => <button key={s} type="button" className="chip" onClick={() => void ask(s)}>{s}</button>)}</div></>}
          {messages.map((m, i) => <Message key={i} message={m} />)}
          {busy && <><div className="me">{sent}</div><div className="reply">{shown && <Markdown text={shown} />}<p className="working"><i /><i /><i />{cut >= 0 ? 'Writing problems' : doing || (shown ? '' : 'Reading')}</p></div></>}
          {error && <p className="notice error" role="alert">{error}</p>}
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void ask(text); }}>
        <textarea ref={box} rows={1} aria-label="Message Claude" value={text} disabled={!ready} placeholder={ready ? 'Ask about your progress or this page' : 'Connect Claude Code first'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(text); } }} />
        {busy ? <button type="button" className="icon-button" aria-label="Stop" onClick={() => stop.mutate(undefined)}><Icon name="stop" /></button> : <button type="submit" className="icon-button" aria-label="Send" disabled={!ready || !text.trim()}><Icon name="send" /></button>}
      </form>
    </section>
  );
}

function Message({ message }: { message: ChatMessage }) {
  if (message.role === 'you') return <div className="me">{message.text}</div>;
  return <div className="reply"><Markdown text={message.text} />{message.added.length > 0 && <Added ids={message.added} />}</div>;
}

/** The problems a reply added, which can be opened or taken out again. */
export function Added({ ids }: { ids: string[] }) {
  const remove = useAction('problems.remove');
  const left = ids.map((id) => content().questions.get(id)).filter((q) => q !== undefined);
  if (left.length === 0) return <p className="muted">These problems were deleted.</p>;
  return (
    <div className="added">
      <b>{plural(left.length, 'new problem')} in Practice</b>
      <ul>{left.map((q) => <li key={q.id}><a href={`#/question/${q.id}`}><Inline text={q.title} /></a><button type="button" className="icon-button" aria-label={`Delete ${q.title}`} onClick={() => remove.mutate(q.id, { onSuccess: () => toast('Problem deleted') })}><Icon name="trash" size={14} /></button></li>)}</ul>
    </div>
  );
}

export function Connect({ message, state, onRetry }: { message: string; state: string; onRetry: () => void }) {
  const pick = useAction('claude.pick', onRetry);
  return (
    <div className="notice">
      <p><b>{message}</b></p>
      {state === 'missing' && <p>Install Claude Code, then sign in with your Claude plan. In PowerShell:</p>}
      {state === 'missing' && <pre>irm https://claude.ai/install.ps1 | iex</pre>}
      {state !== 'error' && <p>{state === 'missing' ? 'Then run' : 'Open PowerShell and run'} <code>claude auth login</code> and choose your Claude subscription.</p>}
      <div className="actions"><button type="button" className="primary" onClick={onRetry}>Check again</button><button type="button" onClick={() => openLink(HELP)}>Setup guide</button>{state === 'missing' && <button type="button" className="quiet" onClick={() => pick.mutate(undefined)}>Find it myself</button>}</div>
    </div>
  );
}
