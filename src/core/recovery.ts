import { isOpen } from './dependencies';

export type Candidate = {
  key: string;
  summary: string;
  status: string;
  priority: string;
  assignment: 'same-owner' | 'unassigned';
  unblocks: number;
  reason: string;
};

export type Recovery = {
  scope: 'sprint' | 'project' | 'unavailable';
  label: string;
  candidates: Candidate[];
  partial: boolean;
};

export const RECOVERY_LIMIT = 5;
const BLOCKS = 'Blocks';
const PRIORITY_RANK: Record<string, number> = { Highest: 5, High: 4, Medium: 3, Low: 2, Lowest: 1 };

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);
const prop = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined);
const categoryOf = (issue: unknown) => text(prop(prop(prop(prop(issue, 'fields'), 'status'), 'statusCategory'), 'key'));

type Ranked = Candidate & { category: string; clearsCurrent: boolean; rank: number };
/** A row, a deliberate skip, or 'unknown' when the evidence was incomplete. */
type Read = Ranked | 'skip' | 'unknown';

/**
 * Keys of open issues this one blocks. 'blocked' when an incoming Blocks link is open;
 * undefined when the list is missing, a link is malformed or an incoming blocker is unknown.
 */
function readLinks(links: unknown): Set<string> | 'blocked' | undefined {
  if (!Array.isArray(links)) return undefined;
  const targets = new Set<string>();
  let unknownBlocker = false;
  for (const link of links) {
    const type = text(prop(prop(link, 'type'), 'name'));
    const inward = prop(link, 'inwardIssue');
    const outward = prop(link, 'outwardIssue');
    if (type === undefined || (inward === undefined) === (outward === undefined)) return undefined;
    const other = inward ?? outward;
    const key = text(prop(other, 'key'));
    if (key === undefined) return undefined;
    if (type !== BLOCKS) continue;
    const category = categoryOf(other);
    if (inward !== undefined) {
      if (category === 'done') continue;
      if (isOpen(category)) return 'blocked';
      unknownBlocker = true;
    } else if (isOpen(category)) targets.add(key);
  }
  return unknownBlocker ? undefined : targets;
}

function readIssue(issue: unknown, current: { key: string; accountId?: string }): Read {
  const key = text(prop(issue, 'key'));
  const fields = prop(issue, 'fields');
  if (key === undefined || !isRecord(fields)) return 'unknown';
  const summary = text(fields.summary);
  const status = text(prop(fields.status, 'name'));
  const category = categoryOf(issue);
  if (summary === undefined || status === undefined || category === undefined) return 'unknown';
  if (category === 'done') return 'skip';
  if (!isOpen(category)) return 'unknown';

  const priorityField = fields.priority;
  const priority = priorityField == null ? 'None' : text(prop(priorityField, 'name'));
  if (priority === undefined) return 'unknown';

  if (!('assignee' in fields)) return 'unknown';
  let assignment: Candidate['assignment'];
  if (fields.assignee === null) {
    if (category !== 'new') return 'skip';
    assignment = 'unassigned';
  } else {
    const owner = text(prop(fields.assignee, 'accountId'));
    if (owner === undefined) return 'unknown';
    if (current.accountId === undefined || owner !== current.accountId) return 'skip';
    assignment = 'same-owner';
  }

  const links = readLinks(fields.issuelinks);
  if (links === 'blocked') return 'skip';
  if (links === undefined) return 'unknown';
  const clearsCurrent = links.has(current.key);
  const unblocks = links.size;
  const row = { key, summary, status, priority, assignment, unblocks };
  return { ...row, category, clearsCurrent, rank: PRIORITY_RANK[priority] ?? 0, reason: explain(row, category, clearsCurrent, current.key) };
}

function explain(row: Omit<Candidate, 'reason'>, category: string, clearsCurrent: boolean, currentKey: string) {
  const owner = row.assignment === 'unassigned' ? 'Unassigned and not started.' :
    category === 'indeterminate' ? 'Assigned to the same developer and in progress.' : 'Assigned to the same developer.';
  const others = row.unblocks - (clearsCurrent ? 1 : 0);
  const impact = clearsCurrent ? 'Clears a blocker on ' + currentKey + (others ? ' and ' + plural(others) : '') + '.' :
    row.unblocks ? 'Unblocks ' + plural(row.unblocks) + '.' : 'Nothing visible waits on it.';
  const priority = row.priority === 'None' ? 'No priority set.' : row.priority + ' priority.';
  return [owner, impact, priority].join(' ');
}

const plural = (count: number) => count + (count === 1 ? ' open issue' : ' open issues');

function issueOrder(a: string, b: string) {
  const [pa, na] = a.split(/-(?=\d+$)/);
  const [pb, nb] = b.split(/-(?=\d+$)/);
  return pa.localeCompare(pb) || Number(na) - Number(nb) || a.localeCompare(b);
}

function compare(a: Ranked, b: Ranked) {
  return Number(b.assignment === 'same-owner') - Number(a.assignment === 'same-owner') ||
    Number(b.clearsCurrent) - Number(a.clearsCurrent) ||
    b.unblocks - a.unblocks ||
    b.rank - a.rank ||
    Number(b.category === 'indeterminate') - Number(a.category === 'indeterminate') ||
    issueOrder(a.key, b.key);
}

/**
 * Ranks open work the selected issue's developer can pick up instead, from raw Jira search
 * issues (summary, status, priority, assignee, issuelinks). Never returns account data.
 * partial is true when any issue was dropped because its data was incomplete or ambiguous.
 */
export function rankRecovery(issues: unknown[], current: { key: string; accountId?: string }) {
  if (!Array.isArray(issues)) return { candidates: [] as Candidate[], partial: true };
  const seen = new Map<string, number>();
  for (const issue of issues) {
    const key = text(prop(issue, 'key'));
    if (key !== undefined) seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  let partial = false;
  const rows: Ranked[] = [];
  for (const issue of issues) {
    const key = text(prop(issue, 'key'));
    if (key === current.key) continue;
    if (key !== undefined && (seen.get(key) ?? 0) > 1) {
      partial = true;
      continue;
    }
    const read = readIssue(issue, current);
    if (read === 'unknown') partial = true;
    else if (read !== 'skip') rows.push(read);
  }
  const candidates = rows.sort(compare).slice(0, RECOVERY_LIMIT)
    .map(({ key, summary, status, priority, assignment, unblocks, reason }): Candidate =>
      ({ key, summary, status, priority, assignment, unblocks, reason }));
  return { candidates, partial };
}
