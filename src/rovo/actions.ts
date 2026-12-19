import { evaluate, type Plugin, type Row } from '../core';
import { isRecord, principalAccount, RequestError, requireRevision, requireString } from '../resolvers/context';
import { workspaceOf, type Services } from '../resolvers/handlers';
import { enabledPlugins, runnablePlugin, type Workspace } from '../store';
import { sourceTools } from '../store/workspace';
import { mergeChange, parseChange } from './change';

export type ToolList = {
  revision: number;
  tools: Plugin[];
  /** Tools defined in the account's Workspace.jsx, runnable by ID like saved tools. */
  sourceTools: Plugin[];
  order: string[];
  density: string;
  accent: string;
  pendingDraft: { id: string; baseRevision: number } | null;
};

export type DraftReceipt = { draftId: string; baseRevision: number; expiresAt: string; next: string };

export type ToolRun = {
  tool: { id: string; name: string; view: Plugin['view'] };
  issueKey: string;
  count: number;
  rows: Row[];
  partial: boolean;
  reasons: string[];
  note: string;
};

export type Actions = {
  listTools(payload: unknown, context: unknown): Promise<ToolList>;
  draftChange(payload: unknown, context: unknown): Promise<DraftReceipt>;
  runTool(payload: unknown, context: unknown): Promise<ToolRun>;
};

const REVIEW = 'Nothing is applied yet. Open Yggdrasil in Jira and choose Review draft to apply or discard it.';
const VISIBLE = 'Counts cover only the linked issues you can see.';

function inputs(payload: unknown): Record<string, unknown> {
  return isRecord(payload) ? payload : {};
}

/** The issue the chat was opened on, used only when no key is given. */
function chatIssueKey(payload: Record<string, unknown>): unknown {
  const context = payload.context;
  const jira = isRecord(context) ? context.jira : undefined;
  return isRecord(jira) ? jira.issueKey : undefined;
}

/** A saved enabled plugin first, then a tool from the workspace source. */
function findTool(workspace: Workspace, id: string): Plugin | null {
  // A saved plugin owns its ID even while disabled, so the source can never re-enable it.
  if (workspace.plugins.some((plugin) => plugin.id === id)) return runnablePlugin(workspace, id);
  return sourceTools(workspace).find((tool) => tool.id === id) ?? null;
}

/**
 * Rovo actions. The account always comes from the function principal.
 * No action applies a draft, exports data or edits Jira.
 */
export function createActions({ store, read }: Services): Actions {
  return {
    async listTools(_payload, context) {
      const account = principalAccount(context);
      const [{ revision, workspace }, draft] = await Promise.all([store.current(account), store.getDraft(account)]);
      return {
        revision,
        tools: enabledPlugins(workspace),
        sourceTools: sourceTools(workspace),
        order: workspace.order.filter((id) => !workspace.disabled.includes(id)),
        density: workspace.density,
        accent: workspace.accent,
        pendingDraft: draft ? { id: draft.id, baseRevision: draft.baseRevision } : null,
      };
    },

    async draftChange(payload, context) {
      const account = principalAccount(context);
      const input = inputs(payload);
      const baseRevision = requireRevision(input, 'baseRevision');
      const change = parseChange(input.change);
      const { workspace } = await store.current(account);
      const draft = await store.saveDraft(account, workspaceOf(mergeChange(workspace, change)), baseRevision);
      return { draftId: draft.id, baseRevision, expiresAt: new Date(draft.expiresAt).toISOString(), next: REVIEW };
    },

    async runTool(payload, context) {
      const account = principalAccount(context);
      const input = inputs(payload);
      const toolId = requireString(input, 'toolId', 64);
      const issueKey = requireString({ issueKey: input.issueKey ?? chatIssueKey(input) }, 'issueKey');
      const { workspace } = await store.current(account);
      const plugin = findTool(workspace, toolId);
      if (!plugin) throw new RequestError('tool-unavailable', 'no enabled tool with that ID');
      const result = await read(issueKey);
      const evaluation = evaluate(plugin, result.facts);
      return {
        tool: { id: plugin.id, name: plugin.name, view: plugin.view },
        issueKey: result.issue.key,
        count: evaluation.count,
        rows: evaluation.rows,
        partial: result.partial || evaluation.partial,
        reasons: result.reasons,
        note: VISIBLE,
      };
    },
  };
}
