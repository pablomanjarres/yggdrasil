import { describe, expect, it } from 'vitest';
import { rankRecovery } from './recovery';

const DEV = 'dev-account', OTHER = 'other-account';
const current = { key: 'PAY-42', accountId: DEV };

type Raw = Record<string, unknown>;
const category = { new: 'To Do', indeterminate: 'In Progress', done: 'Done' } as const;
const status = (key: keyof typeof category | string, name?: string) => ({
  name: name ?? (category as Record<string, string>)[key] ?? 'Custom', statusCategory: { key },
});
const person = (accountId: string) => ({
  accountId, displayName: 'Person ' + accountId, emailAddress: accountId + '@example.test',
});
const linked = (key: string, cat: string) => ({ id: '9' + key.replace(/\D/g, ''), key, fields: { status: status(cat) } });
const blockedBy = (key: string, cat: string) => ({ type: { name: 'Blocks' }, inwardIssue: linked(key, cat) });
const blocks = (key: string, cat: string) => ({ type: { name: 'Blocks' }, outwardIssue: linked(key, cat) });
const relates = (key: string) => ({ type: { name: 'Relates' }, outwardIssue: linked(key, 'new') });

function issue(key: string, overrides: Raw = {}): Raw {
  return {
    id: '1' + key.replace(/\D/g, ''),
    key,
    self: 'https://example.test/rest/api/3/issue/' + key,
    fields: {
      summary: 'Work on ' + key,
      status: status('new'),
      priority: { name: 'Medium' },
      assignee: person(DEV),
      issuelinks: [],
      ...overrides,
    },
  };
}

const keys = (issues: unknown[], cur: { key: string; accountId?: string } = current) =>
  rankRecovery(issues, cur).candidates.map(c => c.key);

describe('rankRecovery', () => {
  it('returns only the documented fields, with no account data or raw response', () => {
    const result = rankRecovery([issue('PAY-1', { issuelinks: [blocks('PAY-50', 'new')] })], current);
    expect(result).toEqual({
      partial: false,
      candidates: [{
        key: 'PAY-1', summary: 'Work on PAY-1', status: 'To Do', priority: 'Medium',
        assignment: 'same-owner', unblocks: 1,
        reason: 'Assigned to the same developer. Unblocks 1 open issue. Medium priority.',
      }],
    });
    const text = JSON.stringify(result);
    for (const secret of [DEV, '@example.test', 'Person', 'self', '10001']) expect(text).not.toContain(secret);
  });

  it('excludes the selected issue and every copy of a duplicated key', () => {
    const result = rankRecovery([issue('PAY-42'), issue('PAY-3'), issue('PAY-3'), issue('PAY-4')], current);
    expect(result.candidates.map(c => c.key)).toEqual(['PAY-4']);
    expect(result.partial).toBe(true);
  });

  it('keeps only open work: done and unknown status categories never appear', () => {
    const result = rankRecovery([
      issue('PAY-1', { status: status('done') }),
      issue('PAY-2', { status: status('undefined', 'Limbo') }),
      issue('PAY-3', { status: { name: 'To Do' } }),
      issue('PAY-4', { status: undefined }),
      issue('PAY-5'),
    ], current);
    expect(result.candidates.map(c => c.key)).toEqual(['PAY-5']);
    expect(result.partial).toBe(true);
  });

  it('done work alone is not partial', () => {
    expect(rankRecovery([issue('PAY-1', { status: status('done') })], current))
      .toEqual({ candidates: [], partial: false });
  });

  it('drops work assigned to someone else, including their in-progress work', () => {
    expect(keys([
      issue('PAY-1', { assignee: person(OTHER) }),
      issue('PAY-2', { assignee: person(OTHER), status: status('indeterminate') }),
      issue('PAY-3', { assignee: null }),
    ])).toEqual(['PAY-3']);
  });

  it('suggests unassigned work only when it has not started', () => {
    expect(keys([
      issue('PAY-1', { assignee: null, status: status('indeterminate') }),
      issue('PAY-2', { assignee: null }),
      issue('PAY-3', { status: status('indeterminate') }),
    ])).toEqual(['PAY-3', 'PAY-2']);
  });

  it('without a known developer suggests only unassigned To Do work', () => {
    const issues = [issue('PAY-1'), issue('PAY-2', { assignee: null }), issue('PAY-3', { assignee: person(OTHER) })];
    expect(keys(issues, { key: 'PAY-42' })).toEqual(['PAY-2']);
    expect(rankRecovery(issues, { key: 'PAY-42' }).candidates[0].assignment).toBe('unassigned');
  });

  it('treats a missing or unreadable assignee as incomplete', () => {
    const missing = issue('PAY-1');
    delete (missing.fields as Raw).assignee;
    const result = rankRecovery([missing, issue('PAY-2', { assignee: { displayName: 'No id' } }), issue('PAY-3')], current);
    expect(result.candidates.map(c => c.key)).toEqual(['PAY-3']);
    expect(result.partial).toBe(true);
  });

  it('excludes any issue with an open or unknown incoming Blocks link', () => {
    const result = rankRecovery([
      issue('PAY-1', { issuelinks: [blockedBy('PAY-60', 'new')] }),
      issue('PAY-2', { issuelinks: [blockedBy('PAY-61', 'indeterminate')] }),
      issue('PAY-3', { issuelinks: [blockedBy('PAY-62', 'mystery')] }),
      issue('PAY-4', { issuelinks: [{ type: { name: 'Blocks' }, inwardIssue: { key: 'PAY-63' } }] }),
      issue('PAY-5', { issuelinks: [blockedBy('PAY-64', 'done')] }),
    ], current);
    expect(result.candidates.map(c => c.key)).toEqual(['PAY-5']);
    expect(result.partial).toBe(true);
  });

  it('a known open incoming blocker is a deliberate skip, not missing data', () => {
    expect(rankRecovery([
      issue('PAY-1', { issuelinks: [blockedBy('PAY-60', 'new')] }),
      issue('PAY-2', { issuelinks: [blockedBy('PAY-61', 'indeterminate'), blockedBy('PAY-62', 'mystery')] }),
    ], current)).toEqual({ candidates: [], partial: false });
  });

  it('excludes missing or malformed links but accepts an empty list', () => {
    const missing = issue('PAY-1');
    delete (missing.fields as Raw).issuelinks;
    const result = rankRecovery([
      missing,
      issue('PAY-2', { issuelinks: null }),
      issue('PAY-3', { issuelinks: [{ type: { name: 'Blocks' } }] }),
      issue('PAY-4', { issuelinks: [{ outwardIssue: linked('PAY-70', 'new') }] }),
      issue('PAY-5', { issuelinks: [{ ...blocks('PAY-71', 'new'), inwardIssue: linked('PAY-72', 'done') }] }),
      issue('PAY-6', { issuelinks: [] }),
    ], current);
    expect(result.candidates.map(c => c.key)).toEqual(['PAY-6']);
    expect(result.partial).toBe(true);
  });

  it('counts only distinct open outward Blocks links as impact', () => {
    const [row] = rankRecovery([issue('PAY-1', {
      issuelinks: [
        blocks('PAY-80', 'new'), blocks('PAY-80', 'new'), blocks('PAY-81', 'indeterminate'),
        blocks('PAY-82', 'done'), blocks('PAY-83', 'mystery'), relates('PAY-84'),
      ],
    })], current).candidates;
    expect(row.unblocks).toBe(2);
  });

  it('prefers the same owner, then impact, then priority, then in-progress, then issue order', () => {
    expect(keys([
      issue('PAY-10', { assignee: null, issuelinks: [blocks('PAY-90', 'new'), blocks('PAY-91', 'new')] }),
      issue('PAY-9', { priority: { name: 'Low' } }),
      issue('PAY-8', { priority: { name: 'Highest' } }),
      issue('PAY-7', { issuelinks: [blocks('PAY-92', 'new')] }),
      issue('PAY-6', { issuelinks: [blocks('PAY-42', 'indeterminate')] }),
      issue('PAY-5', { status: status('indeterminate') }),
      issue('PAY-4'),
    ])).toEqual(['PAY-6', 'PAY-7', 'PAY-8', 'PAY-5', 'PAY-4']);
  });

  it('explains a blocker on the selected issue and keeps the reason short', () => {
    const [row] = rankRecovery([issue('PAY-6', {
      status: status('indeterminate'), priority: null, issuelinks: [blocks('PAY-42', 'indeterminate')],
    })], current).candidates;
    expect(row.priority).toBe('None');
    expect(row.reason).toBe('Assigned to the same developer and in progress. Clears a blocker on PAY-42. No priority set.');
  });

  it('bounds the result to the best five', () => {
    const many = Array.from({ length: 9 }, (_, i) => issue('PAY-' + (i + 1)));
    expect(keys(many)).toEqual(['PAY-1', 'PAY-2', 'PAY-3', 'PAY-4', 'PAY-5']);
  });

  it('fails closed on malformed input', () => {
    expect(rankRecovery(null as unknown as unknown[], current)).toEqual({ candidates: [], partial: true });
    const result = rankRecovery([null, 'PAY-1', { key: 'PAY-2' }, issue('PAY-3', { summary: 7 }),
      issue('PAY-4', { priority: 'High' }), { ...issue('PAY-5'), key: 5 }, issue('PAY-6')], current);
    expect(result.candidates.map(c => c.key)).toEqual(['PAY-6']);
    expect(result.partial).toBe(true);
  });

  it('reads a full Jira search response issue list', () => {
    const body = {
      isLast: true,
      issues: [
        issue('PAY-12', { priority: { name: 'High', id: '2' }, issuelinks: [
          { id: '300', type: { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            outwardIssue: linked('PAY-42', 'indeterminate') },
          { id: '301', type: { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            inwardIssue: linked('PAY-2', 'done') },
        ] }),
      ],
    };
    const result = rankRecovery(body.issues, current);
    expect(result.partial).toBe(false);
    expect(result.candidates[0]).toMatchObject({ key: 'PAY-12', unblocks: 1, priority: 'High' });
  });
});
