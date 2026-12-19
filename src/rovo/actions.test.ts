import { describe, expect, it, vi } from 'vitest';
import type { JiraReadResult } from '../jira';
import { createHandlers } from '../resolvers/handlers';
import { createStore, defaultWorkspace, memoryStorage, type Workspace } from '../store';
import { blockerOwners, unassignedHandoffs, workspaceWith } from '../store/fixtures';
import { createActions } from './actions';
import { MAX_CHANGE_BYTES } from './change';

const A = '712020:aaaa-1111';
const B = '712020:bbbb-2222';
const principal = (accountId: string) => ({ principal: { accountId } });
const code = (value: string) => expect.objectContaining({ code: value });

const pay42: JiraReadResult = {
  issue: { key: 'PAY-42', summary: 'Checkout', status: 'Ready' },
  facts: [
    { id: '7', key: 'PAY-7', direction: 'blockedBy', statusCategory: 'indeterminate', assignee: 'Ada', status: 'In progress' },
    { id: '8', key: 'PAY-8', direction: 'blockedBy', statusCategory: 'new', assignee: null, status: 'To do' },
    { id: '9', key: 'PAY-9', direction: 'blockedBy', statusCategory: 'done', assignee: 'Ada', status: 'Done' },
    { id: '10', key: 'PAY-10', direction: 'blocks', statusCategory: 'new', assignee: null, status: 'To do', summary: 'Ship' },
    { id: '11', key: 'PAY-11', direction: 'other', statusCategory: 'new', assignee: null, status: 'To do' },
  ],
  partial: false,
  reasons: [],
};

async function setup(workspace?: Workspace) {
  const store = createStore(memoryStorage());
  const read = vi.fn(async (_issueKey: string) => pay42);
  const panel = createHandlers({ store, read });
  if (workspace) {
    const draft = await panel.preview({ workspace, baseRevision: 0 }, { accountId: A });
    await panel.apply({ draftId: draft.id, baseRevision: 0 }, { accountId: A });
  }
  return { actions: createActions({ store, read }), panel, read, store };
}

const change = (value: unknown) => JSON.stringify(value);

describe('Rovo actions', () => {
  it('lists only enabled tools with the revision', async () => {
    const workspace = { ...workspaceWith(blockerOwners, unassignedHandoffs), disabled: [unassignedHandoffs.id] };
    const { actions } = await setup(workspace);
    const list = await actions.listTools({}, principal(A));
    expect(list.revision).toBe(1);
    expect(list.tools.map((tool) => tool.id)).toEqual([blockerOwners.id]);
    expect(list.order).toEqual([blockerOwners.id]);
    expect((await actions.listTools({}, principal(B))).tools).toEqual([]);
  });

  it('saves a draft the panel finds on load and never applies it', async () => {
    const { actions, panel } = await setup();
    const receipt = await actions.draftChange(
      { change: change({ plugins: [blockerOwners], order: [blockerOwners.id], density: 'compact' }), baseRevision: 0 },
      principal(A),
    );
    const loaded = await panel.load({}, { accountId: A });
    expect(loaded.snapshot).toEqual({ revision: 0, workspace: defaultWorkspace() });
    expect(loaded.draft?.id).toBe(receipt.draftId);
    expect(loaded.draft?.workspace).toEqual({ ...workspaceWith(blockerOwners), density: 'compact' });
    expect((await actions.listTools({}, principal(A))).pendingDraft).toEqual({ id: receipt.draftId, baseRevision: 0 });
    expect((await panel.load({}, { accountId: B })).draft).toBeNull();
  });

  it('takes the account only from the principal, ignoring forged payload identity', async () => {
    const { actions, panel } = await setup();
    const forged = { accountId: B, principal: { accountId: B }, context: { accountId: B } };
    await actions.draftChange({ ...forged, change: change({ density: 'compact' }), baseRevision: 0 }, principal(A));
    expect((await panel.load({}, { accountId: B })).draft).toBeNull();
    expect((await panel.load({}, { accountId: A })).draft?.workspace.density).toBe('compact');

    for (const context of [undefined, {}, { accountId: A }, { principal: {} }, { principal: { accountId: '' } }]) {
      await expect(actions.listTools(forged, context)).rejects.toEqual(code('unauthenticated'));
    }
    await expect(actions.listTools({}, principal('x y'))).rejects.toEqual(code('invalid-account'));
  });

  it('runs an enabled tool on the given issue or the chat issue', async () => {
    const { actions, read } = await setup(workspaceWith(blockerOwners));
    const run = await actions.runTool({ toolId: blockerOwners.id, issueKey: 'PAY-42' }, principal(A));
    expect(run.rows.map((row) => row.key)).toEqual(['PAY-7', 'PAY-8']);
    expect(run).toMatchObject({ count: 2, partial: false, issueKey: 'PAY-42' });

    await actions.runTool({ toolId: blockerOwners.id, context: { jira: { issueKey: 'PAY-10' } } }, principal(A));
    expect(read).toHaveBeenLastCalledWith('PAY-10');
    await expect(actions.runTool({ toolId: blockerOwners.id }, principal(A))).rejects.toEqual(code('invalid-input'));
  });

  it('refuses tools that are disabled, missing or owned by another account', async () => {
    const { actions, read } = await setup({ ...workspaceWith(blockerOwners), disabled: [blockerOwners.id] });
    await expect(actions.runTool({ toolId: blockerOwners.id, issueKey: 'PAY-42' }, principal(A))).rejects.toEqual(
      code('tool-unavailable'),
    );
    await expect(actions.runTool({ toolId: blockerOwners.id, issueKey: 'PAY-42' }, principal(B))).rejects.toEqual(
      code('tool-unavailable'),
    );
    expect(read).not.toHaveBeenCalled();
  });

  it('rejects malformed, oversized, unsupported and stale changes without a draft', async () => {
    const { actions, store } = await setup();
    const unsupported = { ...blockerOwners, capability: 'jira.issues.write' };
    const cases: [unknown, number, string][] = [
      ['{not json', 0, 'invalid-input'],
      [change([blockerOwners]), 0, 'invalid-input'],
      [change({}), 0, 'invalid-input'],
      [change({ owner: B }), 0, 'invalid-input'],
      [`{"density":"${'x'.repeat(MAX_CHANGE_BYTES)}"}`, 0, 'invalid-input'],
      [change({ plugins: [unsupported] }), 0, 'invalid-workspace'],
      [change({ plugins: [blockerOwners, blockerOwners] }), 0, 'invalid-input'],
      [change({ plugins: [{ ...blockerOwners, id: undefined }, { ...unassignedHandoffs, id: undefined }] }), 0, 'invalid-input'],
      [change({ plugins: [{ name: 'No id' }] }), 0, 'invalid-workspace'],
      [change({ density: 'compact' }), 5, 'stale-revision'],
      [42, 0, 'invalid-input'],
    ];
    for (const [text, baseRevision, expected] of cases) {
      await expect(actions.draftChange({ change: text, baseRevision }, principal(A))).rejects.toEqual(code(expected));
    }
    expect(await store.getDraft(A)).toBeNull();
  });

  it('replaces a refined tool by ID and raises its version', async () => {
    const { actions, panel } = await setup(workspaceWith(blockerOwners));
    const refined = { ...blockerOwners, name: 'Unassigned blockers', assignee: 'unassigned' };
    await actions.draftChange({ change: change({ plugins: [refined] }), baseRevision: '1' }, principal(A));
    const draft = (await panel.load({}, { accountId: A })).draft;
    expect(draft?.workspace.plugins).toEqual([{ ...refined, version: blockerOwners.version + 1 }]);

    const same = { ...blockerOwners };
    await actions.draftChange({ change: change({ plugins: [same] }), baseRevision: 1 }, principal(A));
    expect((await panel.load({}, { accountId: A })).draft?.workspace.plugins).toEqual([blockerOwners]);
  });
});
