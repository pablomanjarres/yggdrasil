import type { Fact } from '../core';
import { isOpen } from '../core/dependencies';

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

export interface RootIssue {
  key: string;
  summary: string;
  status: string;
  /** The status category key of the current issue, when Jira returned one. */
  statusCategory?: string;
}

export interface ParsedRoot {
  /** The numeric ID of the current issue, when Jira returned one. Used to recognize reverse links. */
  id?: string;
  issue: RootIssue;
  facts: Fact[];
  reasons: string[];
}

/** Identity of the current issue, as needed to find it among another issue's links. */
export type RootIdentity = Pick<ParsedRoot, 'id'> & { key: string };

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
  const issue: RootIssue = {
    key: text(prop(body, 'key')) ?? fallbackKey,
    summary: root.summary ?? '',
    status: root.status ?? '',
  };
  if (root.statusCategory !== undefined) issue.statusCategory = root.statusCategory;
  const id = text(prop(body, 'id'));
  return { ...(id !== undefined && NUMERIC_ID.test(id) ? { id } : {}), issue, facts, reasons };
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

/**
 * Reads another issue's links and returns the distinct keys of its open incoming Blocks
 * links, excluding the current issue. Returns undefined unless the evidence is complete:
 * a readable list within LINK_CAP, every entry well formed with one ID per key, every
 * incoming blocker with a known status category and a Blocks link from the current issue.
 */
export function otherOpenBlockers(links: unknown, root: RootIdentity): string[] | undefined {
  if (!Array.isArray(links) || links.length > LINK_CAP) return undefined;
  const keyById = new Map<string, string>();
  const idByKey = new Map<string, string>();
  const open = new Set<string>();
  let reverseEdge = false;
  for (const link of links) {
    const type = text(prop(prop(link, 'type'), 'name'));
    const inward = prop(link, 'inwardIssue');
    const outward = prop(link, 'outwardIssue');
    if (type === undefined || (inward === undefined) === (outward === undefined)) return undefined;
    const other = inward ?? outward;
    const id = text(prop(other, 'id'));
    const key = text(prop(other, 'key'));
    if (id === undefined || key === undefined || !NUMERIC_ID.test(id)) return undefined;
    if ((keyById.get(id) ?? key) !== key || (idByKey.get(key) ?? id) !== id) return undefined;
    keyById.set(id, key);
    idByKey.set(key, id);
    if (type !== BLOCKS_TYPE || inward === undefined) continue;

    const keyMatch = key === root.key;
    if (root.id !== undefined && (id === root.id) !== keyMatch) return undefined;
    if (keyMatch) {
      reverseEdge = true;
      continue;
    }
    const category = readDetails(prop(inward, 'fields')).statusCategory;
    if (category === 'done') continue;
    if (!isOpen(category)) return undefined;
    open.add(key);
  }
  return reverseEdge ? [...open] : undefined;
}

type SearchDetails = Details & Pick<Fact, 'otherBlockers'>;

/** Maps a search response to details by issue ID, with blocker evidence when it is conclusive. */
export function parseSearch(body: unknown, root: RootIdentity): Map<string, SearchDetails> {
  const found = new Map<string, SearchDetails>();
  for (const issue of list(prop(body, 'issues'))) {
    const id = text(prop(issue, 'id'));
    if (id === undefined) continue;
    const fields = prop(issue, 'fields');
    const details: SearchDetails = readDetails(fields);
    const otherBlockers = otherOpenBlockers(prop(fields, 'issuelinks'), root);
    if (otherBlockers !== undefined) details.otherBlockers = otherBlockers;
    found.set(id, details);
  }
  return found;
}
