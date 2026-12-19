import { handoffSource } from './handoff';
import type { Code } from './files';

export const charts = {
  waiting: { label: 'Waiting on this issue', path: 'tools/WaitingOwners.tsx', direction: 'blocks' },
  blockers: { label: 'Blocking this issue', path: 'tools/BlockerOwners.tsx', direction: 'blockedBy' },
} as const;
export type Chart = keyof typeof charts;

export function ownerChart(which: Chart, code: Code = {}) {
  const { direction, path } = charts[which];
  const source = handoffSource(direction);
  // A subsequent personal edit belongs to the user. Never restore over it.
  return { path, existing: Object.hasOwn(code, path), edits: { [path]: source } };
}

const CHART_WORDS = new Set((
  'a an the please build me my us make add create give show chart graph bar bars by owner owners assignee assignees ' +
  'open who whos is waiting on for this issue issues ticket tickets blocks blocking blockers blocker blocked downstream ' +
  'upstream outgoing incoming link links click to and with their keys key editable inline below it draft drafts updates ' +
  'update notice notices delay message messages each per person them can i see interactive tool widget of in'
).split(' '));

/** Only simple requests for the owner chart. Custom tools stay with the agent. */
export function chartRequest(input: string): Chart | undefined {
  const q = input.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  if (!/\b(chart|graph|bars?)\b/.test(q) || !/\b(owner|owners|assignee|assignees|who|whos)\b/.test(q)) return;
  if (!q.split(' ').every(word => CHART_WORDS.has(word))) return;
  const waiting = /\b(waiting on (this|me|us)|downstream|blocked by (this|me|us)|this (issue |ticket )?blocks|outgoing blocks)\b/.test(q);
  const blockers = /\b(blockers?|blocking (this|me|us)|upstream|blocks (this|me|us)|incoming blocks)\b/.test(q);
  if (waiting === blockers) return;
  return waiting ? 'waiting' : 'blockers';
}
