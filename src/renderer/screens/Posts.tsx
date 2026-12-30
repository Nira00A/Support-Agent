import { useEffect, useRef, useState } from 'react';
import { CARD_LAYOUTS, CARD_PALETTES, EMPTY_CARD, MAX_SHOTS, POST_LENGTH, type CardLayout, type Post, type PostCard, type PostPicture } from '../../shared/career.ts';
import { addDays, formatDay, localDay } from '../../shared/dates.ts';
import { Busy, NeedsAgent, useAgent } from '../components/AgentTask.tsx';
import { CARD_SIZE, paint, PALETTES } from '../components/card.ts';
import { Icon } from '../components/marks.tsx';
import { Choice, Confirm, Empty, PageHead } from '../components/ui.tsx';
import { arrive, call, go, refresh, saveAll, toast, useAction, useAutosave, useCall, useKept, useRunning } from '../lib.ts';

type Kind = 'card' | 'drawing' | 'none';
const PICTURES: { value: Kind; label: string }[] = [{ value: 'card', label: 'Text card' }, { value: 'drawing', label: 'Drawing' }, { value: 'none', label: 'No picture' }];
const LAYOUTS: Record<CardLayout, string> = { points: 'Points', steps: 'Steps', compare: 'Side by side', code: 'Code', number: 'One number', quote: 'One sentence' };
const PERIODS = [{ value: 0, label: 'Today' }, { value: 2, label: 'Last 3 days' }, { value: 6, label: 'This week' }];

export function Posts({ view }: { view: string }) {
  const { data: posts } = useCall('posts.list');
  const { data: settings } = useCall('settings.get');
  if (!posts || !settings) return null;
  const post = view ? posts.find((p) => p.id === Number(view)) : undefined;
  return (
    <div className="page">
      <PageHead title="LinkedIn posts" detail="Written and drawn from what you did here. You check it and post it yourself.">{post && <button type="button" onClick={() => go('posts')}><Icon name="plus" />New post</button>}</PageHead>
      {!settings.shareName && <p className="notice after-head">Add your name and headline under <a href="#/settings/apps">Connected apps</a> to sign your pictures.</p>}
      <div className="with-side">
        {post ? <Editor key={post.id} post={post} who={{ name: settings.shareName, headline: settings.shareHeadline }} /> : view ? <Empty>That post was deleted.</Empty> : <Compose />}
        <aside className="card" aria-label="Your posts">
          <h2>Your posts</h2>
          {posts.length === 0 && <Empty>Nothing yet. One short post a day is plenty.</Empty>}
          <ul className="rounds plain">{posts.map((p) => <li key={p.id}><a href={`#/posts/${p.id}`} aria-current={p === post ? 'page' : undefined}><span><span className="one-line">{p.text.split('\n')[0] || 'Empty post'}</span><small className={p.sharedOn ? 'good' : undefined}>{p.sharedOn ? `Shared ${formatDay(p.sharedOn, { day: 'numeric', month: 'short' })}` : `Draft from ${formatDay(p.day, { day: 'numeric', month: 'short' })}`}</small></span></a></li>)}</ul>
        </aside>
      </div>
    </div>
  );
}

function Compose() {
  const [wishes, setWishes] = useKept('post-wishes', '');
  const [days, setDays] = useKept('post-days', 0);
  const [picture, setPicture] = useKept<Kind>('post-picture', 'card');
  const since = addDays(localDay(), -days);
  const { data: learned } = useCall('posts.learned', since);
  const save = useAction('posts.save', (id) => arrive('posts', `posts/${id}`, 'Your post is ready under LinkedIn posts'));
  const writing = useRunning('posts.write').length > 0 || save.isPending;
  const write = useAction('posts.write', (made) => { save.mutate({ ...made, wishes }); setWishes(''); });
  const agent = useAgent();
  if (writing) return <section className="card"><Busy job="post">{agent.name} is writing your post{picture === 'none' ? '' : ' and designing its picture'}. This can take a minute.</Busy></section>;
  return (
    <form className="card fields" onSubmit={(e) => { e.preventDefault(); write.mutate({ wishes, since, picture, keep: '' }); }}>
      <label>What should it say?<textarea autoFocus value={wishes} placeholder="Explain chunk overlap with an example from my kitchen. Casual, short, end with a question." onChange={(e) => setWishes(e.target.value)} /></label>
      <p className="hint">Leave it empty and {agent.name} picks one idea from what you learned.</p>
      <div className="form-line">
        <div><span className="label">Learned</span><Choice label="Learned" value={days} options={PERIODS} onChange={setDays} /></div>
        <div><span className="label">Picture</span><Choice label="Picture" value={picture} options={PICTURES} onChange={setPicture} /></div>
      </div>
      <div className="learned">
        <span className="label">What it can draw on</span>
        {learned?.length ? <ul className="plain">{learned.slice(0, 8).map((l, i) => <li key={i}>{l.text}</li>)}{learned.length > 8 && <li className="muted">and {learned.length - 8} more</li>}</ul> : <p className="muted">Nothing is recorded for this time yet. Finish a lesson or a question first, or say above what the post is about.</p>}
      </div>
      <NeedsAgent agent={agent} />
      <div className="actions"><button type="submit" className="primary" disabled={!agent.ready || (!learned?.length && !wishes.trim())}>Write the post</button><button type="button" onClick={() => save.mutate({ text: '', wishes: '', picture: null })}>Write it myself</button><span className="muted">{agent.cost}</span></div>
    </form>
  );
}

function Editor({ post, who }: { post: Post; who: { name: string; headline: string } }) {
  const { id } = post;
  const [text, setText] = useState(post.text);
  const [picture, setPicture] = useState<PostPicture | null>(post.picture);
  const [png, setPng] = useState<string | null>(null);
  const [change, setChange] = useState('');
  const [removing, setRemoving] = useState(false);
  const { status } = useAutosave(JSON.stringify({ text, picture }), 'Your post', (data) => call('posts.save', { id, wishes: post.wishes, ...JSON.parse(data) as { text: string; picture: PostPicture | null } }));
  const write = useAction('posts.write', (made) => {
    // Saved here as well, because this page may be closed by now.
    void call('posts.save', { id, wishes: post.wishes, text: made.text, picture: made.picture ?? picture }).then(() => refresh());
    setText(made.text); if (made.picture) setPicture(made.picture); setChange(''); toast('Post rewritten');
  });
  const writing = useRunning('posts.write').length > 0;
  const share = useAction('posts.share', () => toast('Text copied and LinkedIn opened. Press Ctrl+V in the post box.'));
  const folder = useAction('posts.openFolder');
  const copy = useAction('posts.copyPicture', () => toast('Picture copied'));
  const shared = useAction('posts.shared');
  const remove = useAction('posts.remove', () => go('posts'));
  const agent = useAgent();
  const over = text.length > POST_LENGTH;
  const rewrite = (wanted: Kind, wishes: string) => write.mutate({ wishes, since: post.day, picture: wanted, keep: text });
  // What leaves the app is what is on the screen, so the last words typed are saved first.
  const saved = async (then: () => void) => { if (await saveAll()) then(); };
  const openFolder = () => void saved(() => folder.mutate({ id, picture: png }));
  return (
    <div className="post-parts">
      <div className="stack">
        <section className="card fields">
          <label>Text<textarea className="post-text" value={text} disabled={writing} onChange={(e) => setText(e.target.value)} /></label>
          <p className="facts"><span className={over ? 'late' : undefined}>{text.length} of {POST_LENGTH} characters</span><span>{status}</span></p>
          <div className="actions">
            <button type="button" className="primary" disabled={!text.trim() || over || share.isPending} onClick={() => void saved(() => share.mutate({ id, picture: png }))}>Copy and open LinkedIn</button>
            <button type="button" disabled={!text.trim()} onClick={() => void navigator.clipboard.writeText(text).then(() => toast('Text copied'))}><Icon name="copy" />Copy text</button>
            <label className="check push"><input type="checkbox" checked={post.sharedOn !== null} onChange={(e) => shared.mutate({ id, on: e.target.checked })} />I posted it</label>
          </div>
        </section>
        <section className="card">
          <h2>Ask for changes</h2>
          {writing ? <Busy job="post">{agent.name} is rewriting it.</Busy> : (
            <form className="fields" onSubmit={(e) => { e.preventDefault(); rewrite(picture ? picture.type : 'none', change); }}>
              <textarea className="short" aria-label="What to change" value={change} placeholder="Shorter, and start with the mistake I made" onChange={(e) => setChange(e.target.value)} />
              <NeedsAgent agent={agent} />
              <div className="actions"><button type="submit" disabled={!agent.ready || !change.trim()}>Rewrite</button><span className="muted">{agent.cost}</span></div>
            </form>
          )}
        </section>
        <Shots post={post} onOpen={openFolder} />
        <p><button type="button" className="quiet" onClick={() => setRemoving(true)}>Delete this post</button></p>
      </div>
      <section className="card picture" aria-label="Picture">
        <header className="section-head"><h2>Picture</h2>{picture && <button type="button" className="quiet" onClick={() => { setPicture(null); setPng(null); }}>Remove</button>}</header>
        {picture ? <>
          <Preview picture={picture} who={who} onDrawn={setPng} />
          <div className="actions"><button type="button" disabled={!png} onClick={() => png && copy.mutate(png)}><Icon name="copy" />Copy picture</button><button type="button" onClick={openFolder}><Icon name="folder" />Open folder</button></div>
          {picture.type === 'card' ? <CardFields card={picture.card} onChange={(card) => setPicture({ type: 'card', card })} /> : <p className="hint">To change the drawing, ask for it on the left.</p>}
        </> : <Empty>No picture yet. Posts with one are easier to notice.</Empty>}
        <div className="actions">
          {!picture && <button type="button" onClick={() => setPicture({ type: 'card', card: { ...EMPTY_CARD, title: text.split('\n')[0]!.slice(0, 90) || 'Your headline', items: ['First point', 'Second point'] } })}>Make a card myself</button>}
          <button type="button" disabled={!agent.ready || writing} onClick={() => rewrite('card', 'Keep the text exactly as it is. Only design a new text card for it.')}>{picture?.type === 'card' ? 'Another card' : 'Card from the text'}</button>
          <button type="button" disabled={!agent.ready || writing} onClick={() => rewrite('drawing', 'Keep the text exactly as it is. Only make a new drawing for it.')}>{picture?.type === 'drawing' ? 'Another drawing' : 'Drawing from the text'}</button>
        </div>
      </section>
      {removing && <Confirm title="Delete this post?" text="Its picture and screenshots are deleted too. What is on LinkedIn stays there." action="Delete" onConfirm={() => remove.mutate(id)} onClose={() => setRemoving(false)} />}
    </div>
  );
}

function Preview({ picture, who, onDrawn }: { picture: PostPicture; who: { name: string; headline: string }; onDrawn: (png: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState('');
  const wanted = JSON.stringify([picture, who]);
  useEffect(() => {
    let current = true;
    const [what, by] = JSON.parse(wanted) as [PostPicture, typeof who];
    paint(canvas.current!, what, by).then((png) => { if (current) { onDrawn(png); setError(''); } }, (e: Error) => { if (current) { onDrawn(null); setError(e.message); } });
    return () => { current = false; };
  }, [wanted]);
  return <>{error && <p className="notice error">{error}</p>}<canvas ref={canvas} className="art" width={CARD_SIZE[0]} height={CARD_SIZE[1]} role="img" aria-label={picture.type === 'card' ? `Card: ${picture.card.title || picture.card.big}` : 'Drawing for the post'} /></>;
}

function CardFields({ card, onChange }: { card: PostCard; onChange: (card: PostCard) => void }) {
  const set = (changes: Partial<PostCard>) => onChange({ ...card, ...changes });
  const list = (label: string, key: 'items' | 'others') => <label>{label}, one per line<textarea className="short" value={card[key].join('\n')} onChange={(e) => set({ [key]: e.target.value.split('\n').slice(0, 8).map((t) => t.slice(0, 300)) })} /></label>;
  const { layout } = card;
  return (
    <div className="fields card-fields">
      <div className="swatches" role="radiogroup" aria-label="Colours">{CARD_PALETTES.map((p) => <button key={p} type="button" role="radio" aria-checked={p === card.palette} aria-label={p} title={p} style={{ background: PALETTES[p].ground, color: PALETTES[p].accent }} onClick={() => set({ palette: p })}><i /></button>)}</div>
      <label>Layout<select value={layout} onChange={(e) => set({ layout: e.target.value as CardLayout })}>{CARD_LAYOUTS.map((l) => <option key={l} value={l}>{LAYOUTS[l]}</option>)}</select></label>
      {layout === 'number' && <label>Number<input value={card.big} maxLength={60} placeholder="3x" onChange={(e) => set({ big: e.target.value })} /></label>}
      <label>{layout === 'quote' ? 'Sentence' : 'Headline'}<textarea className="short" value={card.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} /></label>
      {(layout === 'points' || layout === 'steps') && list(LAYOUTS[layout], 'items')}
      {layout === 'compare' && <>
        <label>Left side<input value={card.leftTitle} maxLength={80} onChange={(e) => set({ leftTitle: e.target.value })} /></label>{list('Left points', 'items')}
        <label>Right side<input value={card.rightTitle} maxLength={80} onChange={(e) => set({ rightTitle: e.target.value })} /></label>{list('Right points', 'others')}
      </>}
      {layout === 'code' && <label>Code<textarea className="code" value={card.code} maxLength={2000} spellCheck={false} onChange={(e) => set({ code: e.target.value })} /></label>}
      <label>Small print (optional)<input value={card.note} maxLength={400} onChange={(e) => set({ note: e.target.value })} /></label>
    </div>
  );
}

const readFile = (file: File) => new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result as string); r.onerror = () => reject(new Error(`${file.name} could not be read.`)); r.readAsDataURL(file); });

function Shots({ post, onOpen }: { post: Post; onOpen: () => void }) {
  const add = useAction('posts.addShot');
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const take = async (files: Iterable<File>) => {
    // One after the other, because each one gets the next free name.
    for (const file of files) if (file.type.startsWith('image/')) await readFile(file).then((data) => add.mutateAsync({ id: post.id, data })).catch(() => {});
  };
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const files = [...e.clipboardData?.files ?? []]; if (files.length) { e.preventDefault(); void take(files); } };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  });
  return (
    <section className={over ? 'card shots over' : 'card shots'} aria-label="Screenshots" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files); }}>
      <header className="section-head"><h2>Screenshots</h2><span className="muted">{post.shots.length ? `${post.shots.length} of ${MAX_SHOTS}` : ''}</span><button type="button" className="push" disabled={post.shots.length >= MAX_SHOTS} onClick={() => picker.current?.click()}><Icon name="image" />Add</button></header>
      <input ref={picker} type="file" accept="image/png,image/jpeg,image/gif" multiple hidden onChange={(e) => { void take([...e.target.files ?? []]); e.target.value = ''; }} />
      {post.shots.length === 0 ? <p className="muted">Paste a screenshot with Ctrl+V, or drop pictures here.</p> : <div className="shot-grid">{post.shots.map((name) => <Shot key={name} id={post.id} name={name} />)}</div>}
      {post.shots.length > 0 && <p className="hint"><button type="button" className="link" onClick={onOpen}>Open the folder</button> and drag {post.shots.length === 1 ? 'the file' : 'the files'} into the LinkedIn box.</p>}
    </section>
  );
}

function Shot({ id, name }: { id: number; name: string }) {
  const { data } = useCall('posts.shot', { id, name });
  const remove = useAction('posts.removeShot');
  return <figure>{data && <img src={data} alt={name} />}<button type="button" className="icon-button" aria-label={`Remove ${name}`} onClick={() => remove.mutate({ id, name })}><Icon name="close" size={14} /></button></figure>;
}
