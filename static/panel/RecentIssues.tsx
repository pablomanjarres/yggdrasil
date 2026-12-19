import { useState } from 'react';
import type { Desk } from './useDesk';

export type Recent = { key: string; summary: string };
export type RecentState = { profile: string; items: readonly Recent[] };

export const RECENT_LIMIT = 4;
const SUMMARY_LENGTH = 36;

/** Puts the loaded issue first, keeps one entry per key and drops the oldest past the limit. */
export function remember(items: readonly Recent[], issue: Recent | undefined, limit = RECENT_LIMIT): readonly Recent[] {
  if (!issue?.key) return items;
  const head = items[0];
  if (head && head.key === issue.key && head.summary === issue.summary) return items;
  const entry = { key: issue.key, summary: issue.summary };
  return [entry, ...items.filter(item => item.key !== issue.key)].slice(0, limit);
}

/** Returns the same state object when nothing changed, so render-time updates settle. */
export function track(state: RecentState, profile: string, issue: Recent | undefined): RecentState {
  const items = state.profile === profile ? state.items : [];
  const next = remember(items, issue);
  return next === state.items && state.profile === profile ? state : { profile, items: next };
}

export function shorten(summary: string, length = SUMMARY_LENGTH) {
  const text = summary.replace(/\s+/g, ' ').trim();
  return text.length > length ? text.slice(0, length - 1).trimEnd() + '…' : text;
}

/** Switches between the last issues this profile loaded in this session. */
export function RecentIssues({ d }: { d: Desk }) {
  const issue = d.data?.issue;
  const [seen, setSeen] = useState<RecentState>(() => track({ profile: d.profile, items: [] }, d.profile, issue));
  const current = track(seen, d.profile, issue);
  if (current !== seen) setSeen(current);
  if (d.locked || !issue || current.items.length < 2) return null;
  return <select aria-label="Switch recent issue" className="recent-issues" value={d.key} disabled={d.busy}
    onChange={event => { if (event.target.value !== d.key) void d.refresh(event.target.value, ''); }}>
    {current.items.map(item => <option key={item.key} value={item.key} title={item.summary}>
      {item.summary ? item.key + ' · ' + shorten(item.summary) : item.key}
    </option>)}
  </select>;
}
