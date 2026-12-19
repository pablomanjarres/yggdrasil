import type { Fact } from '../core';

export const BLOCKS_TYPE = 'Blocks';
export const LINK_CAP = 20;

type Details = Partial<Pick<Fact, 'statusCategory' | 'assignee' | 'status' | 'summary'>>;
type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
const prop = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const NUMERIC_ID = /^[0-9]+$/;

/** Reads status, status category key, summary and, when present, assignee from Jira fields. */
export function readDetails(fields: unknown): Details {
  const details: Details = {};
  const status = prop(fields, 'status');
  const name = text(prop(status, 'name'));
  const category = text(prop(prop(status, 'statusCategory'), 'key'));
  const summary = text(prop(fields, 'summary'));
  if (name !== undefined) details.status = name;
  if (category !== undefined) details.statusCategory = category;
  if (summary !== undefined) details.summary = summary;
  if (isRecord(fields) && 'assignee' in fields) {
    const assignee = fields.assignee;
    if (assignee === null) details.assignee = null;
    else {
      const displayName = text(prop(assignee, 'displayName'));
      if (displayName !== undefined) details.assignee = displayName;
    }
  }
  return details;
}

/** Returns whether a link type named Blocks exists, or undefined when the list is unreadable. */
export function hasBlocksType(body: unknown): boolean | undefined {
  const types = prop(body, 'issueLinkTypes');
  if (!Array.isArray(types)) return undefined;
  return types.some((type) => text(prop(type, 'name')) === BLOCKS_TYPE);
}

export interface ParsedRoot {
  issue: { key: string; summary: string; status: string };
  facts: Fact[];
  reasons: string[];
}

/** Normalizes a Get issue response into root details and at most LINK_CAP link facts. */
export function parseRoot(body: unknown, fallbackKey: string, blocksKnown: boolean): ParsedRoot {
  const fields = prop(body, 'fields');
  const root = readDetails(fields);
  const links = list(prop(fields, 'issuelinks'));
  const reasons: string[] = [];
  const facts: Fact[] = [];
  if (links.length > LINK_CAP) reasons.push('links-capped');
  for (const link of links.slice(0, LINK_CAP)) {
    const fact = parseLink(link, blocksKnown);
    if (fact) facts.push(fact);
    else reasons.push('link-unreadable');
  }
  return {
    issue: {
      key: text(prop(body, 'key')) ?? fallbackKey,
      summary: root.summary ?? '',
      status: root.status ?? '',
    },
    facts,
    reasons,
  };
}

function parseLink(link: unknown, blocksKnown: boolean): Fact | undefined {
  const inward = prop(link, 'inwardIssue');
  const other = inward ?? prop(link, 'outwardIssue');
  const id = text(prop(other, 'id'));
  const key = text(prop(other, 'key'));
  if (id === undefined || key === undefined || !NUMERIC_ID.test(id)) return undefined;
  const isBlocks = blocksKnown && text(prop(prop(link, 'type'), 'name')) === BLOCKS_TYPE;
  const direction: Fact['direction'] = !isBlocks ? 'other' : inward ? 'blockedBy' : 'blocks';
  return { id, key, direction, ...readDetails(prop(other, 'fields')) };
}

/** Maps a search response to details by issue ID. */
export function parseSearch(body: unknown): Map<string, Details> {
  const found = new Map<string, Details>();
  for (const issue of list(prop(body, 'issues'))) {
    const id = text(prop(issue, 'id'));
    if (id !== undefined) found.set(id, readDetails(prop(issue, 'fields')));
  }
  return found;
}
