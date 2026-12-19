import { describe, expect, it, vi } from 'vitest';
import { createStore, memoryStorage } from '../store';
import { createHandlers } from '../resolvers/handlers';
import { createCodeActions } from './code';

const A = '712020:aaaa-1111';
const B = '712020:bbbb-2222';
const principal = (accountId: string) => ({ principal: { accountId } });
const code = (value: string) => expect.objectContaining({ code: value });
const THEME = ':root { --bg: #111; }';
const TIMER = 'export default function Timer() { return null; }';

function setup() {
  const store = createStore(memoryStorage());
  return { store, actions: createCodeActions({ store }) };
}

describe('app code actions', () => {
  it('preserves literal line breaks inside JSON file edits without relaxing source validation', async () => {
    const { actions, store } = setup();
    const path = 'tools/Note.tsx';
    const note = 'export default () => {\r\n\tconst label = "Say \\"hi\\"";\n\n return <p>{label}</p>\n}';
    const write = (text: string) => actions.writeAppCode({
      baseRevision:0, edits: JSON.stringify({[path]:text}, null, 2).replaceAll('\\n','\n').replaceAll('\\r','\r').replaceAll('\\t','\t'),
    }, principal(A));
    await expect(write(note + '\nfetch("/")')).rejects.toThrow(/Browser APIs/);
    expect(await write(note)).toMatchObject({revision:1});
    expect((await store.current(A)).workspace.code?.[path]).toBe(note);
  });

  it('quotes only bare CSS variables at parser errors before validating the entire edit', async () => {
    const { actions, store } = setup();
    const path = 'tools/Choices.tsx';
    const source = `export default ({active}) => <button title="var(--text)"
      style={{background: active ? var(--hover) : var(--wash)}}>Choose</button>`;
    const save = (text: string, baseRevision: number) => actions.writeAppCode({
      edits: JSON.stringify({[path]:text}), baseRevision,
    }, principal(A));
    expect(await save(source, 0)).toMatchObject({changed:true, revision:1});
    const updated = source.replace('var(--hover) : var(--wash)', "'var(--hover)' : 'var(--wash)'");
    expect((await store.current(A)).workspace.code?.[path]).toBe(updated);
    expect(await save(source, 1)).toMatchObject({changed:false});
    for (const invalid of [source + ' }', source + '; fetch("/")', source.replace('var(--hover)', 'var(--hover, red)')])
      await expect(save(invalid, 1)).rejects.toEqual(code('invalid-input'));
    expect((await store.current(A)).revision).toBe(1);
    expect((await store.current(B)).workspace.code).toBeUndefined();
  });

  it('installs a working owner chart for the principal, preserving personal edits on repeat', async () => {
    const { actions, store } = setup();
    const add = (side: string, baseRevision: number) => actions.buildOwnerChart({ side, baseRevision, accountId: B }, principal(A));
    await expect(add('ambiguous', 0)).rejects.toEqual(code('invalid-input'));
    await expect(actions.buildOwnerChart({side:'waiting',baseRevision:0}, {})).rejects.toEqual(code('unauthenticated'));
    const path = 'tools/WaitingOwners.tsx';
    expect(await add('waiting', 0)).toMatchObject({revision:1, changed:true, files:[path]});
    expect((await store.current(B)).workspace.code).toBeUndefined();
    await expect(add('blockers', 0)).rejects.toEqual(code('stale-revision'));
    expect(await add('waiting', 1)).toMatchObject({revision:1, changed:false});
    await actions.writeAppCode({edits:{[path]: TIMER},baseRevision:1}, principal(A));
    expect(await add('waiting', 2)).toMatchObject({changed:false});
    expect((await store.current(A)).workspace.code?.[path]).toBe(TIMER);
    expect(await add('blockers', 2)).toMatchObject({files:['tools/BlockerOwners.tsx']});
    expect((await store.undo(A, 3)).workspace.code).toEqual({[path]: TIMER});
  });

  it('reads the catalog and one current file with the revision', async () => {
    const { actions } = setup();
    expect(await actions.readAppCode({}, principal(A))).toEqual({
      revision: 0,
      result: expect.objectContaining({ files: expect.arrayContaining(['App.tsx', 'theme.css']), overridden: [], guide: expect.stringContaining('useState') }),
    });
    expect(await actions.readAppCode({ path: 'theme.css', orgId: 'x' }, principal(A))).toMatchObject({
      result: { path: 'theme.css', contents: expect.stringContaining('--paper') },
    });
    await expect(actions.readAppCode({ path: '../secret' }, principal(A))).rejects.toEqual(code('invalid-input'));
  });

  it('writes several files from one JSON string, ignores Forge metadata and undoes', async () => {
    const { actions, store } = setup();
    const edits = JSON.stringify({ 'theme.css': THEME, 'tools/Timer.tsx': TIMER });
    const written = await actions.writeAppCode({ edits, baseRevision: '0', orgId: 'org', context: {} }, principal(A));
    expect(written).toMatchObject({ revision: 1, previousRevision: 0, changed: true, files: ['theme.css', 'tools/Timer.tsx'] });
    expect((await store.current(A)).workspace.code).toEqual({ 'theme.css': THEME, 'tools/Timer.tsx': TIMER });

    const again = await actions.writeAppCode({ edits: { 'theme.css': THEME }, baseRevision: 1 }, principal(A));
    expect(again).toMatchObject({ revision: 1, changed: false });

    const reset = await actions.writeAppCode({ edits: '{"theme.css":null,"tools/Timer.tsx":null}', baseRevision: 1 }, principal(A));
    expect(reset).toMatchObject({ revision: 2, files: [] });
    expect((await store.current(A)).workspace).not.toHaveProperty('code');
    expect((await store.undo(A, 2)).workspace.code).toHaveProperty('theme.css', THEME);
  });

  it('returns correctable reasons for malformed and rejected edits without saving', async () => {
    const { actions, store } = setup();
    const bad = (edits: unknown) => actions.writeAppCode({ edits, baseRevision: 0 }, principal(A));
    await expect(bad('{not json')).rejects.toThrow(/JSON object.*read-app-code/);
    await expect(bad('{}')).rejects.toEqual(code('invalid-input'));
    await expect(bad({ 'App.tsx': 'export default () => fetch(x)' })).rejects.toThrow(/Browser APIs.*read-app-code/);
    await expect(bad({ 'server.ts': 'x' })).rejects.toThrow(/Choose an existing file/);
    expect((await store.current(A)).revision).toBe(0);
  });

  it('uses only the principal, keeps accounts isolated and refuses stale revisions', async () => {
    const { actions, store } = setup();
    await expect(actions.readAppCode({}, {})).rejects.toEqual(code('unauthenticated'));
    await actions.writeAppCode({ edits: { 'theme.css': THEME }, baseRevision: 0, accountId: B }, principal(A));
    expect((await store.current(B)).workspace).not.toHaveProperty('code');
    await expect(
      actions.writeAppCode({ edits: { 'theme.css': ':root{}' }, baseRevision: 0 }, principal(A)),
    ).rejects.toEqual(code('stale-revision'));
  });

  it('rejects invalid code stored at the workspace boundary', async () => {
    const { store } = setup();
    const base = (await store.current(A)).workspace;
    await expect(store.commit(A, { ...base, code: { 'App.tsx': '' } }, 0)).rejects.toEqual(code('invalid-workspace'));
  });
});

describe('saveCode resolver', () => {
  it('saves edits for the context account and refuses extra properties', async () => {
    const store = createStore(memoryStorage());
    const handlers = createHandlers({ store, read: vi.fn() });
    const snapshot = await handlers.saveCode({ edits: { 'theme.css': THEME }, baseRevision: 0 }, { accountId: A });
    expect(snapshot).toMatchObject({ revision: 1, workspace: { code: { 'theme.css': THEME } } });
    await expect(handlers.saveCode({ edits: {}, baseRevision: 1, accountId: B }, { accountId: A })).rejects.toEqual(
      code('invalid-input'),
    );
    await expect(handlers.saveCode({ edits: { 'x.js': 'x' }, baseRevision: 1 }, { accountId: A })).rejects.toEqual(
      code('invalid-input'),
    );
  });
});
