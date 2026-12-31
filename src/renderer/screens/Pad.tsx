import { NoteBody } from '../components/NotePanel.tsx';
import { routeOf, useCall } from '../lib.ts';
import { useSplit } from '../panes.ts';
import { readPad } from '../sections.ts';

/** The note of a lesson, question or video on a screen of its own, beside its page or anything else. */
export function Pad({ id }: { id: string }) {
  const { item, title } = readPad(id);
  const { data, isFetched } = useCall('notes.forItem', item);
  const { panes } = useSplit();
  if (!isFetched) return null;
  const away = !item.startsWith('video/') && !panes.some((p) => p.path === routeOf(item));
  return (
    <aside className="terminal" aria-label="Your note">
      <NoteBody key={item} note={data ?? null} item={item} title={title} tools={away && <a className="quiet-link" href={`#/${routeOf(item)}`}>Open its page</a>} />
    </aside>
  );
}
