import api, { route } from '@forge/api';
import type { JiraRequest, JiraResponse, JiraRoute } from '../jira';
import { rankRecovery, type Recovery } from '../core/recovery';
import { contextIssueKey, isRecord, payloadOf, RequestError, requireString, resolverAccount } from './context';

export const SPRINT_SCHEMA = 'com.pyxis.greenhopper.jira:gh-sprint';
export const RECOVERY_SEARCH_LIMIT = 50;

const ISSUE_KEY = /^[A-Za-z][A-Za-z0-9_]*-[1-9][0-9]*$/;
const NUMERIC_ID = /^[1-9][0-9]{0,17}$/;
const FIELD_ID = /^customfield_[1-9][0-9]{0,9}$/;
const ACCOUNT_ID = /^[A-Za-z0-9:_-]{1,128}$/;
const CANDIDATE_FIELDS = ['summary', 'status', 'priority', 'assignee', 'issuelinks'] as const;
const LABEL_MAX = 120;

/** Signals any read that cannot be trusted. The resolver turns it into the unavailable scope. */
class Unavailable extends Error {}

const prop = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined);
const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
const label = (value: unknown): string | undefined => {
  const trimmed = text(value)?.trim();
  return trimmed ? trimmed.slice(0, LABEL_MAX) : undefined;
};
const numericId = (value: unknown): string | undefined => {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : text(value);
  return id !== undefined && NUMERIC_ID.test(id) ? id : undefined;
};

const UNAVAILABLE: Recovery = { scope: 'unavailable', label: '', candidates: [], partial: true };

async function getJson(request: JiraRequest, path: JiraRoute): Promise<unknown> {
  let response: JiraResponse;
  try {
    response = await request(path);
  } catch {
    throw new Unavailable();
  }
  if (!response.ok) throw new Unavailable();
  try {
    return await response.json();
  } catch {
    throw new Unavailable();
  }
}

/**
 * The one Sprint field on this site, found by its schema rather than by name or a fixed ID.
 * Null means the readable field list has no Sprint field. Several Sprint fields are ambiguous.
 */
async function sprintField(request: JiraRequest): Promise<string | null> {
  const fields = await getJson(request, route`/rest/api/3/field`);
  if (!Array.isArray(fields)) throw new Unavailable();
  const ids = new Set<string>();
  for (const field of fields) {
    if (prop(prop(field, 'schema'), 'custom') !== SPRINT_SCHEMA) continue;
    const id = text(prop(field, 'id'));
    if (id === undefined || !FIELD_ID.test(id)) throw new Unavailable();
    ids.add(id);
  }
  if (ids.size > 1) throw new Unavailable();
  return [...ids][0] ?? null;
}

type Sprint = { id: string; name: string } | null;

/**
 * The active sprint on the selected issue. Null only when the field is readable and holds
 * no active sprint. Any malformed entry, or more than one active sprint, is unknown.
 */
function activeSprint(fields: Record<string, unknown>, field: string | null): Sprint {
  if (field === null) return null;
  const value = fields[field];
  if (value === null) return null;
  if (!Array.isArray(value)) throw new Unavailable();
  const active: { id: string; name: string }[] = [];
  for (const sprint of value) {
    const id = numericId(prop(sprint, 'id'));
    const state = text(prop(sprint, 'state'));
    if (id === undefined || state === undefined) throw new Unavailable();
    if (state.toLowerCase() === 'active') active.push({ id, name: label(prop(sprint, 'name')) ?? 'Active sprint' });
  }
  if (active.length > 1) throw new Unavailable();
  return active[0] ?? null;
}

export type Root = { id: string; key: string; projectId: string; projectLabel: string; accountId?: string; sprint: Sprint };

async function readRoot(request: JiraRequest, issueKey: string, field: string | null): Promise<Root> {
  const wanted = field === null ? 'project,assignee' : `project,assignee,${field}`;
  const body = await getJson(request, route`/rest/api/3/issue/${issueKey}?fields=${wanted}`);
  const id = numericId(prop(body, 'id'));
  const key = text(prop(body, 'key'));
  const fields = prop(body, 'fields');
  const project = prop(fields, 'project');
  const projectId = numericId(prop(project, 'id'));
  const projectKey = label(prop(project, 'key'));
  if (id === undefined || key === undefined || !ISSUE_KEY.test(key) || !isRecord(fields)) throw new Unavailable();
  if (projectId === undefined || projectKey === undefined || !('assignee' in fields)) throw new Unavailable();

  const assignee = fields.assignee;
  let accountId: string | undefined;
  if (assignee !== null) {
    accountId = text(prop(assignee, 'accountId'));
    if (accountId === undefined || !ACCOUNT_ID.test(accountId)) throw new Unavailable();
  }
  return {
    id,
    key,
    projectId,
    projectLabel: label(prop(project, 'name')) ?? projectKey,
    ...(accountId !== undefined ? { accountId } : {}),
    sprint: activeSprint(fields, field),
  };
}

/**
 * Open work in the same project and, when there is one, the same active sprint, limited to
 * the developer's own issues and unassigned issues. Every interpolated value is validated.
 */
export function recoveryJql(root: Root): string {
  const clauses = [`project = ${root.projectId}`];
  if (root.sprint) clauses.push(`sprint = ${root.sprint.id}`);
  clauses.push(root.accountId ? `(assignee = "${root.accountId}" OR assignee is EMPTY)` : 'assignee is EMPTY');
  clauses.push('statusCategory != Done', `id != ${root.id}`);
  return `${clauses.join(' AND ')} ORDER BY priority DESC, key ASC`;
}

/** Keeps only what the ranking reads, from issues that really belong to the queried scope. */
function scoped(issue: unknown, root: Root, field: string | null): unknown {
  const fields = prop(issue, 'fields');
  if (numericId(prop(prop(fields, 'project'), 'id')) !== root.projectId) return undefined;
  if (root.sprint) {
    const sprints = field === null ? undefined : prop(fields, field);
    if (!Array.isArray(sprints) || !sprints.some((sprint) => numericId(prop(sprint, 'id')) === root.sprint?.id)) {
      return undefined;
    }
  }
  const picked: Record<string, unknown> = {};
  for (const name of CANDIDATE_FIELDS) if (isRecord(fields) && name in fields) picked[name] = fields[name];
  return { id: prop(issue, 'id'), key: prop(issue, 'key'), fields: picked };
}

async function searchScope(request: JiraRequest, root: Root, field: string | null) {
  const names = [...CANDIDATE_FIELDS, 'project', ...(root.sprint && field ? [field] : [])].join(',');
  const body = await getJson(
    request,
    route`/rest/api/3/search/jql?jql=${recoveryJql(root)}&fields=${names}&maxResults=${String(RECOVERY_SEARCH_LIMIT)}`,
  );
  const issues = prop(body, 'issues');
  if (!Array.isArray(issues)) throw new Unavailable();
  const kept = issues.map((issue) => scoped(issue, root, field)).filter((issue) => issue !== undefined);
  const truncated = prop(body, 'isLast') === false || text(prop(body, 'nextPageToken')) !== undefined;
  return { issues: kept, partial: truncated || kept.length !== issues.length };
}

/** Recovery suggestions for one blocked issue using any read-only request function. */
export async function recoveryWith(request: JiraRequest, issueKey: string): Promise<Recovery> {
  try {
    const field = await sprintField(request);
    const root = await readRoot(request, issueKey, field);
    const found = await searchScope(request, root, field);
    const ranked = rankRecovery(found.issues, {
      key: root.key,
      ...(root.accountId !== undefined ? { accountId: root.accountId } : {}),
    });
    return {
      scope: root.sprint ? 'sprint' : 'project',
      label: root.sprint ? root.sprint.name : root.projectLabel,
      candidates: ranked.candidates,
      partial: ranked.partial || found.partial,
    };
  } catch (error) {
    if (error instanceof Unavailable) return { ...UNAVAILABLE, candidates: [] };
    throw error;
  }
}

/**
 * Issue resolver: open work the blocked issue's developer can pick up meanwhile, read with
 * the signed-in user's permissions. Any failed or inconclusive read returns the unavailable scope.
 */
export async function recovery(payload: unknown, context: unknown): Promise<Recovery> {
  resolverAccount(context);
  const issueKey = requireString(payloadOf(payload, ['issueKey']), 'issueKey');
  if (!ISSUE_KEY.test(issueKey)) throw new RequestError('invalid-input', 'issueKey must be an issue key');
  const pinned = contextIssueKey(context);
  if (pinned !== null && pinned !== issueKey) throw new RequestError('issue-mismatch');
  return recoveryWith((path) => api.asUser().requestJira(path), issueKey);
}
