import { Markdown } from '../components/LazyMarkdown.tsx';
import { Icon } from '../components/marks.tsx';
import { NotePanel } from '../components/NotePanel.tsx';
import { PageHead, Pill, StarButton } from '../components/ui.tsx';
import { content, duration, toast, useAction, useCall } from '../lib.ts';

export function Exercise({ id }: { id: string }) {
  const { data, error } = useCall('exercises.view', id);
  const open = useAction('exercises.open', ({ editor, dir }) => toast(editor ? `Opened in ${editor}: ${dir}` : `No editor found, so the folder was opened: ${dir}`));
  if (error) return <div className="page"><PageHead title="Not found" back="practice/exercises" detail={error.message} /></div>;
  if (!data) return null;
  const lesson = content().lessons.get(data.lesson);
  return (
    <div className="page exercise">
      <PageHead title={data.title} back="practice/exercises"><StarButton kind="exercise" id={id} /><button type="button" className="primary" onClick={() => open.mutate(id)}>Open in editor</button></PageHead>
      <div className="with-note"><div className="stack">
      <p className="facts"><Pill level={data.difficulty as 'easy'} /><span>{duration(data.minutes)}</span>{lesson && <span>From <a href={`#/lesson/${lesson.id}`}>{lesson.title}</a></span>}{data.passed && <span className="good"><Icon name="check" size={14} />Solved</span>}</p>
      <p className="hint">Write your code in <code>submission.py</code>, then run <code>python check.py</code> in the same folder. Cobalt notices when every check passes. This needs Python with NumPy.</p>
      <Markdown text={data.problem} />
      <details><summary>Hints</summary><Markdown text={data.hints} /></details>
      <details><summary>Solution</summary><Markdown text={`\`\`\`python\n${data.solution}\n\`\`\`\n\n${data.notes}`} /></details>
      </div><NotePanel item={`exercise/${id}`} title={data.title} /></div>
    </div>
  );
}
