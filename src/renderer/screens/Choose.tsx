import { PageHead } from '../components/ui.tsx';
import { swap } from '../lib.ts';
import { usePane, useSplit } from '../panes.ts';
import { goesWith, PAGES, titleOf } from '../sections.ts';

/** An empty screen. It suggests what goes well with the pages that are open beside it. */
export function Choose() {
  const { id } = usePane();
  const { panes } = useSplit();
  const open = panes.filter((p) => p.id !== id).map((p) => p.path);
  const good = goesWith(open);
  const rest = PAGES.filter((p) => !good.some((g) => g.path === p.path) && !open.includes(p.path));
  const link = (path: string) => ({ href: `#/${path}`, onClick: (e: React.MouseEvent) => { e.preventDefault(); swap(path); } });
  return (
    <div className="page choose">
      <PageHead title="What goes here?" />
      {good.length > 0 && (
        <section>
          <h2>Goes well with {open.length === 1 ? titleOf(open[0]!) : 'what is open'}</h2>
          <div className="good-picks">{good.map((p) => <a key={p.path} aria-label={p.label} {...link(p.path)}><b>{p.label}</b><small>{p.about}</small></a>)}</div>
        </section>
      )}
      <section><h2>Every page</h2><div className="chips">{rest.map((p) => <a key={p.path} className="chip" title={p.about} {...link(p.path)}>{p.label}</a>)}</div></section>
    </div>
  );
}
