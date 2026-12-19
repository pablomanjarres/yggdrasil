export type PluginField = 'key' | 'status' | 'assignee' | 'summary';

/** A validated plugin, matching plugins/plugin.schema.json. */
export interface Plugin {
  schemaVersion: 1;
  id: string;
  version: number;
  name: string;
  capability: 'jira.links.read';
  relation: 'blockedBy' | 'blocks' | 'any';
  status: 'open' | 'done' | 'any';
  assignee: 'assigned' | 'unassigned' | 'any';
  fields: PluginField[];
  view: 'list' | 'count';
}

export type Direction = 'blockedBy' | 'blocks' | 'other';

/**
 * One linked issue as read from the current issue.
 * statusCategory holds the Jira status category key (new, indeterminate or done).
 * A null assignee means unassigned; a missing field means unknown.
 */
export interface Fact {
  id: string;
  key: string;
  direction: Direction;
  statusCategory?: string;
  assignee?: string | null;
  status?: string;
  summary?: string;
}

export interface ReadResult {
  facts: Fact[];
  partial: boolean;
  reasons: string[];
}

export type ValidationResult = { ok: true; plugin: Plugin } | { ok: false; errors: string[] };

export type Row = Partial<Pick<Fact, 'assignee' | 'status' | 'summary'>> & { key: string };

export interface Evaluation {
  rows: Row[];
  count: number;
  partial: boolean;
}
