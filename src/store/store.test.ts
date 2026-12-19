import { describe, expect, it } from 'vitest';
import { blockerOwners, unassignedHandoffs, workspaceWith } from './fixtures';
import { memoryStorage } from './memory';
import { createStore } from './store';
import type { StorageAdapter } from './types';
import { defaultWorkspace } from './workspace';

const A = '712020:aaaa-1111';
const B = '712020:bbbb-2222';

function setup(options: { maxRevisions?: number; ttlAware?: boolean } = {}) {
  let clock = 1_000_000;
  const now = () => clock;
  const memory = memoryStorage(now);
  const storage: StorageAdapter = options.ttlAware === false ? { ...memory, set: (k, v) => memory.set(k, v) } : memory;
  const store = createStore(storage, { now, draftTtlMs: 60_000, maxRevisions: options.maxRevisions });
  return { store, memory, now, advance: (ms: number) => { clock += ms; } };
}

const code = (value: string) => expect.objectContaining({ code: value });

describe('workspace store', () => {
  it('starts every account at revision 0 with the default workspace, without writing', async () => {
    const { store, memory } = setup();
    expect(await store.current(A)).toEqual({ revision: 0, workspace: defaultWorkspace() });
    expect(await store.getDraft(A)).toBeNull();
    expect(memory.keys()).toEqual([]);
  });

  it('previews a draft, applies it and clears the draft', async () => {
    const { store } = setup();
    const draft = await store.saveDraft(A, workspaceWith(blockerOwners), 0);
    expect(await store.getDraft(A)).toEqual(draft);
    expect((await store.current(A)).revision).toBe(0);
    const applied = await store.apply(A, draft.id, 0);
    expect(applied).toEqual({ revision: 1, workspace: workspaceWith(blockerOwners) });
    expect(await store.current(A)).toEqual(applied);
    expect(await store.getDraft(A)).toBeNull();
  });

  it('discards a draft without changing the workspace', async () => {
    const { store } = setup();
    const draft = await store.saveDraft(A, workspaceWith(blockerOwners), 0);
    await store.discard(A, draft.id);
    expect(await store.getDraft(A)).toBeNull();
    await expect(store.apply(A, draft.id, 0)).rejects.toEqual(code('draft-not-found'));
    expect((await store.current(A)).revision).toBe(0);
  });

  it('keeps accounts isolated, including foreign draft ids', async () => {
    const { store } = setup();
    const draft = await store.saveDraft(A, workspaceWith(blockerOwners), 0);
    await expect(store.apply(B, draft.id, 0)).rejects.toEqual(code('draft-not-found'));
    await expect(store.discard(B, draft.id)).rejects.toEqual(code('draft-not-found'));
    expect(await store.getDraft(B)).toBeNull();
    await store.apply(A, draft.id, 0);
    const bDraft = await store.saveDraft(B, workspaceWith(unassignedHandoffs), 0);
    await store.apply(B, bDraft.id, 0);
    expect((await store.current(A)).workspace.plugins.map((p) => p.id)).toEqual(['blocker-owners']);
    expect((await store.current(B)).workspace.plugins.map((p) => p.id)).toEqual(['unassigned-handoffs']);
  });

  it('rejects stale base revisions on save, apply and undo', async () => {
    const { store } = setup();
    await expect(store.saveDraft(A, defaultWorkspace(), 1)).rejects.toEqual(code('stale-revision'));
    const draft = await store.saveDraft(A, workspaceWith(blockerOwners), 0);
    await expect(store.apply(A, draft.id, 1)).rejects.toEqual(code('stale-revision'));
    await store.apply(A, draft.id, 0);
    await expect(store.undo(A, 0)).rejects.toEqual(code('stale-revision'));
  });

  it('rejects a superseded draft and lets one of two racing applies win', async () => {
    const { store, memory } = setup();
    const first = await store.saveDraft(A, workspaceWith(blockerOwners), 0);
    const second = await store.saveDraft(A, workspaceWith(unassignedHandoffs), 0);
    await expect(store.apply(A, first.id, 0)).rejects.toEqual(code('draft-not-found'));
    const results = await Promise.allSettled([store.apply(A, second.id, 0), store.apply(A, second.id, 0)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await store.current(A)).toEqual({ revision: 1, workspace: workspaceWith(unassignedHandoffs) });
    expect(await memory.get('profile:712020.aaaa-1111:rev:1')).toMatchObject({ revision: 1, undoTarget: 0 });
  });

  it('refuses to overwrite a revision another writer created first', async () => {
    const { store, memory, now } = setup();
    const draft = await store.saveDraft(A, workspaceWith(blockerOwners), 0);
    const competitor = { revision: 1, workspace: workspaceWith(unassignedHandoffs), undoTarget: 0 };
    const racing = createStore({ ...memory, create: async (key, value) => {
      await memory.create(key, competitor);
      return memory.create(key, value);
    } }, { now });
    await expect(racing.apply(A, draft.id, 0)).rejects.toEqual(code('conflict'));
    expect(await store.current(A)).toEqual({ revision: 1, workspace: workspaceWith(unassignedHandoffs) });
  });

  it('expires drafts', async () => {
    const plain = setup({ ttlAware: false });
    const draft = await plain.store.saveDraft(A, workspaceWith(blockerOwners), 0);
    plain.advance(60_000);
    await expect(plain.store.apply(A, draft.id, 0)).rejects.toEqual(code('draft-expired'));
    expect(await plain.store.getDraft(A)).toBeNull();
    const ttl = setup();
    const kept = await ttl.store.saveDraft(A, workspaceWith(blockerOwners), 0);
    ttl.advance(60_000);
    await expect(ttl.store.apply(A, kept.id, 0)).rejects.toEqual(code('draft-not-found'));
  });

  it('undo appends revisions walking back through history', async () => {
    const { store, memory } = setup();
    const one = await store.saveDraft(A, workspaceWith(blockerOwners), 0);
    await store.apply(A, one.id, 0);
    const two = await store.saveDraft(A, { ...workspaceWith(blockerOwners), hidden: ['blocker-owners'] }, 1);
    await store.apply(A, two.id, 1);
    expect(await store.undo(A, 2)).toEqual({ revision: 3, workspace: workspaceWith(blockerOwners) });
    expect(await store.undo(A, 3)).toEqual({ revision: 4, workspace: defaultWorkspace() });
    await expect(store.undo(A, 4)).rejects.toEqual(code('nothing-to-undo'));
    expect(await memory.get('profile:712020.aaaa-1111:rev:2')).toMatchObject({ workspace: { hidden: ['blocker-owners'] } });
  });

  it('stops at the revision limit instead of overwriting', async () => {
    const { store } = setup({ maxRevisions: 1 });
    await store.apply(A, (await store.saveDraft(A, workspaceWith(blockerOwners), 0)).id, 0);
    const draft = await store.saveDraft(A, defaultWorkspace(), 1);
    await expect(store.apply(A, draft.id, 1)).rejects.toEqual(code('history-full'));
    await expect(store.undo(A, 1)).rejects.toEqual(code('history-full'));
  });
});
