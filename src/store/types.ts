import type { Plugin } from '../core';
import type { Tool } from '../core/tools';

export type Density = 'compact' | 'comfortable';
export type Accent = 'pine' | 'blue' | 'plum';

/** Jira plugins and personal tools are independent. A missing tools list means the default tools. */
export type Workspace = {
  plugins: Plugin[];
  disabled: string[];
  hidden: string[];
  order: string[];
  density: Density;
  accent: Accent;
  tools?: Tool[];
  /** The personal Workspace.jsx program. A missing source means the default program. */
  source?: string;
  /** Personal overrides of the app's own files by name. A missing map means the shipped code. */
  code?: Record<string, string>;
};

export type Snapshot = { revision: number; workspace: Workspace };

export type Draft = {
  id: string;
  baseRevision: number;
  workspace: Workspace;
  expiresAt: number;
};

/**
 * Key-value persistence behind the store. Values are plain JSON.
 * `get` returns undefined for a missing or expired key.
 * `create` writes only when the key is absent and resolves false otherwise,
 * so two writers can never both create the same revision.
 */
export interface StorageAdapter {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, options?: { ttlSeconds?: number }): Promise<void>;
  create(key: string, value: unknown): Promise<boolean>;
  delete(key: string): Promise<void>;
}

export type StoreErrorCode =
  | 'invalid-account'
  | 'invalid-workspace'
  | 'invalid-draft-id'
  | 'stale-revision'
  | 'draft-not-found'
  | 'draft-expired'
  | 'draft-superseded'
  | 'conflict'
  | 'nothing-to-undo'
  | 'history-full'
  | 'draft-pending'
  | 'corrupt';

export class StoreError extends Error {
  readonly code: StoreErrorCode;
  readonly details: string[];

  constructor(code: StoreErrorCode, details: string[] = []) {
    super(details.length ? `${code}: ${details.join('; ')}` : code);
    this.name = 'StoreError';
    this.code = code;
    this.details = details;
  }
}

export type StoreOptions = {
  now?: () => number;
  newId?: () => string;
  draftTtlMs?: number;
  maxRevisions?: number;
};

export interface Store {
  current(account: string): Promise<Snapshot>;
  saveDraft(account: string, workspace: Workspace, baseRevision: number): Promise<Draft>;
  getDraft(account: string): Promise<Draft | null>;
  discard(account: string, draftId: string): Promise<void>;
  apply(account: string, draftId: string, baseRevision: number): Promise<Snapshot>;
  undo(account: string, baseRevision: number): Promise<Snapshot>;
  /**
   * Commits a validated workspace as the next revision, with undo back to the current one.
   * Refuses while an unexpired draft exists and returns the current snapshot when nothing changes.
   */
  commit(account: string, workspace: Workspace, baseRevision: number): Promise<Snapshot>;
}
