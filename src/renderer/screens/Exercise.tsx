import { Markdown } from '../components/Markdown.tsx';
import { content, duration, toast, useAction, useCall } from '../lib.ts';

export function Exercise({ id }: { id: string }) {
  const { data, error } = useCall('exercises.view', id);
  const open = useAction('exercises.open', ({ editor, dir }) => toast(editor ? `Opened in ${editor}: ${dir}` : `No editor found, so the folder was opened: ${dir}`));
  if (error) return <div className="page"><h1>Not found</h1><p>{error.message}</p></div>;
  if (!data) return null;
  const lesson = content().lessons.get(data.lesson);
  return (
    <div className="page exercise">
      <header className="page-head">
        <h1>{data.title}</h1>
        <p className="muted">{data.difficulty}, {duration(data.minutes)}{lesson && <>, from <a href={`#/lesson/${lesson.id}`}>{lesson.title}</a></>}</p>
        <div className="actions"><button type="button" className="primary" onClick={() => open.mutate(id)}>Open in editor</button>{data.passed && <span className="good">Solved</span>}</div>
        <p className="hint">Write your code in <code>submission.py</code>, then run <code>python check.py</code> in the same folder. Cobalt notices when every check passes. This needs Python with NumPy.</p>
      </header>
      <Markdown text={data.problem} />
      <details><summary>Hints</summary><Markdown text={data.hints} /></details>
      <details><summary>Solution</summary><Markdown text={`\`\`\`python\n${data.solution}\n\`\`\`\n\n${data.notes}`} /></details>
    </div>
  );
}
