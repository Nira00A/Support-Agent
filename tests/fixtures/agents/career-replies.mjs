// What a stand-in agent answers to the requests of the interview, job and sharing screens. The shape asked for says which one it is.
const grade = (prompt) => prompt.match(/by these names: ([^\n]+?)\. In "why"/)[1].split('; ').map((area, i) => ({ area, score: i === 0 ? 5 : 4, why: 'You named the trade-off and gave a number.' }));
const gaps = [{ title: 'Freshness of the index', detail: 'Say how a changed document reaches the index, and how long that takes.', topic: 'rag' }];
const card = { layout: 'compare', palette: 'cobalt', title: 'Chunk size is a trade-off', items: ['Precise hits', 'Lost context'], leftTitle: 'Small chunks', rightTitle: 'Large chunks', others: ['Full context', 'Diluted meaning'], code: '', big: '', note: 'Measured on 50 questions' };
const text = 'I spent an hour on chunk size and changed my mind.\n\nSmall chunks find the right line. Large ones explain it. Measure before you choose.\n\n#RAG #AIEngineering';

export function careerReply(schema, prompt) {
  const has = (key) => Object.hasOwn(schema.properties, key);
  if (has('reply')) { const done = /Set "done" to true/.test(prompt); return { reply: done ? 'Good, that covers it.' : 'How would you measure that?', done }; }
  if (has('areas')) return { areas: grade(prompt), summary: 'You were clear and used numbers.', good: ['You started with the user.'], gaps, next: 'Practise explaining how an index stays fresh.', ...(has('questions') ? { questions: ['Why did you pick this structure?'] } : {}) };
  if (has('brief')) return { title: 'Rank support tickets', brief: 'Build a script that ranks tickets by urgency.', answer: 'A strong solution measures itself on labelled tickets.', minutes: 60 };
  if (has('recall')) return { idea: 'Look it up, then answer.', points: ['Chunk, embed, search, answer.', 'Measure recall before blaming the model.'], terms: [{ term: 'Recall at 5', meaning: 'How often the right piece is among the first five.' }], traps: ['Blaming the model for a search that missed.'], example: '', recall: [{ question: 'What do you check first?', answer: 'Whether the right piece was found.' }] };
  if (has('rounds')) return {
    summary: 'They want someone who ships and measures.', rounds: [{ title: 'Recruiter call', why: 'The description names it.', prepare: 'Two sentences about you.', stated: true }, { title: 'System design', why: 'Usual for this level.', prepare: 'One round here.', stated: false }],
    topics: [{ topic: 'rag', why: 'They name retrieval.' }, { topic: 'made-up', why: 'Not a topic.' }],
    days: Array.from({ length: 20 }, (_, i) => ({ title: `Day ${i + 1}`, tasks: [{ text: 'Read the lesson', kind: 'lesson', lesson: 1, topic: '' }, { text: 'Read one that is not there', kind: 'lesson', lesson: 9999, topic: '' }, { text: 'Mock interview about retrieval', kind: 'mock', lesson: 0, topic: 'rag' }] })), ask: ['How do you measure quality?'],
  };
  if (has('requirements')) return { title: 'AI Engineer at Acme', summary: 'Worth applying.', requirements: [{ need: 'Python in production', must: true, met: 'yes', proof: 'Built a search service in Python.', topic: '' }, { need: 'Kubernetes', must: false, met: 'no', proof: 'Nothing about it.', topic: 'production-mlops' }], rewrites: [{ before: 'Built a search service.', after: 'Built a search service that answers [number] requests a day.', why: 'A number shows scale.' }] };
  if (has('svg')) return { text, svg: '<svg viewBox="0 0 1200 1200"><rect width="1200" height="1200" fill="#101c3a"/><circle cx="600" cy="600" r="300" fill="#5b9dff"/></svg>' };
  if (has('text')) return { text, ...(has('card') ? { card } : {}) };
  return null;
}
