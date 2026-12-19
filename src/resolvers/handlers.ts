import type { JiraReadResult } from '../jira';
import { StoreError, validateWorkspace, type Draft, type Snapshot, type Store, type Workspace } from '../store';
import { contextIssueKey, payloadOf, RequestError, requireRevision, requireString, resolverAccount } from './context';

/** Rebuilds untrusted input as a workspace, or fails with the store's own error. */
export function workspaceOf(input: unknown): Workspace {
  const result = validateWorkspace(input);
  if (!result.ok) throw new StoreError('invalid-workspace', result.errors);
  return result.workspace;
}

export type ReadIssue = (issueKey: string) => Promise<JiraReadResult>;
export type Services = { store: Store; read: ReadIssue };

export type Handlers = {
  load(payload: unknown, context: unknown): Promise<{ snapshot: Snapshot; draft: Draft | null }>;
  read(payload: unknown, context: unknown): Promise<JiraReadResult>;
  preview(payload: unknown, context: unknown): Promise<Draft>;
  apply(payload: unknown, context: unknown): Promise<Snapshot>;
  discard(payload: unknown, context: unknown): Promise<void>;
  saveSource(payload: unknown, context: unknown): Promise<Snapshot>;
  undo(payload: unknown, context: unknown): Promise<Snapshot>;
};

/**
 * Panel resolvers. Every handler takes the account from the trusted context
 * and refuses payload properties beyond its own contract.
 */
export function createHandlers({ store, read }: Services): Handlers {
  return {
    async load(payload, context) {
      const account = resolverAccount(context);
      payloadOf(payload, []);
      const [snapshot, draft] = await Promise.all([store.current(account), store.getDraft(account)]);
      return { snapshot, draft };
    },

    async read(payload, context) {
      resolverAccount(context);
      const issueKey = requireString(payloadOf(payload, ['issueKey']), 'issueKey');
      const pinned = contextIssueKey(context);
      if (pinned !== null && pinned !== issueKey) throw new RequestError('issue-mismatch');
      return read(issueKey);
    },

    async preview(payload, context) {
      const account = resolverAccount(context);
      const input = payloadOf(payload, ['workspace', 'baseRevision']);
      return store.saveDraft(account, workspaceOf(input.workspace), requireRevision(input, 'baseRevision'));
    },

    async apply(payload, context) {
      const account = resolverAccount(context);
      const input = payloadOf(payload, ['draftId', 'baseRevision']);
      return store.apply(account, requireString(input, 'draftId'), requireRevision(input, 'baseRevision'));
    },

    async discard(payload, context) {
      const account = resolverAccount(context);
      await store.discard(account, requireString(payloadOf(payload, ['draftId']), 'draftId'));
    },

    async saveSource(payload, context) {
      const account = resolverAccount(context);
      const input = payloadOf(payload, ['source','baseRevision']);
      const { workspace } = await store.current(account);
      const source = requireString(input, 'source', 12000);
      return store.commit(account, { ...workspace, source }, requireRevision(input, 'baseRevision'));
    },

    async undo(payload, context) {
      const account = resolverAccount(context);
      return store.undo(account, requireRevision(payloadOf(payload, ['baseRevision']), 'baseRevision'));
    },
  };
}
