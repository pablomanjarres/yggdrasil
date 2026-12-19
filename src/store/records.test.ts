import { describe, expect, it } from 'vitest';
import { blockerOwners, workspaceWith } from './fixtures';
import { memoryStorage } from './memory';
import { createStore } from './store';
import { defaultWorkspace } from './workspace';

const code = (value: string) => expect.objectContaining({ code: value });
const ACCOUNT = '712020:aaaa-1111';
const NS = 'profile:712020.aaaa-1111';

async function withRevisions(count: number) {
  const memory = memoryStorage();
  const store = createStore(memory);
  for (let n = 0; n < count; n += 1) {
    const plugins = n % 2 === 0 ? [blockerOwners] : [];
    await store.apply(ACCOUNT, (await store.saveDraft(ACCOUNT, workspaceWith(...plugins), n)).id, n);
  }
  return { memory, store };
}

describe('storage records', () => {
  it('uses namespaced keys and stores only revision data', async () => {
    const { memory } = await withRevisions(2);
    expect(memory.keys().sort()).toEqual([`${NS}:head`, `${NS}:rev:1`, `${NS}:rev:2`]);
    expect(await memory.get(`${NS}:rev:1`)).toEqual({ revision: 1, workspace: workspaceWith(blockerOwners), undoTarget: 0 });
    expect(await memory.get(`${NS}:head`)).toBe(2);
  });

  it('keeps one draft reference per account', async () => {
    const { memory, store } = await withRevisions(0);
    await store.saveDraft(ACCOUNT, defaultWorkspace(), 0);
    const latest = await store.saveDraft(ACCOUNT, workspaceWith(blockerOwners), 0);
    expect(memory.keys().sort()).toEqual([`${NS}:draft`, `${NS}:draft:${latest.id}`]);
  });

  it('rejects a superseded draft even if its record survived', async () => {
    const memory = memoryStorage();
    const store = createStore({ ...memory, delete: async () => undefined });
    const first = await store.saveDraft(ACCOUNT, defaultWorkspace(), 0);
    await store.saveDraft(ACCOUNT, workspaceWith(blockerOwners), 0);
    await expect(store.apply(ACCOUNT, first.id, 0)).rejects.toEqual(code('draft-superseded'));
  });

  it('treats the head as a hint and reads contiguous revisions', async () => {
    const { memory, store } = await withRevisions(3);
    await memory.set(`${NS}:head`, 1);
    expect((await store.current(ACCOUNT)).revision).toBe(3);
    await memory.set(`${NS}:head`, 99);
    expect((await store.current(ACCOUNT)).revision).toBe(3);
    await memory.set(`${NS}:head`, 'junk');
    expect((await store.current(ACCOUNT)).revision).toBe(3);
  });

  it('rejects corrupt stored revisions', async () => {
    const { memory, store } = await withRevisions(1);
    await memory.set(`${NS}:rev:2`, { revision: 2, workspace: { ...defaultWorkspace(), issues: ['PAY-7'] }, undoTarget: 1 });
    await expect(store.current(ACCOUNT)).rejects.toEqual(code('corrupt'));
    await memory.set(`${NS}:rev:2`, { revision: 2, workspace: defaultWorkspace(), undoTarget: 5 });
    await expect(store.current(ACCOUNT)).rejects.toEqual(code('corrupt'));
  });

  it('rejects missing or malformed accounts and draft ids', async () => {
    const store = createStore(memoryStorage());
    for (const account of ['', 'a/b', 'a b', 'x'.repeat(129)]) {
      await expect(store.current(account)).rejects.toEqual(code('invalid-account'));
    }
    await expect(store.apply(ACCOUNT, '../../rev:1', 0)).rejects.toEqual(code('invalid-draft-id'));
    await expect(store.discard(ACCOUNT, 'short')).rejects.toEqual(code('invalid-draft-id'));
  });

  it('rejects invalid workspaces before storing anything', async () => {
    const memory = memoryStorage();
    const store = createStore(memory);
    const duplicate = workspaceWith(blockerOwners, blockerOwners);
    await expect(store.saveDraft(ACCOUNT, duplicate, 0)).rejects.toEqual(code('invalid-workspace'));
    expect(memory.keys()).toEqual([]);
  });
});
