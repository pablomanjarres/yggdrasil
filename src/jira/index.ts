import api, { route } from '@forge/api';
import type { Fact, ReadResult } from '../core';
import { isOpen } from '../core/dependencies';
import { LINK_CAP, type RootIdentity, type RootIssue, hasBlocksType, parseRoot, parseSearch } from './parse';

export type JiraReadResult = ReadResult & { issue: RootIssue };

export type JiraReadErrorCode = 'invalid-key' | 'denied' | 'not-found' | 'rate-limited' | 'unavailable';

/** Raised when the root issue cannot be read. Linked-read failures yield a partial result instead. */
export class JiraReadError extends Error {
  constructor(readonly code: JiraReadErrorCode) {
    super(`Jira issue read failed: ${code}`);
    this.name = 'JiraReadError';
  }
}

export type JiraRoute = ReturnType<typeof route>;
export interface JiraResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}
/** A read-only Jira request: the adapter only ever issues GET requests. */
export type JiraRequest = (path: JiraRoute) => Promise<JiraResponse>;

const ISSUE_KEY = /^[A-Za-z][A-Za-z0-9_]*-[1-9][0-9]*$/;

function rootError(status: number): JiraReadError {
  if (status === 401 || status === 403) return new JiraReadError('denied');
  if (status === 404) return new JiraReadError('not-found');
  if (status === 429) return new JiraReadError('rate-limited');
  return new JiraReadError('unavailable');
}

async function attempt(request: JiraRequest, path: JiraRoute): Promise<JiraResponse | undefined> {
  try {
    return await request(path);
  } catch {
    return undefined;
  }
}

async function readJson(response: JiraResponse | undefined): Promise<unknown> {
  if (!response?.ok) return undefined;
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/**
 * Adds current assignee, status and summary to link facts with one bounded search.
 * The same search returns each linked issue's own links, so an open downstream fact
 * also gets its other open blockers when that evidence is conclusive.
 */
async function enrich(request: JiraRequest, facts: Fact[], root: RootIdentity, reasons: string[]): Promise<Fact[]> {
  const ids = [...new Set(facts.map((fact) => fact.id))];
  if (ids.length === 0) return facts;
  const jql = `id in (${ids.join(',')})`;
  const response = await attempt(
    request,
    route`/rest/api/3/search/jql?jql=${jql}&fields=summary,status,assignee,issuelinks&maxResults=${String(LINK_CAP)}`,
  );
  const body = await readJson(response);
  if (body === undefined) {
    reasons.push(response?.status === 429 ? 'rate-limited' : 'linked-read-failed');
    return facts;
  }
  const found = parseSearch(body, root);
  return facts.map((fact) => {
    const details = found.get(fact.id);
    if (details) {
      const { otherBlockers, ...current } = details;
      const enriched: Fact = { ...fact, ...current };
      if (otherBlockers && fact.direction === 'blocks' && isOpen(enriched.statusCategory)) {
        enriched.otherBlockers = otherBlockers;
      }
      return enriched;
    }
    reasons.push('linked-issue-unavailable');
    return { id: fact.id, key: fact.key, direction: fact.direction };
  });
}

/** Builds a link reader on any request function, so tests can inject responses. */
export function createLinkReader(request: JiraRequest): (issueKey: string) => Promise<JiraReadResult> {
  return async (issueKey) => {
    if (!ISSUE_KEY.test(issueKey)) throw new JiraReadError('invalid-key');
    const [rootResponse, typesResponse] = await Promise.all([
      attempt(request, route`/rest/api/3/issue/${issueKey}?fields=summary,status,issuelinks`),
      attempt(request, route`/rest/api/3/issueLinkType`),
    ]);
    if (!rootResponse) throw new JiraReadError('unavailable');
    if (!rootResponse.ok) throw rootError(rootResponse.status);
    const rootBody = await readJson(rootResponse);
    if (rootBody === undefined) throw new JiraReadError('unavailable');

    const blocks = hasBlocksType(await readJson(typesResponse));
    const root = parseRoot(rootBody, issueKey, blocks !== false);
    const reasons = [...root.reasons];
    if (blocks === false) reasons.push('blocks-link-type-missing');
    const identity: RootIdentity = { key: root.issue.key, ...(root.id !== undefined ? { id: root.id } : {}) };
    const facts = await enrich(request, root.facts, identity, reasons);
    const unique = [...new Set(reasons)];
    return { issue: root.issue, facts, partial: unique.length > 0, reasons: unique };
  };
}

/** Reads the issue and its links with the current user's permissions only. */
export function readLinks(issueKey: string): Promise<JiraReadResult> {
  return createLinkReader((path) => api.asUser().requestJira(path))(issueKey);
}
