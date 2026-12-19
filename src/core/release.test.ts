import { describe, expect, it } from 'vitest';
import { owner, releaseCheck } from './release';
import type { Fact, ReadResult } from './types';

const read = (facts: Fact[], partial = false): ReadResult => ({ facts, partial, reasons: [] });

const ada: Fact = {
  id: '10007', key: 'PAY-7', direction: 'blockedBy', statusCategory: 'indeterminate',
  status: 'In Progress', assignee: 'Ada', summary: 'Card vault',
};
const nobody: Fact = {
  id: '10008', key: 'PAY-8', direction: 'blockedBy', statusCategory: 'new',
  status: 'To Do', assignee: null, summary: 'Ledger export',
};
const done: Fact = {
  id: '10009', key: 'PAY-9', direction: 'blockedBy', statusCategory: 'done',
  status: 'Done', assignee: 'Ada', summary: 'Old schema',
};

describe('releaseCheck', () => {
  it('counts open blockers and unassigned owners in the brief', () => {
    const result = releaseCheck(read([nobody, done, ada]));
    expect(result.count).toBe(2);
    expect(result.unassigned).toBe(1);
    expect(result.partial).toBe(false);
    expect(result.headline).toBe('2 open blockers · 1 unassigned');
    expect(result.brief.split('\n')).toEqual([
      '2 open blockers · 1 unassigned',
      'PAY-7 · Card vault · In Progress · Ada',
      'PAY-8 · Ledger export · To Do · Unassigned',
    ]);
  });

  it('uses the singular for one blocker', () => {
    expect(releaseCheck(read([ada])).headline).toBe('1 open blocker · 0 unassigned');
  });

  it('dedupes a blocker linked twice by issue id', () => {
    const result = releaseCheck(read([ada, { ...ada }, nobody]));
    expect(result.count).toBe(2);
    expect(result.rows.map(row => row.key)).toEqual(['PAY-7', 'PAY-8']);
  });

  it('separates an unknown owner from an unassigned one', () => {
    const { assignee: _omit, ...rest } = ada;
    const result = releaseCheck(read([rest, nobody]));
    expect(result.unassigned).toBe(1);
    expect(result.partial).toBe(true);
    expect(result.brief).toContain('PAY-7 · Card vault · In Progress · Owner unknown');
    expect(result.brief).toContain('PAY-8 · Ledger export · To Do · Unassigned');
    expect(owner({ key: 'X-1', assignee: null })).toBe('Unassigned');
    expect(owner({ key: 'X-1' })).toBe('Owner unknown');
    expect(owner({ key: 'X-1', assignee: 'Lin' })).toBe('Lin');
  });

  it('labels missing summary and status instead of dropping the row', () => {
    const { summary: _s, status: _t, ...rest } = ada;
    const result = releaseCheck(read([rest]));
    expect(result.partial).toBe(true);
    expect(result.brief).toContain('PAY-7 · Summary unavailable · Unknown status · Ada');
  });

  it('reports a clear release only on complete data', () => {
    const result = releaseCheck(read([done]));
    expect(result.count).toBe(0);
    expect(result.partial).toBe(false);
    expect(result.brief).toBe('No open blockers in visible links');
  });

  it('never claims a clear release when the read was partial', () => {
    const result = releaseCheck(read([done], true));
    expect(result.partial).toBe(true);
    expect(result.headline).toBe('Blocker count unknown');
    expect(result.brief).not.toContain('No open blockers');
    expect(result.brief.split('\n')[1]).toMatch(/^Incomplete Jira data/);
  });

  it('never claims a clear release when a status is unknown', () => {
    const { statusCategory: _c, ...rest } = ada;
    const result = releaseCheck(read([rest]));
    expect(result.count).toBe(0);
    expect(result.partial).toBe(true);
    expect(result.headline).toBe('Blocker count unknown');
  });

  it('keeps counted blockers but flags a partial read', () => {
    const result = releaseCheck(read([ada], true));
    expect(result.headline).toBe('1 open blocker · 0 unassigned');
    expect(result.brief.split('\n')).toEqual([
      '1 open blocker · 0 unassigned',
      'Incomplete Jira data. Verify access, missing fields and remaining links.',
      'PAY-7 · Card vault · In Progress · Ada',
    ]);
  });
});
