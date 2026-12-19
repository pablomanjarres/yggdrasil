import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { RecentIssues, remember, shorten, track, type RecentState } from './RecentIssues';
import type { Desk } from './useDesk';

const issue = (n: number, summary = 'Issue ' + n) => ({ key: 'PAY-' + n, summary });

describe('recent issues', () => {
  it('keeps the last four loaded issues, newest first, one entry per key', () => {
    let items = remember([], issue(1));
    for (const n of [2, 3, 4, 5]) items = remember(items, issue(n));
    expect(items.map(item => item.key)).toEqual(['PAY-5', 'PAY-4', 'PAY-3', 'PAY-2']);
    items = remember(items, issue(3));
    expect(items.map(item => item.key)).toEqual(['PAY-3', 'PAY-5', 'PAY-4', 'PAY-2']);
  });

  it('returns the same list when the current issue is unchanged and refreshes a changed summary', () => {
    const items = remember(remember([], issue(1)), issue(2));
    expect(remember(items, issue(2))).toBe(items);
    expect(remember(items, undefined)).toBe(items);
    expect(remember(items, issue(2, 'Renamed'))[0]).toEqual({ key: 'PAY-2', summary: 'Renamed' });
  });

  it('starts over for another profile and settles to the same state object', () => {
    const alex: RecentState = { profile: 'alex', items: [issue(1), issue(2)] };
    expect(track(alex, 'alex', issue(1))).toBe(alex);
    expect(track(alex, 'sam', undefined)).toEqual({ profile: 'sam', items: [] });
    expect(track(alex, 'sam', issue(9)).items).toEqual([issue(9)]);
  });

  it('shortens long summaries on one line', () => {
    expect(shorten('Fix  the\nlogin')).toBe('Fix the login');
    expect(shorten('a'.repeat(50), 10)).toBe('a'.repeat(9) + '…');
  });

  it('stays hidden until there is an issue to switch to', () => {
    const d = { data: { issue: issue(1), facts: [] }, key: 'PAY-1', profile: 'alex', locked: false, busy: false, refresh: vi.fn() };
    expect(renderToStaticMarkup(createElement(RecentIssues, { d: d as unknown as Desk }))).toBe('');
  });
});
