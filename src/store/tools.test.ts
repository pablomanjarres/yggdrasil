import { describe, expect, it } from 'vitest';
import { defaultTools, type Tool } from '../core/tools';
import { blockerOwners, workspaceWith } from './fixtures';
import { memoryStorage } from './memory';
import { parseRevision } from './records';
import { createStore } from './store';
import type { Workspace } from './types';
import { defaultWorkspace, MAX_TOOLS, validateWorkspace, workspaceTools } from './workspace';

const A = '712020:aaaa-1111';
const B = '712020:bbbb-2222';
const code = (value: string) => expect.objectContaining({ code: value });

const errorsOf = (input: unknown) => {
  const result = validateWorkspace(input);
  return result.ok ? [] : result.errors;
};

function customTool(n: number): Tool {
  return { id: `limit-${n}`, name: `Limit ${n}`, enabled: true, kind: 'length', unit: 'words', limit: n, readingTime: false };
}

function withTools(tools: Tool[], base: Workspace = defaultWorkspace()): Workspace {
  return { ...base, tools };
}

describe('workspace tools', () => {
  it('keeps old workspaces without tools unchanged and gives them the defaults', () => {
    const old = workspaceWith(blockerOwners);
    const result = validateWorkspace(old);
    if (!result.ok) throw new Error('expected valid');
    expect(result.workspace).toStrictEqual(old);
    expect('tools' in result.workspace).toBe(false);
    expect(workspaceTools(result.workspace)).toEqual(defaultTools());
    expect(validateWorkspace({ ...old, tools: undefined })).toStrictEqual({ ok: true, workspace: old });
  });

  it('accepts a custom list, an empty list and the maximum count', () => {
    const custom = withTools([customTool(5), ...defaultTools()]);
    expect(validateWorkspace(custom)).toEqual({ ok: true, workspace: custom });
    const empty = withTools([]);
    const result = validateWorkspace(empty);
    expect(result).toEqual({ ok: true, workspace: empty });
    if (result.ok) expect(workspaceTools(result.workspace)).toEqual([]);
    const full = Array.from({ length: MAX_TOOLS }, (_, index) => customTool(index + 1));
    expect(validateWorkspace(withTools(full)).ok).toBe(true);
  });

  it('rejects more than the maximum, a non-array and invalid tools', () => {
    const many = Array.from({ length: MAX_TOOLS + 1 }, (_, index) => customTool(index + 1));
    expect(errorsOf(withTools(many))).toEqual([`at most ${MAX_TOOLS} tools`]);
    expect(errorsOf({ ...defaultWorkspace(), tools: 'pangram' })).toEqual(['tools must be an array']);
    const leaky = { ...defaultWorkspace(), tools: [{ ...customTool(1), secret: 'token' }] };
    expect(errorsOf(leaky)[0]).toMatch(/^tools\[0\]: /);
  });

  it('rejects duplicate tool ids and names, ignoring case for names', () => {
    const sameId = { ...customTool(2), id: 'limit-1' };
    expect(errorsOf(withTools([customTool(1), sameId]))).toEqual(['duplicate tool id limit-1']);
    const sameName = { ...customTool(2), name: 'LIMIT 1' };
    expect(errorsOf(withTools([customTool(1), sameName]))).toEqual(['duplicate tool name LIMIT 1']);
  });

  it('keeps tool ids independent of Jira plugin ids', () => {
    const shared = { ...customTool(1), id: 'blocker-owners', name: 'Blocker owners' };
    const workspace = withTools([shared], workspaceWith(blockerOwners));
    expect(validateWorkspace(workspace)).toEqual({ ok: true, workspace });
    expect(errorsOf({ ...workspace, disabled: ['limit-1'] })).toContain('disabled names an unknown plugin');
  });

  it('reads stored revisions written before tools existed', () => {
    const record = { revision: 3, workspace: workspaceWith(blockerOwners), undoTarget: 2 };
    expect(parseRevision(JSON.parse(JSON.stringify(record)), 3)).toStrictEqual(record);
    const corrupt = { ...record, workspace: { ...record.workspace, tools: [{ kind: 'script' }] } };
    expect(() => parseRevision(corrupt, 3)).toThrow(expect.objectContaining({ code: 'corrupt' }));
  });
});

describe('workspace tools in the store', () => {
  function setup() {
    const now = () => 1_000_000;
    const memory = memoryStorage(now);
    return { memory, store: createStore(memory, { now, draftTtlMs: 60_000 }) };
  }

  it('loads an old stored snapshot without adding tools', async () => {
    const { memory, store } = setup();
    const old = workspaceWith(blockerOwners);
    await memory.create('profile:712020.aaaa-1111:rev:1', { revision: 1, workspace: old, undoTarget: 0 });
    const snapshot = await store.current(A);
    expect(snapshot).toStrictEqual({ revision: 1, workspace: old });
    expect(workspaceTools(snapshot.workspace)).toEqual(defaultTools());
  });

  it('applies and undoes a tools change for one account only', async () => {
    const { store } = setup();
    const changed = withTools([{ ...defaultTools()[0], enabled: false }, customTool(9)]);
    const draft = await store.saveDraft(A, changed, 0);
    expect(await store.apply(A, draft.id, 0)).toEqual({ revision: 1, workspace: changed });
    expect(await store.current(B)).toStrictEqual({ revision: 0, workspace: defaultWorkspace() });
    await expect(store.apply(B, draft.id, 0)).rejects.toEqual(code('draft-not-found'));

    const undone = await store.undo(A, 1);
    expect(undone).toStrictEqual({ revision: 2, workspace: defaultWorkspace() });
    expect(workspaceTools(undone.workspace)).toEqual(defaultTools());
    await expect(store.undo(A, 2)).rejects.toEqual(code('nothing-to-undo'));
    expect(await store.current(B)).toStrictEqual({ revision: 0, workspace: defaultWorkspace() });
  });

  it('rejects an invalid tools draft without writing a revision', async () => {
    const { store } = setup();
    const invalid = { ...defaultWorkspace(), tools: [customTool(1), customTool(1)] };
    await expect(store.saveDraft(A, invalid, 0)).rejects.toEqual(code('invalid-workspace'));
    expect(await store.getDraft(A)).toBeNull();
    expect((await store.current(A)).revision).toBe(0);
  });
});
