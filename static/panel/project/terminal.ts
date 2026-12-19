export type Repo = {
  branch: string; head: string; files: string[]; changes: string[]; log: string;
  read: (path: string) => Promise<string>; diff: (path: string) => Promise<string>;
};
export type Result = { cwd: string; output: string; error?: boolean };

export const MAX_OUTPUT = 20000;
const MAX_HEAD = 1000;
const OPERATORS = new Set(['|', '&', ';', '>', '<']);

const HELP = [
  'Commands inside this project:',
  '  help                 show this list',
  '  pwd                  print the current folder',
  '  ls [dir]             list a folder',
  '  cd [dir]             change folder (no argument returns to the root)',
  '  cat <file>           print a file',
  '  head [-n N] <file>   print the first N lines (default 10)',
  '  wc <file>            count lines, words and characters',
  '  grep <term> <file>   show lines containing the literal term',
  '  git status | log | branch | diff [file]',
  'Quote terms with spaces: grep "two words" notes.md',
].join('\n');

class Failure extends Error {}
const fail = (message: string): never => { throw new Failure(message); };

export function cap(text: string): string {
  if (text.length <= MAX_OUTPUT) return text;
  return `${text.slice(0, MAX_OUTPUT)}\n… output truncated at ${MAX_OUTPUT} characters`;
}

export function tokenize(command: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote = '';
  let started = false;
  for (const char of command) {
    if (quote) { if (char === quote) quote = ''; else current += char; }
    else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started) tokens.push(current);
      current = '';
      started = false;
    } else if (OPERATORS.has(char)) {
      fail('Pipes, redirects and command chains are not supported.');
    } else {
      current += char;
      started = true;
    }
  }
  if (quote) fail('Unclosed quote.');
  if (started) tokens.push(current);
  return tokens;
}

function directories(files: string[]): Set<string> {
  const dirs = new Set<string>(['']);
  for (const file of files) {
    const parts = file.split('/');
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
  }
  return dirs;
}

/** Resolves a path against cwd without ever leaving the project root. */
export function resolve(cwd: string, path: string, name = 'path'): string {
  const parts = path.startsWith('/') ? [] : cwd.split('/').filter(Boolean);
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (!parts.length) fail(`${name}: ${path}: outside the project`);
      parts.pop();
    } else parts.push(part);
  }
  return parts.join('/');
}

class Project {
  readonly files: Set<string>;
  readonly dirs: Set<string>;
  readonly repo: Repo;
  constructor(repo: Repo) {
    this.repo = repo;
    this.files = new Set(repo.files);
    this.dirs = directories(repo.files);
  }
  dir(cwd: string, arg = '', name = 'cd'): string {
    const path = resolve(cwd, arg, name);
    if (this.dirs.has(path)) return path;
    return fail(this.files.has(path) ? `${name}: ${arg}: not a folder` : `${name}: ${arg}: no such folder`);
  }
  file(cwd: string, arg: string | undefined, name: string): string {
    if (!arg) return fail(`${name}: missing file. Try: ${name} <file>`);
    const path = resolve(cwd, arg, name);
    if (this.files.has(path)) return path;
    return fail(this.dirs.has(path) ? `${name}: ${arg}: is a folder` : `${name}: ${arg}: no such file`);
  }
  safeDir(cwd: string): string { try { return this.dir('', cwd); } catch { return ''; } }
  async read(path: string, name: string): Promise<string> {
    try { return await this.repo.read(path); } catch { return fail(`${name}: could not read ${path}`); }
  }
  list(dir: string): string {
    const prefix = dir ? `${dir}/` : '';
    const children = (set: Set<string>) => [...set]
      .filter(p => p.startsWith(prefix) && p.length > prefix.length && !p.slice(prefix.length).includes('/'))
      .map(p => p.slice(prefix.length)).sort();
    return [...children(this.dirs).map(d => `${d}/`), ...children(this.files)].join('\n');
  }
}

const lines = (text: string) => text.replace(/\n$/, '').split('\n');

async function git(args: string[], cwd: string, project: Project): Promise<string> {
  const { repo } = project;
  const [sub, target, extra] = args;
  if (extra !== undefined) fail(`git ${sub}: too many arguments`);
  if (sub === 'branch') return `* ${repo.branch}`;
  if (sub === 'log') return repo.log || 'No commits yet.';
  if (sub === 'status') {
    const head = `On branch ${repo.branch} at ${repo.head.slice(0, 7)}`;
    if (!repo.changes.length) return `${head}\nNothing changed.`;
    return `${head}\nChanged files:\n${repo.changes.map(c => `  modified: ${c}`).join('\n')}`;
  }
  if (sub === 'diff') {
    if (target === undefined) return repo.changes.length ? repo.changes.join('\n') : 'No changes.';
    const path = project.file(cwd, target, 'git diff');
    if (!repo.changes.includes(path)) return `No changes in ${path}.`;
    try { return await repo.diff(path); } catch { return fail(`git diff: could not compare ${path}`); }
  }
  return fail(sub ? `git ${sub}: not supported. Try git status, log, diff or branch.` : 'git: missing subcommand. Try git status.');
}

async function run(tokens: string[], cwd: string, project: Project): Promise<Result> {
  const [name, ...args] = tokens;
  const only = (count: number) => { if (args.length > count) fail(`${name}: too many arguments`); };
  const done = (output: string): Result => ({ cwd, output });
  switch (name) {
    case 'help': return done(HELP);
    case 'pwd': only(0); return done(`/${cwd}`);
    case 'ls': only(1); return done(project.list(project.dir(cwd, args[0], 'ls')) || '(empty)');
    case 'cd': only(1); return { cwd: project.dir(cwd, args[0] ?? '/'), output: '' };
    case 'cat': only(1); return done(await project.read(project.file(cwd, args[0], name), name));
    case 'head': {
      const flag = args[0] === '-n' ? args.splice(0, 2)[1] ?? '' : /^-n/.test(args[0] ?? '') ? args.splice(0, 1)[0].slice(2) : '10';
      if (!/^\d+$/.test(flag) || Number(flag) < 1) fail('head: -n needs a positive whole number');
      only(1);
      const text = await project.read(project.file(cwd, args[0], name), name);
      return done(lines(text).slice(0, Math.min(Number(flag), MAX_HEAD)).join('\n'));
    }
    case 'wc': {
      only(1);
      const path = project.file(cwd, args[0], name);
      const text = await project.read(path, name);
      const words = text.split(/\s+/).filter(Boolean).length;
      return done(`${text ? lines(text).length : 0} lines  ${words} words  ${text.length} characters  ${path}`);
    }
    case 'grep': {
      if (args.length !== 2) fail('grep: usage is grep <term> <file>');
      if (!args[0]) fail('grep: the term is empty');
      const path = project.file(cwd, args[1], name);
      const hits = lines(await project.read(path, name))
        .map((line, i) => [i + 1, line] as const).filter(([, line]) => line.includes(args[0]));
      return done(hits.length ? hits.map(([n, line]) => `${n}: ${line}`).join('\n') : `No lines contain "${args[0]}" in ${path}.`);
    }
    case 'git': return done(await git(args, cwd, project));
    default: return fail(`${name}: unknown command. Type help for the list.`);
  }
}

export async function execute(command: string, cwd: string, repo: Repo): Promise<Result> {
  const project = new Project(repo);
  const base = project.safeDir(cwd);
  try {
    const tokens = tokenize(command.trim());
    if (!tokens.length) return { cwd: base, output: '' };
    const result = await run(tokens, base, project);
    return { ...result, output: cap(result.output) };
  } catch (error) {
    if (error instanceof Failure) return { cwd: base, output: error.message, error: true };
    throw error;
  }
}
