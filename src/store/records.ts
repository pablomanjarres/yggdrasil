import { StoreError, type Draft, type Workspace } from './types';
import { defaultWorkspace, isRecord, validateWorkspace } from './workspace';

/** One immutable workspace revision. undoTarget names the revision undo restores. */
export type RevisionRecord = { revision: number; workspace: Workspace; undoTarget: number | null };

export function root(): RevisionRecord {
  return { revision: 0, workspace: defaultWorkspace(), undoTarget: null };
}

const ACCOUNT = /^[A-Za-z0-9:_-]{1,128}$/;
const DRAFT_ID = /^[A-Za-z0-9-]{8,64}$/;

/** Storage keys for one account. Colons in account IDs become dots so segments stay unambiguous. */
export function keysFor(account: unknown) {
  if (typeof account !== 'string' || !ACCOUNT.test(account)) throw new StoreError('invalid-account');
  const ns = `profile:${account.replace(/:/g, '.')}`;
  return {
    head: `${ns}:head`,
    draftRef: `${ns}:draft`,
    revision: (n: number) => `${ns}:rev:${n}`,
    draft: (id: string) => {
      if (!DRAFT_ID.test(id)) throw new StoreError('invalid-draft-id');
      return `${ns}:draft:${id}`;
    },
  };
}

export type Keys = ReturnType<typeof keysFor>;

export function isDraftId(value: unknown): value is string {
  return typeof value === 'string' && DRAFT_ID.test(value);
}

export function isRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function storedWorkspace(value: unknown): Workspace {
  const result = validateWorkspace(value);
  if (!result.ok) throw new StoreError('corrupt', result.errors);
  return result.workspace;
}

export function parseRevision(value: unknown, revision: number): RevisionRecord {
  if (!isRecord(value) || value.revision !== revision) throw new StoreError('corrupt', [`revision ${revision}`]);
  const { undoTarget } = value;
  if (undoTarget !== null && !(isRevision(undoTarget) && undoTarget < revision)) {
    throw new StoreError('corrupt', [`undo target of revision ${revision}`]);
  }
  return { revision, workspace: storedWorkspace(value.workspace), undoTarget };
}

export function parseDraft(value: unknown, id: string): Draft {
  if (!isRecord(value) || value.id !== id) throw new StoreError('corrupt', ['draft']);
  const { baseRevision, expiresAt } = value;
  if (!isRevision(baseRevision) || typeof expiresAt !== 'number') throw new StoreError('corrupt', ['draft']);
  return { id, baseRevision, workspace: storedWorkspace(value.workspace), expiresAt };
}
