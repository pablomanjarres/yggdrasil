import { isRecord, principalAccount, RequestError, requireRevision } from '../resolvers/context';
import { workspaceOf, type Services } from '../resolvers/handlers';
import { compileSource, sourceGuide } from '../surface';
import { currentSource, MAX_SOURCE_LENGTH, sourceTools } from '../store/workspace';

export type SourceRead = {
  source: string;
  revision: number;
  isDefault: boolean;
  toolIds: string[];
  reservedIds: string[];
  pendingDraft: { id: string; baseRevision: number } | null;
  guide: string;
};

export type SourceWrite = {
  revision: number;
  previousRevision: number;
  changed: boolean;
  toolIds: string[];
  next: string;
};

export type SourceActions = {
  readSource(payload: unknown, context: unknown): Promise<SourceRead>;
  writeSource(payload: unknown, context: unknown): Promise<SourceWrite>;
};

const SAVED = 'Saved to your workspace only. Undo in Yggdrasil restores the previous source.';
const UNCHANGED = 'The source already matches your workspace. Nothing was saved.';
const GUIDANCE = 'Call read-source for the current source and guide, then send the corrected program.';

function writeInputs(payload: unknown): { source: string; baseRevision: number } {
  if (!isRecord(payload)) throw new RequestError('invalid-input', 'payload must be an object');
  // Forge adds orgId and other metadata. Only the two declared inputs enter the write.
  // Identity always comes from the signed invocation context.
  const baseRevision = requireRevision(payload, 'baseRevision');
  const { source } = payload;
  if (typeof source !== 'string' || source.trim().length === 0) {
    throw new RequestError('invalid-input', 'source must be the complete Workspace.jsx program');
  }
  if (source.length > MAX_SOURCE_LENGTH) {
    throw new RequestError('invalid-input', `source exceeds ${MAX_SOURCE_LENGTH} characters`);
  }
  return { source, baseRevision };
}

/** Compiles once up front so malformed JSX returns guidance instead of a store error. */
function checkSource(source: string): void {
  try {
    compileSource(source);
  } catch (error) {
    const message = (error instanceof Error ? error.message.slice(0, 300) : 'invalid source').replace(/\.+$/, '');
    throw new RequestError('invalid-input', `source did not compile: ${message}. ${GUIDANCE}`);
  }
}

/**
 * Reads and writes the invoking account's own Workspace.jsx.
 * The account comes only from the function principal; nothing is shared or written to Jira.
 */
export function createSourceActions({ store }: Pick<Services, 'store'>): SourceActions {
  return {
    async readSource(_payload, context) {
      const account = principalAccount(context);
      const [{ revision, workspace }, draft] = await Promise.all([store.current(account), store.getDraft(account)]);
      return {
        source: currentSource(workspace),
        revision,
        isDefault: workspace.source === undefined,
        toolIds: sourceTools(workspace).map((tool) => tool.id),
        reservedIds: workspace.plugins.map(tool => tool.id),
        pendingDraft: draft ? { id: draft.id, baseRevision: draft.baseRevision } : null,
        guide: sourceGuide,
      };
    },

    async writeSource(payload, context) {
      const account = principalAccount(context);
      const { source, baseRevision } = writeInputs(payload);
      checkSource(source);
      const { workspace } = await store.current(account);
      // Writing the program already in effect, including the default, is not a new revision.
      const next = source === currentSource(workspace) ? workspace : workspaceOf({ ...workspace, source });
      const snapshot = await store.commit(account, next, baseRevision);
      const changed = snapshot.revision !== baseRevision;
      return {
        revision: snapshot.revision,
        previousRevision: baseRevision,
        changed,
        toolIds: sourceTools(snapshot.workspace).map((tool) => tool.id),
        next: changed ? SAVED : UNCHANGED,
      };
    },
  };
}
