import { describe, expect, it } from 'vitest';
import { blockerOwners, workspaceWith } from './fixtures';
import { memoryStorage } from './memory';
import { createStore } from './store';
import { currentSource, defaultWorkspace, MAX_SOURCE_LENGTH, sourceTools, validateWorkspace } from './workspace';
import { defaultSource } from '../surface';

const A = '712020:aaaa-1111';
const B = '712020:bbbb-2222';
const OWNERS =
  '<Workspace title="My view"><Tool id="owners" name="Owners" relation="blockedBy" status="open" assignee="any" fields="key,assignee" view="list" /></Workspace>';
const NOTE = '<Workspace><Note text="Review" /></Workspace>';
const code = (value: string) => expect.objectContaining({ code: value });

function setup() {
  let clock = 1_000_000;
  const now = () => clock;
  const store = createStore(memoryStorage(now), { now, draftTtlMs: 60_000 });
  return { store, advance: (ms: number) => (clock += ms) };
}

describe('workspace source', () => {
  it('keeps the default shape and falls back to the default program', () => {
    expect(defaultWorkspace()).not.toHaveProperty('source');
    expect(currentSource(defaultWorkspace())).toBe(defaultSource);
  });

  it('validates source, compiling it and keeping its tools apart from plugins', () => {
    const result = validateWorkspace({ ...defaultWorkspace(), source: OWNERS });
    expect(result.ok && result.workspace.source).toBe(OWNERS);
    expect(result.ok && sourceTools(result.workspace).map((tool) => tool.id)).toEqual(['owners']);
    expect(result.ok && result.workspace.plugins).toEqual([]);

    const bad = [
      '<Workspace><Tool',
      '',
      42,
      `<Workspace><Note text="${'x'.repeat(MAX_SOURCE_LENGTH)}" /></Workspace>`,
    ];
    for (const source of bad) expect(validateWorkspace({ ...defaultWorkspace(), source }).ok).toBe(false);

    const colliding = OWNERS.replace('id="owners"', `id="${blockerOwners.id}"`);
    const clash = validateWorkspace({ ...workspaceWith(blockerOwners), source: colliding });
    expect(clash.ok).toBe(false);
    expect(!clash.ok && clash.errors.join()).toContain('collides with a saved plugin');
  });
});

describe('store commit', () => {
  it('commits directly with undo and leaves other accounts unchanged', async () => {
    const { store } = setup();
    const committed = await store.commit(A, { ...defaultWorkspace(), source: OWNERS }, 0);
    expect(committed).toEqual({ revision: 1, workspace: { ...defaultWorkspace(), source: OWNERS } });
    expect(await store.current(B)).toEqual({ revision: 0, workspace: defaultWorkspace() });
    expect(await store.undo(A, 1)).toEqual({ revision: 2, workspace: defaultWorkspace() });
  });

  it('refuses stale bases and invalid workspaces', async () => {
    const { store } = setup();
    await store.commit(A, { ...defaultWorkspace(), source: NOTE }, 0);
    await expect(store.commit(A, { ...defaultWorkspace(), source: OWNERS }, 0)).rejects.toEqual(code('stale-revision'));
    await expect(store.commit(A, { ...defaultWorkspace(), source: '<Tool' }, 1)).rejects.toEqual(code('invalid-workspace'));
    expect((await store.current(A)).revision).toBe(1);
  });

  it('does not create a revision when nothing changes', async () => {
    const { store } = setup();
    await store.commit(A, { ...defaultWorkspace(), source: NOTE }, 0);
    expect(await store.commit(A, { ...defaultWorkspace(), source: NOTE }, 1)).toMatchObject({ revision: 1 });
    expect((await store.current(A)).revision).toBe(1);
  });

  it('refuses while a draft is pending and never overwrites it', async () => {
    const { store, advance } = setup();
    const draft = await store.saveDraft(A, workspaceWith(blockerOwners), 0);
    await expect(store.commit(A, { ...defaultWorkspace(), source: NOTE }, 0)).rejects.toEqual(code('draft-pending'));
    expect(await store.getDraft(A)).toEqual(draft);
    expect((await store.current(A)).revision).toBe(0);

    advance(61_000);
    expect(await store.commit(A, { ...defaultWorkspace(), source: NOTE }, 0)).toMatchObject({ revision: 1 });
  });

  it('keeps the committed source through the normal draft flow', async () => {
    const { store } = setup();
    const { workspace } = await store.commit(A, { ...defaultWorkspace(), source: OWNERS }, 0);
    const draft = await store.saveDraft(A, { ...workspace, density: 'compact' }, 1);
    expect(await store.apply(A, draft.id, 1)).toEqual({
      revision: 2,
      workspace: { ...defaultWorkspace(), density: 'compact', source: OWNERS },
    });
  });
});
