import { isDraftId, isRevision, keysFor, parseDraft, parseRevision, root, type Keys, type RevisionRecord } from './records';
import { StoreError, type Draft, type Snapshot, type StorageAdapter, type Store, type StoreOptions, type Workspace } from './types';
import { validateWorkspace } from './workspace';

export const DRAFT_TTL_MS = 30 * 60 * 1000;
export const MAX_REVISIONS = 200;

export function createStore(storage: StorageAdapter, options: StoreOptions = {}): Store {
  const now = options.now ?? (() => Date.now());
  const newId = options.newId ?? (() => crypto.randomUUID());
  const draftTtlMs = options.draftTtlMs ?? DRAFT_TTL_MS;
  const maxRevisions = options.maxRevisions ?? MAX_REVISIONS;

  async function readRevision(keys: Keys, n: number): Promise<RevisionRecord | null> {
    if (n === 0) return root();
    const value = await storage.get(keys.revision(n));
    return value === undefined ? null : parseRevision(value, n);
  }

  /** Walks contiguous revisions upward from the head hint; the hint is never trusted alone. */
  async function latest(keys: Keys): Promise<RevisionRecord> {
    const hint = await storage.get(keys.head);
    const start = isRevision(hint) && hint <= maxRevisions ? hint : 0;
    let record = (await readRevision(keys, start)) ?? root();
    for (let n = record.revision + 1; n <= maxRevisions; n += 1) {
      const next = await readRevision(keys, n);
      if (!next) break;
      record = next;
    }
    if (record.revision !== start) await writeHint(keys, record.revision);
    return record;
  }

  async function writeHint(keys: Keys, revision: number): Promise<void> {
    // The head is a cache hint; a failed write only costs extra reads later.
    await storage.set(keys.head, revision).catch(() => undefined);
  }

  async function append(keys: Keys, from: RevisionRecord, workspace: Workspace, undoTarget: number | null) {
    const revision = from.revision + 1;
    if (revision > maxRevisions) throw new StoreError('history-full', [`limit ${maxRevisions}`]);
    const record: RevisionRecord = { revision, workspace, undoTarget };
    if (!(await storage.create(keys.revision(revision), record))) throw new StoreError('conflict');
    await writeHint(keys, revision);
    return { revision, workspace };
  }

  function requireBase(baseRevision: unknown, current: RevisionRecord) {
    if (!isRevision(baseRevision) || baseRevision !== current.revision) {
      throw new StoreError('stale-revision', [`current revision is ${current.revision}`]);
    }
  }

  async function loadDraft(keys: Keys, draftId: unknown): Promise<Draft> {
    if (!isDraftId(draftId)) throw new StoreError('invalid-draft-id');
    const value = await storage.get(keys.draft(draftId));
    if (value === undefined) throw new StoreError('draft-not-found');
    const draft = parseDraft(value, draftId);
    if ((await storage.get(keys.draftRef)) !== draftId) throw new StoreError('draft-superseded');
    if (draft.expiresAt <= now()) throw new StoreError('draft-expired');
    return draft;
  }

  async function clearDraft(keys: Keys, draftId: string): Promise<void> {
    await storage.delete(keys.draft(draftId));
    if ((await storage.get(keys.draftRef)) === draftId) await storage.delete(keys.draftRef);
  }

  return {
    async current(account) {
      const { revision, workspace } = await latest(keysFor(account));
      return { revision, workspace };
    },

    async saveDraft(account, input, baseRevision) {
      const keys = keysFor(account);
      const result = validateWorkspace(input);
      if (!result.ok) throw new StoreError('invalid-workspace', result.errors);
      requireBase(baseRevision, await latest(keys));
      const draft: Draft = { id: newId(), baseRevision, workspace: result.workspace, expiresAt: now() + draftTtlMs };
      const ttlSeconds = Math.ceil(draftTtlMs / 1000);
      await storage.set(keys.draft(draft.id), draft, { ttlSeconds });
      const previous = await storage.get(keys.draftRef);
      await storage.set(keys.draftRef, draft.id, { ttlSeconds });
      if (isDraftId(previous) && previous !== draft.id) await storage.delete(keys.draft(previous));
      return draft;
    },

    async getDraft(account) {
      const keys = keysFor(account);
      const ref = await storage.get(keys.draftRef);
      if (!isDraftId(ref)) return null;
      const value = await storage.get(keys.draft(ref));
      if (value === undefined) return null;
      const draft = parseDraft(value, ref);
      if (draft.expiresAt > now()) return draft;
      await clearDraft(keys, ref);
      return null;
    },

    async discard(account, draftId) {
      const keys = keysFor(account);
      if (!isDraftId(draftId)) throw new StoreError('invalid-draft-id');
      if ((await storage.get(keys.draft(draftId))) === undefined) throw new StoreError('draft-not-found');
      await clearDraft(keys, draftId);
    },

    async apply(account, draftId, baseRevision): Promise<Snapshot> {
      const keys = keysFor(account);
      const draft = await loadDraft(keys, draftId);
      if (draft.baseRevision !== baseRevision) throw new StoreError('stale-revision', ['draft was made for another revision']);
      const current = await latest(keys);
      requireBase(baseRevision, current);
      const snapshot = await append(keys, current, draft.workspace, current.revision);
      await clearDraft(keys, draft.id);
      return snapshot;
    },

    async undo(account, baseRevision): Promise<Snapshot> {
      const keys = keysFor(account);
      const current = await latest(keys);
      requireBase(baseRevision, current);
      if (current.undoTarget === null) throw new StoreError('nothing-to-undo');
      const target = await readRevision(keys, current.undoTarget);
      if (!target) throw new StoreError('corrupt', [`revision ${current.undoTarget} is missing`]);
      return append(keys, current, target.workspace, target.undoTarget);
    },
  };
}
