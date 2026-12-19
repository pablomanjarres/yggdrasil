import api, { route } from '@forge/api';
import { JiraReadError, type JiraRequest, type JiraResponse } from '../jira';
import { parseRoot, readDetails } from '../jira/parse';
import { isOpen } from '../core/dependencies';
import { contextIssueKey, isRecord, payloadOf, RequestError, resolverAccount } from './context';

export type Impact = { key: string; summary: string; count: number };

export const DISCOVER_JQL = 'issueLinkType = "blocks" AND statusCategory != Done ORDER BY updated DESC';
export const DISCOVER_LIMIT = 40;
export const DISCOVER_TOP = 3;

const ISSUE_KEY = /^[A-Za-z][A-Za-z0-9_]*-[1-9][0-9]*$/;
const GLOBAL_PAGE = 'jira:globalPage';

/** Refuses any context pinned to an issue or rendered outside the global page. */
function requireGlobalPage(context: unknown): void {
  if (contextIssueKey(context) !== null) throw new RequestError('issue-mismatch', 'global page only');
  const extension = isRecord(context) ? context.extension : undefined;
  const type = isRecord(extension) ? extension.type : undefined;
  if (type !== undefined && type !== GLOBAL_PAGE) throw new RequestError('issue-mismatch', 'global page only');
}

function searchError(status: number): JiraReadError {
  if (status === 401 || status === 403) return new JiraReadError('denied');
  if (status === 429) return new JiraReadError('rate-limited');
  return new JiraReadError('unavailable');
}

async function search(request: JiraRequest): Promise<unknown[]> {
  let response: JiraResponse;
  try {
    response = await request(
      route`/rest/api/3/search/jql?jql=${DISCOVER_JQL}&fields=summary,status,issuelinks&maxResults=${String(DISCOVER_LIMIT)}`,
    );
  } catch {
    throw new JiraReadError('unavailable');
  }
  if (!response.ok) throw searchError(response.status);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new JiraReadError('unavailable');
  }
  const issues = isRecord(body) ? body.issues : undefined;
  if (!Array.isArray(issues)) throw new JiraReadError('unavailable');
  return issues;
}

/**
 * Counts, for one open issue, the distinct visible open issues it blocks.
 * Links whose status category is unknown are never counted.
 */
function impactOf(issue: unknown): Impact | undefined {
  const fields = isRecord(issue) ? issue.fields : undefined;
  const key = isRecord(issue) ? issue.key : undefined;
  if (typeof key !== 'string' || !ISSUE_KEY.test(key)) return undefined;
  if (!isOpen(readDetails(fields).statusCategory)) return undefined;
  const root = parseRoot(issue, key, true);
  const blocked = new Set<string>();
  for (const fact of root.facts) {
    if (fact.direction !== 'blocks' || !ISSUE_KEY.test(fact.key)) continue;
    if (isOpen(fact.statusCategory)) blocked.add(fact.id);
  }
  if (blocked.size === 0) return undefined;
  return { key, summary: root.issue.summary, count: blocked.size };
}

/** Ranks open issues by how many open issues they block, using any read-only request function. */
export async function discoverWith(request: JiraRequest): Promise<Impact[]> {
  const seen = new Set<string>();
  const impacts: Impact[] = [];
  for (const issue of await search(request)) {
    const impact = impactOf(issue);
    if (!impact || seen.has(impact.key)) continue;
    seen.add(impact.key);
    impacts.push(impact);
  }
  return impacts.sort((a, b) => b.count - a.count).slice(0, DISCOVER_TOP);
}

/**
 * Global page resolver: the three open issues blocking the most visible open work,
 * read with the signed-in user's permissions. A failed read throws instead of returning [].
 */
export async function discover(payload: unknown, context: unknown): Promise<Impact[]> {
  resolverAccount(context);
  payloadOf(payload, []);
  requireGlobalPage(context);
  return discoverWith((path) => api.asUser().requestJira(path));
}
