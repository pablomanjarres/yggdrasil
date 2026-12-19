import { evaluate } from './evaluate';
import { starters } from './examples';
import { owner, releaseCheck } from './release';
import type { Fact, PluginField, ReadResult, Row } from './types';

export interface SourceIssue {
  key: string;
  summary: string;
  status: string;
}

export type DecisionState = 'blocked' | 'unknown' | 'clear';

export interface Decision {
  state: DecisionState;
  /** Open issues that block the source issue. */
  blockers: Row[];
  /** Open issues that wait on the source issue. They never affect the state. */
  downstream: Row[];
  /** Blockers with no assignee. An unknown assignee is not counted. */
  unowned: number;
  partial: boolean;
  /** Plain-text handoff that names issues only by key. */
  brief: string;
}

const KNOWN_CATEGORIES = new Set(['new', 'indeterminate', 'done']);
const FIELDS: PluginField[] = ['key', 'summary', 'status', 'assignee'];

const REASONS: Record<string, string> = {
  'links-capped': 'More links exist than were read. Check the remaining links in Jira.',
  'link-unreadable': 'Some links could not be read.',
  'linked-read-failed': 'Linked issue details could not be loaded.',
  'linked-issue-unavailable': 'Some linked issues were hidden or unavailable.',
  'rate-limited': 'Jira limited requests. Run the check again shortly.',
  'blocks-link-type-missing': 'This Jira site has no Blocks link type, so blockers cannot be identified.',
};
const UNREADABLE = 'Some Jira data could not be read.';

/** Decides whether the source issue can move to release and writes a copyable handoff. */
export function decision(data: ReadResult & { issue: SourceIssue }): Decision {
  const release = releaseCheck(data);
  const waiting = evaluate({ ...starters[0], relation: 'blocks', fields: FIELDS }, data.facts);
  const blockers = release.rows;
  const downstream = waiting.rows;
  const state: DecisionState = blockers.length ? 'blocked' : release.partial ? 'unknown' : 'clear';
  const gaps = dataGaps(data, blockers, release.partial);
  const partial = release.partial || waiting.partial;
  const key = data.issue.key;

  const lines = [
    `Release check: ${key} · ${text(data.issue.summary, 'Summary unavailable')} (${text(data.issue.status, 'Unknown status')})`,
    'Recommendation: ' + recommendation(state, blockers.length, release.unassigned, release.partial),
  ];
  if (blockers.length) lines.push('', 'Blockers', ...blockers.map(line));
  lines.push('', 'Next steps', ...nextSteps(state, blockers, key));
  if (downstream.length) {
    lines.push('', `Waiting on ${key}`, ...downstream.map(line), `Tell these owners if the ${key} release moves.`);
  }
  if (gaps.length) lines.push('', 'Data gaps', ...gaps.map(gap => '- ' + gap));

  return { state, blockers, downstream, unowned: release.unassigned, partial, brief: lines.join('\n') };
}

function recommendation(state: DecisionState, count: number, unowned: number, partial: boolean) {
  if (state === 'clear') {
    return 'Verify before release. No open blockers among the visible linked issues. ' +
      'Jira links do not show every dependency, so confirm nothing else is pending.';
  }
  if (state === 'unknown') return 'Verify before release. Jira data was incomplete, so open blockers may be hidden.';
  const total = count === 1 ? '1 open blocker' : `${count} open blockers`;
  const owners = unowned ? `, ${unowned} without an owner` : '';
  return `Hold. ${total}${owners}.` + (partial ? ' Jira data was incomplete, so more may exist.' : '');
}

function nextSteps(state: DecisionState, blockers: Row[], key: string) {
  if (state === 'clear') return ['- Confirm with the release owner that no work outside these links is pending.'];
  const steps: string[] = [];
  const byOwner = new Map<string, string[]>();
  const unassigned: string[] = [];
  const unknown: string[] = [];
  for (const row of blockers) {
    if (row.assignee === null) unassigned.push(row.key);
    else if (row.assignee) byOwner.set(row.assignee, [...(byOwner.get(row.assignee) ?? []), row.key]);
    else unknown.push(row.key);
  }
  for (const [name, keys] of byOwner) {
    const one = keys.length === 1;
    steps.push(`- ${name}: finish ${list(keys)} or confirm ${one ? 'it no longer blocks' : 'they no longer block'} ${key}.`);
  }
  if (unassigned.length) {
    const one = unassigned.length === 1;
    steps.push(`- Assign ${one ? 'an owner' : 'owners'} to ${list(unassigned)} and agree when ${one ? 'it' : 'they'} will be done.`);
  }
  if (unknown.length) steps.push(`- Find out who owns ${list(unknown)} in Jira.`);
  if (state === 'unknown') steps.push('- Ask someone with access to review the linked issues in Jira.');
  steps.push(`- Run this check again before releasing ${key}.`);
  return steps;
}

function dataGaps(data: ReadResult, blockers: Row[], blockerPartial: boolean) {
  const gaps = new Set(data.reasons.map(reason => REASONS[reason] ?? UNREADABLE));
  if (data.partial && !gaps.size) gaps.add(UNREADABLE);
  const inbound = unreadableStatus(data.facts, 'blockedBy');
  const outbound = unreadableStatus(data.facts, 'blocks');
  if (inbound) gaps.add(`${inbound} inbound ${inbound === 1 ? 'link has' : 'links have'} no readable status.`);
  if (outbound) gaps.add(`${outbound} downstream ${outbound === 1 ? 'link has' : 'links have'} no readable status.`);
  if (blockers.some(row => row.summary === undefined || row.status === undefined || row.assignee === undefined)) {
    gaps.add('Some blocker details are missing in Jira.');
  }
  if (blockerPartial && !gaps.size) gaps.add(UNREADABLE);
  return [...gaps];
}

function unreadableStatus(facts: Fact[], direction: Fact['direction']) {
  const ids = new Set<string>();
  for (const fact of facts) {
    if (fact.direction === direction && !KNOWN_CATEGORIES.has(fact.statusCategory ?? '')) ids.add(fact.id);
  }
  return ids.size;
}

function line(row: Row) {
  const parts = [row.key, text(row.summary, 'Summary unavailable'), text(row.status, 'Unknown status')];
  return `- ${parts.join(' · ')} · Owner: ${text(owner(row), 'Owner unknown')}`;
}

function text(value: string | undefined, fallback: string) {
  const clean = (value ?? '').replace(/\s+/g, ' ').trim();
  return clean || fallback;
}

function list(keys: string[]) {
  return keys.length < 2 ? keys.join('') : `${keys.slice(0, -1).join(', ')} and ${keys[keys.length - 1]}`;
}
