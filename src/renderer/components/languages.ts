import { javascriptLanguage, jsxLanguage, tsxLanguage, typescriptLanguage } from '@codemirror/lang-javascript';
import { LanguageDescription, LanguageSupport, StreamLanguage, type StreamParser } from '@codemirror/language';

const made = (name: string, alias: string[], load: () => Promise<LanguageSupport>) => LanguageDescription.of({ name, alias, load });
const stream = <T>(parser: StreamParser<T>) => new LanguageSupport(StreamLanguage.define(parser));
const here = (name: string, alias: string[], language: LanguageSupport['language']) => LanguageDescription.of({ name, alias, support: new LanguageSupport(language) });

/** The languages that code in a note is coloured in. Each is fetched when a note first has some. */
export const LANGUAGES: readonly LanguageDescription[] = [
  made('Python', ['py', 'python3', 'ipython'], async () => new LanguageSupport((await import('@codemirror/lang-python')).pythonLanguage)),
  here('JavaScript', ['js', 'node', 'mjs'], javascriptLanguage), here('JSX', [], jsxLanguage),
  here('TypeScript', ['ts'], typescriptLanguage), here('TSX', [], tsxLanguage),
  made('SQL', ['postgres', 'postgresql', 'mysql', 'sqlite'], async () => (await import('@codemirror/lang-sql')).sql()),
  made('JSON', ['jsonc', 'json5'], async () => (await import('@codemirror/lang-json')).json()),
  made('YAML', ['yml'], async () => (await import('@codemirror/lang-yaml')).yaml()),
  made('HTML', ['xml', 'svg'], async () => new LanguageSupport((await import('@codemirror/lang-html')).htmlLanguage)),
  made('CSS', [], async () => new LanguageSupport((await import('@codemirror/lang-css')).cssLanguage)),
  made('C++', ['cpp', 'c', 'cc', 'h', 'hpp', 'cuda'], async () => (await import('@codemirror/lang-cpp')).cpp()),
  made('Java', [], async () => (await import('@codemirror/lang-java')).java()),
  made('Rust', ['rs'], async () => (await import('@codemirror/lang-rust')).rust()),
  made('Go', ['golang'], async () => (await import('@codemirror/lang-go')).go()),
  made('Bash', ['sh', 'shell', 'zsh', 'console', 'shellscript'], async () => stream((await import('@codemirror/legacy-modes/mode/shell')).shell)),
  made('PowerShell', ['ps1', 'pwsh'], async () => stream((await import('@codemirror/legacy-modes/mode/powershell')).powerShell)),
  made('Dockerfile', ['docker'], async () => stream((await import('@codemirror/legacy-modes/mode/dockerfile')).dockerFile)),
  made('TOML', ['ini'], async () => stream((await import('@codemirror/legacy-modes/mode/toml')).toml)),
];

/** The name to show above a block. */
export const languageName = (info: string) => LanguageDescription.matchLanguageName(LANGUAGES, info, false)?.name ?? (info || 'Code');
