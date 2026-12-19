import { describe, expect, it } from 'vitest';
import { MAX_OUTPUT, execute, resolve, tokenize, type Repo } from './terminal';

const contents: Record<string, string> = {
  'README.md': '# Sample\n\nA small project.\n',
  'src/core/evaluate.ts': 'export const a = 1;\nexport const b = "two words";\n// a|b literal\n',
  'src/core/tools.ts': Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n'),
  'src/store/index.ts': 'export {};\n',
  'plugins/draft.json': '{ "name": "Draft" }\n',
};

function repo(overrides: Partial<Repo> = {}): Repo {
  return {
    branch: 'main',
    head: '9d7ca88f00',
    files: Object.keys(contents),
    changes: ['src/core/evaluate.ts', 'plugins/draft.json'],
    log: '9d7ca88 Add modes\n79488b4 Build resolvers',
    read: async path => contents[path] ?? Promise.reject(new Error('missing')),
    diff: async path => `--- a/${path}\n+++ b/${path}\n+edited`,
    ...overrides,
  };
}

const run = (command: string, cwd = '', r = repo()) => execute(command, cwd, r);

describe('navigation', () => {
  it('prints the folder and lists folders before files', async () => {
    expect(await run('pwd', 'src/core')).toEqual({ cwd: 'src/core', output: '/src/core' });
    expect((await run('ls')).output).toBe('plugins/\nsrc/\nREADME.md');
    expect((await run('ls core', 'src')).output).toBe('evaluate.ts\ntools.ts');
  });

  it('changes folder with relative, parent and root paths', async () => {
    expect((await run('cd src/core')).cwd).toBe('src/core');
    expect((await run('cd ../store', 'src/core')).cwd).toBe('src/store');
    expect((await run('cd /plugins', 'src/core')).cwd).toBe('plugins');
    expect((await run('cd', 'src/core')).cwd).toBe('');
    expect((await run('cd ./core/', 'src')).cwd).toBe('src/core');
  });

  it('refuses to leave the project root and keeps the folder', async () => {
    expect(await run('cd ..')).toEqual({ cwd: '', output: 'cd: ..: outside the project', error: true });
    const escape = await run('cat ../../../etc/passwd', 'src/core');
    expect(escape).toMatchObject({ cwd: 'src/core', error: true });
    expect(escape.output).toContain('outside the project');
    expect(() => resolve('src', '../../x')).toThrow();
    expect(resolve('src/core', '../store/../core/./tools.ts')).toBe('src/core/tools.ts');
  });

  it('accepts only tracked files and their folders', async () => {
    expect(await run('cd nowhere')).toMatchObject({ error: true, output: 'cd: nowhere: no such folder' });
    expect(await run('cd README.md')).toMatchObject({ error: true, output: 'cd: README.md: not a folder' });
    expect(await run('cat src')).toMatchObject({ error: true, output: 'cat: src: is a folder' });
    expect(await run('cat .env')).toMatchObject({ error: true, output: 'cat: .env: no such file' });
    expect(await run('ls', '../outside')).toEqual({ cwd: '', output: 'plugins/\nsrc/\nREADME.md' });
  });
});

describe('reading files', () => {
  it('prints, heads and counts a file', async () => {
    expect((await run('cat ../README.md', 'src')).output).toBe(contents['README.md']);
    expect((await run('head core/tools.ts', 'src')).output.split('\n')).toHaveLength(10);
    expect((await run('head -n 3 src/core/tools.ts')).output).toBe('line 1\nline 2\nline 3');
    expect((await run('head -n2 src/core/tools.ts')).output).toBe('line 1\nline 2');
    expect((await run('wc README.md')).output).toBe('3 lines  5 words  27 characters  README.md');
  });

  it('rejects a bad line count or missing file', async () => {
    expect(await run('head -n 0 README.md')).toMatchObject({ error: true, output: 'head: -n needs a positive whole number' });
    expect(await run('head -n README.md')).toMatchObject({ error: true });
    expect(await run('cat')).toMatchObject({ error: true, output: 'cat: missing file. Try: cat <file>' });
    expect(await run('cat a b')).toMatchObject({ error: true, output: 'cat: too many arguments' });
  });

  it('searches literal quoted terms with line numbers', async () => {
    expect((await run('grep "two words" src/core/evaluate.ts')).output).toBe('2: export const b = "two words";');
    expect((await run("grep 'a|b' evaluate.ts", 'src/core')).output).toBe('3: // a|b literal');
    expect((await run('grep .* src/core/evaluate.ts')).output).toBe('No lines contain ".*" in src/core/evaluate.ts.');
    expect(await run('grep x')).toMatchObject({ error: true, output: 'grep: usage is grep <term> <file>' });
  });

  it('reports a failed read briefly', async () => {
    const broken = repo({ read: () => Promise.reject(new Error('secret detail')) });
    expect(await run('cat README.md', '', broken)).toMatchObject({ error: true, output: 'cat: could not read README.md' });
  });

  it('caps long output', async () => {
    const big = repo({ read: async () => 'x'.repeat(MAX_OUTPUT * 2) });
    const result = await run('cat README.md', '', big);
    expect(result.output.length).toBeLessThan(MAX_OUTPUT + 100);
    expect(result.output).toMatch(/output truncated/);
  });
});

describe('git', () => {
  it('shows branch, status and log', async () => {
    expect((await run('git branch')).output).toBe('* main');
    expect((await run('git status')).output).toBe(
      'On branch main at 9d7ca88\nChanged files:\n  modified: src/core/evaluate.ts\n  modified: plugins/draft.json');
    expect((await run('git status', '', repo({ changes: [] }))).output).toBe('On branch main at 9d7ca88\nNothing changed.');
    expect((await run('git log')).output).toBe('9d7ca88 Add modes\n79488b4 Build resolvers');
  });

  it('lists changed files or diffs one relative file', async () => {
    expect((await run('git diff')).output).toBe('src/core/evaluate.ts\nplugins/draft.json');
    expect((await run('git diff evaluate.ts', 'src/core')).output).toContain('+++ b/src/core/evaluate.ts');
    expect((await run('git diff tools.ts', 'src/core')).output).toBe('No changes in src/core/tools.ts.');
    expect(await run('git diff ../../../x', 'src')).toMatchObject({ error: true });
  });

  it('refuses unsupported subcommands', async () => {
    expect(await run('git push')).toMatchObject({ error: true, output: 'git push: not supported. Try git status, log, diff or branch.' });
    expect(await run('git')).toMatchObject({ error: true });
  });
});

describe('input handling', () => {
  it('ignores blank input and explains unknown commands', async () => {
    expect(await run('   ', 'src')).toEqual({ cwd: 'src', output: '' });
    expect(await run('rm -rf src')).toMatchObject({ error: true, output: 'rm: unknown command. Type help for the list.' });
    expect((await run('help')).output).toContain('git status');
  });

  it('refuses shell operators and unclosed quotes', async () => {
    for (const command of ['ls | cat', 'cat README.md > out', 'ls; pwd', 'ls && pwd', 'ls|cat'])
      expect(await run(command)).toMatchObject({ error: true, output: 'Pipes, redirects and command chains are not supported.' });
    expect(await run('grep "open README.md')).toMatchObject({ error: true, output: 'Unclosed quote.' });
    expect(tokenize(`grep "" 'a b' c`)).toEqual(['grep', '', 'a b', 'c']);
  });
});
