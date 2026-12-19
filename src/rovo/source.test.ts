import { describe, expect, it, vi } from 'vitest';
import type { JiraReadResult } from '../jira';
import { createStore, memoryStorage } from '../store';
import { blockerOwners, workspaceWith } from '../store/fixtures';
import { defaultSource, sourceGuide } from '../surface';
import { createActions } from './actions';
import { createSourceActions } from './source';

const A = '712020:aaaa-1111';
const B = '712020:bbbb-2222';
const principal = (accountId: string) => ({ principal: { accountId } });
const code = (value: string) => expect.objectContaining({ code: value });
const OWNERS =
  '<Workspace title="My view"><Tool id="owners" name="Owners" relation="blockedBy" status="open" assignee="any" fields="key,assignee" view="list" /></Workspace>';
const NOTE = '<Workspace><Note text="Review" /></Workspace>';

const pay42: JiraReadResult = {
  issue: { key: 'PAY-42', summary: 'Checkout', status: 'Ready' },
  facts: [
    { id: '7', key: 'PAY-7', direction: 'blockedBy', statusCategory: 'indeterminate', assignee: 'Ada', status: 'In progress' },
    { id: '9', key: 'PAY-9', direction: 'blockedBy', statusCategory: 'done', assignee: 'Ada', status: 'Done' },
  ],
  partial: false,
  reasons: [],
};

function setup() {
  const store = createStore(memoryStorage());
  const read = vi.fn(async (_issueKey: string) => pay42);
  return { store, read, source: createSourceActions({ store }), actions: createActions({ store, read }) };
}

describe('Workspace.jsx actions', () => {
  it('reads the default source with its guide for a new account', async () => {
    const { source } = setup();
    const read = await source.readSource({}, principal(A));
    expect(read).toMatchObject({ source: defaultSource, revision: 0, isDefault: true, guide: sourceGuide, pendingDraft: null });
  });

  it('writes a valid source, lists and runs its tools, and undoes it', async () => {
    const { source, actions, store, read } = setup();
    const written = await source.writeSource({ source: OWNERS, baseRevision: 0, context: {} }, principal(A));
    expect(written).toMatchObject({ revision: 1, previousRevision: 0, changed: true, toolIds: ['owners'] });
    expect((await source.readSource({}, principal(A))).source).toBe(OWNERS);

    const list = await actions.listTools({}, principal(A));
    expect(list.sourceTools.map((tool) => tool.id)).toEqual(['owners']);
    expect(list.tools).toEqual([]);
    const run = await actions.runTool({ toolId: 'owners', issueKey: 'PAY-42' }, principal(A));
    expect(run.rows.map((row) => row.key)).toEqual(['PAY-7']);
    expect(read).toHaveBeenCalledWith('PAY-42');

    expect((await store.undo(A, 1)).workspace).not.toHaveProperty('source');
    await expect(actions.runTool({ toolId: 'owners', issueKey: 'PAY-42' }, principal(A))).rejects.toEqual(
      code('tool-unavailable'),
    );
  });

  it('uses only the principal account and keeps other accounts isolated', async () => {
    const { source, actions } = setup();
    const forged = { source: OWNERS, baseRevision: 0, orgId: 'org', context: { accountId: B }, accountId: B };
    await source.writeSource(forged, principal(A));
    expect((await source.readSource({}, principal(B))).source).toBe(defaultSource);
    await expect(actions.runTool({ toolId: 'owners', issueKey: 'PAY-42' }, principal(B))).rejects.toEqual(
      code('tool-unavailable'),
    );
    for (const context of [undefined, {}, { accountId: A }, { principal: {} }]) {
      await expect(source.writeSource({ source: NOTE, baseRevision: 1 }, context)).rejects.toEqual(code('unauthenticated'));
      await expect(source.readSource({}, context)).rejects.toEqual(code('unauthenticated'));
    }
    expect((await source.readSource({}, principal(A))).source).toBe(OWNERS);
    expect((await source.readSource({}, principal(B))).revision).toBe(0);
  });

  it('refuses stale writes and returns guidance for malformed JSX without saving', async () => {
    const { source, store } = setup();
    await source.writeSource({ source: NOTE, baseRevision: 0 }, principal(A));
    await expect(source.writeSource({ source: OWNERS, baseRevision: 0 }, principal(A))).rejects.toEqual(code('stale-revision'));
    const malformed = source.writeSource({ source: '<Workspace><Tool id=', baseRevision: 1 }, principal(A));
    await expect(malformed).rejects.toEqual(code('invalid-input'));
    await expect(malformed).rejects.toThrow(/read-source/);
    await expect(malformed).rejects.not.toThrow(/\.\./);
    for (const value of ['', '   ', 42, 'x'.repeat(12001)]) {
      await expect(source.writeSource({ source: value, baseRevision: 1 }, principal(A))).rejects.toEqual(code('invalid-input'));
    }
    expect((await store.current(A)).revision).toBe(1);
  });

  it('does not create a revision for an unchanged or default source', async () => {
    const { source, store } = setup();
    expect(await source.writeSource({ source: defaultSource, baseRevision: 0 }, principal(A))).toMatchObject({
      revision: 0,
      changed: false,
    });
    await source.writeSource({ source: NOTE, baseRevision: 0 }, principal(A));
    expect(await source.writeSource({ source: NOTE, baseRevision: 1 }, principal(A))).toMatchObject({ revision: 1, changed: false });
    expect((await store.current(A)).revision).toBe(1);
  });

  it('refuses to write over a pending draft and keeps disabled plugins disabled', async () => {
    const { source, store, actions } = setup();
    const draft = await store.saveDraft(A, workspaceWith(blockerOwners), 0);
    await expect(source.writeSource({ source: NOTE, baseRevision: 0 }, principal(A))).rejects.toEqual(code('draft-pending'));
    expect((await source.readSource({}, principal(A))).pendingDraft).toEqual({ id: draft.id, baseRevision: 0 });
    expect(await store.getDraft(A)).toEqual(draft);

    await store.apply(A, draft.id, 0);
    await store.commit(A, { ...workspaceWith(blockerOwners), disabled: [blockerOwners.id] }, 1);
    const clash = OWNERS.replace('id="owners"', `id="${blockerOwners.id}"`);
    await expect(source.writeSource({ source: clash, baseRevision: 2 }, principal(A))).rejects.toEqual(code('invalid-workspace'));
    await expect(actions.runTool({ toolId: blockerOwners.id, issueKey: 'PAY-42' }, principal(A))).rejects.toEqual(
      code('tool-unavailable'),
    );
  });
});
