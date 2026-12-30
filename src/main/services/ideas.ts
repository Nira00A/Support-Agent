import type { HackathonIdea } from '../../shared/types.ts';

const SHARED_WORDS = 0.5;
const SHARED_TITLE = 0.6;
/** Words that say nothing about what an idea is for. */
const COMMON = new Set(('a an and are as at be but by can for from has have how in into is it its of on or that the their them then they this to what when which who will with your you not no so than more most each every all any one two before after while without within across over '
  + 'ai app tool agent assistant system platform project model llm user use using used help make give let show turn tell find need get take work build data real time person people judge demo win prize hackathon small simple live day new problem').split(' '));

const words = (text: string) => new Set((text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).map((w) => w.replace(/(?:ations?|ing|ers?|ies|es|ed|s|y|e)$/, '')).filter((w) => w.length > 2 && !COMMON.has(w)));
const common = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;

/** Two ideas are the same when most of what one says is also in the other, or when their names are nearly equal. */
export function sameIdea(a: HackathonIdea, b: HackathonIdea): boolean {
  const [titleA, titleB] = [words(a.title), words(b.title)];
  const shared = common(titleA, titleB);
  if (shared > 0 && shared / (titleA.size + titleB.size - shared) >= SHARED_TITLE) return true;
  const [allA, allB] = [a, b].map((i) => words(`${i.title} ${i.pitch} ${i.who ?? ''} ${i.method ?? ''}`)) as [Set<string>, Set<string>];
  return common(allA, allB) / Math.max(1, Math.min(allA.size, allB.size)) >= SHARED_WORDS;
}

/** Left alone, Claude returns to the same few subjects. Each call gets some of these as other places to start. */
const FIELDS = ['farming', 'fishing', 'elder care', 'public transport', 'road repair', 'water supply', 'waste sorting', 'small shops', 'street food', 'factories', 'construction sites', 'warehouses', 'shipping', 'airports', 'courts and legal aid', 'tenants and landlords', 'insurance claims', 'taxes', 'personal budgets', 'fraud', 'hiring', 'trade unions', 'schools', 'exam boards', 'libraries', 'museums', 'music practice', 'film editing', 'game design', 'amateur sport', 'mountain rescue', 'fire services', 'nursing', 'physiotherapy', 'sleep', 'allergies', 'sign language', 'low vision', 'dementia', 'new parents', 'migrants', 'small languages', 'journalism', 'elections', 'local councils', 'charities', 'wildlife', 'energy bills', 'solar panels', 'open source maintainers', 'on-call engineers', 'database upgrades', 'hardware repair', 'second-hand goods', 'weddings', 'cooking', 'tailoring', 'maps and hiking', 'astronomy', 'chemistry labs'];
const METHODS = ['a small model that runs on the device', 'reading photos or scans', 'speech in and out', 'several agents that check each other', 'a knowledge graph', 'search over a private archive', 'time series', 'anomaly detection', 'a simulation the model acts in', 'fine-tuning on a tiny data set', 'turning text into a checked program', 'comparing two documents', 'planning with hard limits', 'active learning, where people answer only the unsure cases', 'ranking', 'video', 'maps and satellite images', 'sensor data', 'a browser agent', 'synthetic data', 'code analysis', 'a model that explains another model', 'a game with a hidden rule', 'an evaluation tool'];

const some = (list: readonly string[], n: number) => [...list].map((x) => ({ x, at: Math.random() })).sort((a, b) => a.at - b.at).slice(0, n).map(({ x }) => x);
export const startingPoints = () => ({ fields: some(FIELDS, 8), methods: some(METHODS, 6) });
