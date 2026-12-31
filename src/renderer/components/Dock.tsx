import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AGENTS, type ChatMessage, type ScreenPlace } from '../../shared/types.ts';
import { ago, content, DOCK, dockShare, plural, toast, useAction, useCall } from '../lib.ts';
import { ModelSelect, planLine, whoReads } from './Agents.tsx';
import { AgentPicker, useAgent } from './AgentTask.tsx';
import { Markdown } from './LazyMarkdown.tsx';
import { Icon } from './marks.tsx';
import { Empty, Inline } from './ui.tsx';

const HIDDEN = '```cobalt-problems';
const suggestions = ({ screen }: ScreenPlace): string[] => ({
  lesson: ['Explain this lesson simply', 'Quiz me on this lesson', 'Write 5 interview problems on this'],
  question: ['Give me a hint', 'Interview me on this question', 'Write 3 harder versions of this'],
  exercise: ['Give me a hint', 'What should I read first?'],
  leetcode: ['Explain the pattern', 'What should I solve next?'],
  article: ['Why does this matter?', 'How could this come up in an interview?'],
  mock: ['What should I practise before this?', 'Which round should I do next?'],
  design: ['How do I structure a design round?', 'Quiz me on capacity estimates'],
  interview: ['Explain what I got wrong', 'Give me a model answer'],
  'take-homes': ['What do reviewers look for?', 'How should I plan my time?'],
  readiness: ['What moves my score fastest?', 'Plan my next 7 days'],
  companies: ['What should I ask them?', 'What am I weakest at for this job?'],
  mistakes: ['Why do I keep getting these wrong?', 'Quiz me on my weak points'],
  resumes: ['How do I describe my project?', 'Which jobs fit me best?'],
  posts: ['Give me 5 post ideas from this week', 'What makes a post worth reading?'],
  hackathons: ['Which one fits me best?', 'Plan my next hackathon'],
}[screen] ?? ['What should I fix first?', 'Plan my week', 'Write 5 hard RAG debugging problems']);

/** The chat with the agent the owner chose, in the corner or down the whole right side. It stays alive while closed, so a reply can finish. */
export function Dock({ open, share, onShare, place, onClose, onBusy }: { open: boolean; share: number; onShare: (percent: number) => void; place: ScreenPlace; onClose: () => void; onBusy: (busy: boolean) => void }) {
  const [chat, setChat] = useState<string | null>(null);
  const [list, setList] = useState(false);
  const [text, setText] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [live, setLive] = useState('');
  const [doing, setDoing] = useState('');
  const [extra, setExtra] = useState<ChatMessage[]>([]);
  const [error, setError] = useState('');
  const { data: settings } = useCall('settings.get');
  const here = useAgent();
  const { id: agent, view, ready, retry } = here;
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
  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  // Somebody may have been connected since the last look.
  useEffect(() => { if (open && here.checked && !ready) retry(); }, [open]);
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
      setExtra([...messages, { role: 'you', agent, text: question, added: [] }, reply.message]);
      setChat(reply.chat);
    } catch (e) { setError((e as Error).message); setText(question); retry(); }
    pending.current = false;
    setSent(null); setLive('');
  };
  const cut = live.indexOf(HIDDEN);
  const shown = cut < 0 ? live : live.slice(0, cut);
  const state = view?.status;
  const { name } = AGENTS[agent];
  const full = settings?.agentFull ?? false;
  const start = () => { setChat(null); setExtra([]); setList(false); setError(''); box.current?.focus(); };

  return (
    <section className={`dock ${open ? 'open' : ''} ${full ? 'full' : ''}`} role="dialog" aria-label="Agent" aria-hidden={!open} inert={!open} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      {full && <Edge share={share} onShare={onShare} />}
      <header>
        <div><AgentPicker agent={here} disabled={busy} plain /></div>
        <button type="button" className="icon-button" aria-label={full ? 'Small window' : 'Full height'} title={full ? 'Small window' : 'Full height, down the right side'} aria-pressed={full} disabled={!settings} onClick={() => update.mutate({ agentFull: !full })}><Icon name={full ? 'shrink' : 'side'} /></button>
        <button type="button" className="icon-button" aria-label="Earlier chats" aria-pressed={list} onClick={() => setList(!list)}><Icon name="chats" /></button>
        <button type="button" className="icon-button" aria-label="New chat" disabled={busy} onClick={start}><Icon name="plus" /></button>
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        {ready && <p className="dock-model"><small className="muted">{planLine(agent, view)}</small>{settings && <ModelSelect agent={agent} settings={settings} status={state} disabled={busy} />}</p>}
      </header>
      {list ? (
        <div className="dock-log">
          {chats?.length ? <ul className="plain-links">{chats.map((c) => <li key={c.id}><button type="button" className="chat-link" disabled={busy} onClick={() => { setChat(c.id); setExtra([]); setList(false); }}><span>{c.title}</span><small className="muted">{ago(c.updatedAt)}</small></button><button type="button" className="icon-button" aria-label={`Delete ${c.title}`} onClick={() => { removeChat.mutate(c.id); if (c.id === chat) start(); }}><Icon name="trash" size={14} /></button></li>)}</ul> : <Empty>No chats yet.</Empty>}
        </div>
      ) : (
        <div ref={log} className="dock-log" aria-live="polite">
          {here.checked && !ready && <Empty>Claude, GPT, Gemini or a model on this PC can answer here. <a href="#/settings/apps">Choose one in Settings</a>.</Empty>}
          {ready && settings && !settings.agentsTold.includes(agent) && (
            <div className="notice"><p>{agent === 'claude' ? 'Claude can read your progress, plan, applications, notes, calendar, news and the page you are on.' : `With each question, Cobalt gives ${agent === 'local' ? 'the model' : name} the parts that fit it: your progress, plan, applications, notes, calendar, news and the page you are on.`} {whoReads(agent, settings, state)} Cobalt gives it no permission to change files, run commands or browse.</p><div className="actions"><button type="button" className="primary" onClick={() => update.mutate({ agentsTold: [...settings.agentsTold, agent] })}>Got it</button><a href="#/settings/apps">Choose what it reads</a></div></div>
          )}
          {messages.length === 0 && !busy && ready && <><p className="muted">Ask about your progress, this page or how Cobalt works. You can also ask for new problems.</p><div className="chips">{suggestions(place).map((s) => <button key={s} type="button" className="chip" onClick={() => void ask(s)}>{s}</button>)}</div></>}
          {messages.map((m, i) => <Message key={i} message={m} />)}
          {busy && <><div className="me">{sent}</div><div className="reply">{shown && <Markdown text={shown} />}<p className="working"><i /><i /><i />{cut >= 0 ? 'Writing problems' : doing || (shown ? '' : agent === 'claude' ? 'Reading' : 'Thinking')}</p></div></>}
          {error && <p className="notice error" role="alert">{error}</p>}
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void ask(text); }}>
        <textarea ref={box} rows={1} aria-label="Message" value={text} disabled={!ready} placeholder={ready ? 'Ask about this page or your plan' : ''} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(text); } }} />
        {busy ? <button type="button" className="icon-button" aria-label="Stop" onClick={() => stop.mutate(undefined)}><Icon name="stop" /></button> : <button type="submit" className="icon-button" aria-label="Send" disabled={!ready || !text.trim()}><Icon name="send" /></button>}
      </form>
    </section>
  );
}

/** The left edge of the panel, which can be dragged, or moved with the arrow keys. */
function Edge({ share, onShare }: { share: number; onShare: (percent: number) => void }) {
  const [held, setHeld] = useState(false);
  const at = useRef(share);
  // The page is only told where the edge ends up, so that it does not draw itself again for every step on the way.
  const move = (el: HTMLElement, x: number) => {
    at.current = dockShare(((innerWidth - x) / innerWidth) * 100);
    el.closest<HTMLElement>('.shell')!.style.setProperty('--share', `${at.current}vw`);
  };
  // In a small window the panel is wider than its share, so a step starts from what is on screen.
  const step = (el: HTMLElement, key: string) => {
    const now = (el.parentElement!.offsetWidth / innerWidth) * 100;
    return { ArrowLeft: now + 2, ArrowRight: now - 2, Home: DOCK.least, End: DOCK.most }[key];
  };
  return (
    <div className={held ? 'dock-edge held' : 'dock-edge'} role="separator" aria-orientation="vertical" aria-label="Width of the agent" tabIndex={0} title="Drag to change the width. Double-click for the first width."
      aria-valuenow={Math.round(share)} aria-valuemin={DOCK.least} aria-valuemax={DOCK.most} aria-valuetext={`${Math.round(share)}% of the window`}
      onPointerDown={(e) => { if (e.button !== 0) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); at.current = share; setHeld(true); }}
      onPointerMove={(e) => { if (held) move(e.currentTarget, e.clientX); }}
      onLostPointerCapture={() => { setHeld(false); onShare(at.current); }}
      onDoubleClick={() => onShare(DOCK.least)}
      onKeyDown={(e) => { const to = step(e.currentTarget, e.key); if (to === undefined) return; e.preventDefault(); onShare(dockShare(to)); }} />
  );
}

function Message({ message }: { message: ChatMessage }) {
  if (message.role === 'you') return <div className="me">{message.text}</div>;
  return <div className="reply">{message.agent !== 'claude' && <small className="muted">{AGENTS[message.agent].name}</small>}<Markdown text={message.text} />{message.added.length > 0 && <Added ids={message.added} />}</div>;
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
