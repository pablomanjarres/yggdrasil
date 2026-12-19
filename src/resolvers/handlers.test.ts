import { describe, expect, it, vi } from 'vitest';
import type { JiraReadResult } from '../jira';
import { createStore, defaultWorkspace, memoryStorage } from '../store';
import { blockerOwners, workspaceWith } from '../store/fixtures';
import { createHandlers } from './handlers';

const A = '712020:aaaa-1111';
const B = '712020:bbbb-2222';
const as = (accountId: string, extension: Record<string, unknown> = { type: 'jira:globalPage' }) => ({ accountId, extension });
const onIssue = (accountId: string, key: string) => as(accountId, { type: 'jira:issueContext', issue: { key } });
const code = (value: string) => expect.objectContaining({ code: value });

const pay42: JiraReadResult = {
  issue: { key: 'PAY-42', summary: 'Checkout', status: 'Ready' },
  facts: [{ id: '7', key: 'PAY-7', direction: 'blockedBy', statusCategory: 'indeterminate', assignee: 'Ada', status: 'In progress' }],
  partial: false,
  reasons: [],
};

function setup() {
  const store = createStore(memoryStorage());
  const read = vi.fn(async (_issueKey: string) => pay42);
  return { handlers: createHandlers({ store, read }), read, store };
}

describe('panel resolvers', () => {
  it('loads the default workspace, then the saved draft, then the applied revision', async () => {
    const { handlers } = setup();
    expect(await handlers.load({}, as(A))).toEqual({ snapshot: { revision: 0, workspace: defaultWorkspace() }, draft: null });

    const draft = await handlers.preview({ workspace: workspaceWith(blockerOwners), baseRevision: 0 }, as(A));
    expect((await handlers.load(undefined, as(A))).draft).toEqual(draft);

    const snapshot = await handlers.apply({ draftId: draft.id, baseRevision: 0 }, as(A));
    expect(snapshot).toEqual({ revision: 1, workspace: workspaceWith(blockerOwners) });
    expect(await handlers.load({}, as(A))).toEqual({ snapshot, draft: null });

    const undone = await handlers.undo({ baseRevision: 1 }, as(A));
    expect(undone).toEqual({ revision: 2, workspace: defaultWorkspace() });
  });

  it('discards a draft so a reload shows none', async () => {
    const { handlers } = setup();
    const draft = await handlers.preview({ workspace: workspaceWith(blockerOwners), baseRevision: 0 }, as(A));
    expect(await handlers.discard({ draftId: draft.id }, as(A))).toBeUndefined();
    expect((await handlers.load({}, as(A))).draft).toBeNull();
  });

  it('keeps each account isolated, including against a borrowed draft ID', async () => {
    const { handlers } = setup();
    const draft = await handlers.preview({ workspace: workspaceWith(blockerOwners), baseRevision: 0 }, as(A));

    expect(await handlers.load({}, as(B))).toEqual({ snapshot: { revision: 0, workspace: defaultWorkspace() }, draft: null });
    await expect(handlers.apply({ draftId: draft.id, baseRevision: 0 }, as(B))).rejects.toEqual(code('draft-not-found'));
    await expect(handlers.discard({ draftId: draft.id }, as(B))).rejects.toEqual(code('draft-not-found'));

    expect((await handlers.load({}, as(A))).draft?.id).toBe(draft.id);
    await handlers.apply({ draftId: draft.id, baseRevision: 0 }, as(A));
    expect((await handlers.load({}, as(B))).snapshot.revision).toBe(0);
    await expect(handlers.undo({ baseRevision: 0 }, as(B))).rejects.toEqual(code('nothing-to-undo'));
  });

  it('never takes the account from the payload', async () => {
    const { handlers, store } = setup();
    await expect(handlers.load({ accountId: B }, as(A))).rejects.toEqual(code('invalid-input'));
    await expect(
      handlers.preview({ workspace: workspaceWith(blockerOwners), baseRevision: 0, accountId: B }, as(A)),
    ).rejects.toEqual(code('invalid-input'));
    await expect(handlers.undo({ baseRevision: 0, account: A }, as(B))).rejects.toEqual(code('invalid-input'));
    expect(await store.getDraft(B)).toBeNull();
  });

  it('rejects calls without a trusted account', async () => {
    const { handlers, read } = setup();
    for (const context of [undefined, {}, { accountId: null }, { accountId: '' }, { accountId: 7 }]) {
      await expect(handlers.load({}, context)).rejects.toEqual(code('unauthenticated'));
      await expect(handlers.read({ issueKey: 'PAY-42' }, context)).rejects.toEqual(code('unauthenticated'));
    }
    expect(read).not.toHaveBeenCalled();
    await expect(handlers.load({}, { accountId: 'a/b' })).rejects.toEqual(code('invalid-account'));
  });

  it('pins reads in the issue sidebar to the issue it is shown on', async () => {
    const { handlers, read } = setup();
    expect(await handlers.read({ issueKey: 'PAY-42' }, onIssue(A, 'PAY-42'))).toEqual(pay42);
    await expect(handlers.read({ issueKey: 'PAY-10' }, onIssue(A, 'PAY-42'))).rejects.toEqual(code('issue-mismatch'));
    await expect(handlers.read({ issueKey: 'PAY-42' }, as(A, { type: 'jira:issueContext' }))).rejects.toEqual(
      code('issue-mismatch'),
    );
    expect(read).toHaveBeenCalledTimes(1);

    await handlers.read({ issueKey: 'PAY-10' }, as(A));
    expect(read).toHaveBeenLastCalledWith('PAY-10');
  });

  it('rejects malformed and forged inputs without writing', async () => {
    const { handlers, store } = setup();
    const forged = { ...workspaceWith(blockerOwners), owner: B };
    await expect(handlers.preview({ workspace: forged, baseRevision: 0 }, as(A))).rejects.toEqual(code('invalid-workspace'));
    await expect(handlers.preview({ workspace: workspaceWith(blockerOwners), baseRevision: -1 }, as(A))).rejects.toEqual(
      code('invalid-input'),
    );
    await expect(handlers.preview({ workspace: workspaceWith(blockerOwners), baseRevision: 3 }, as(A))).rejects.toEqual(
      code('stale-revision'),
    );
    await expect(handlers.apply({ draftId: '../profile', baseRevision: 0 }, as(A))).rejects.toEqual(code('invalid-draft-id'));
    await expect(handlers.read({ issueKey: 42 }, as(A))).rejects.toEqual(code('invalid-input'));
    await expect(handlers.read('PAY-42', as(A))).rejects.toEqual(code('invalid-input'));
    expect(await store.getDraft(A)).toBeNull();
  });

  it('lets only one of two applies from the same revision win', async () => {
    const { handlers } = setup();
    const first = await handlers.preview({ workspace: workspaceWith(blockerOwners), baseRevision: 0 }, as(A));
    await handlers.apply({ draftId: first.id, baseRevision: 0 }, as(A));
    await expect(handlers.apply({ draftId: first.id, baseRevision: 0 }, as(A))).rejects.toEqual(code('draft-not-found'));
    expect((await handlers.load({}, as(A))).snapshot.revision).toBe(1);
  });
});
