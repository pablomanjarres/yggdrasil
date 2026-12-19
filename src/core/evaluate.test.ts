import { describe, expect, it } from 'vitest';
import blockerOwnersInput from '../../plugins/blocker-owners.json';
import unassignedHandoffsInput from '../../plugins/unassigned-handoffs.json';
import { evaluate, validatePlugin, type Fact, type Plugin } from './index';

function load(input: unknown): Plugin {
  const result = validatePlugin(input);
  if (!result.ok) throw new Error(result.errors.join('; '));
  return result.plugin;
}

const blockerOwners = load(blockerOwnersInput);
const unassignedHandoffs = load(unassignedHandoffsInput);

// The links of PAY-42 from the acceptance scenario, deliberately out of order.
const pay42: Fact[] = [
  { id: '10011', key: 'PAY-11', direction: 'other', statusCategory: 'new', status: 'To Do', assignee: null, summary: 'Update docs' },
  { id: '10010', key: 'PAY-10', direction: 'blocks', statusCategory: 'new', status: 'To Do', assignee: null, summary: 'Ship refund email' },
  { id: '10009', key: 'PAY-9', direction: 'blockedBy', statusCategory: 'done', status: 'Done', assignee: 'Ada', summary: 'Old schema' },
  { id: '10008', key: 'PAY-8', direction: 'blockedBy', statusCategory: 'new', status: 'To Do', assignee: null, summary: 'Ledger export' },
  { id: '10007', key: 'PAY-7', direction: 'blockedBy', statusCategory: 'indeterminate', status: 'In Progress', assignee: 'Ada', summary: 'Card vault' },
];

describe('evaluate on PAY-42', () => {
  it('lists Blocker owners as key, assignee and status', () => {
    const result = evaluate(blockerOwners, pay42);
    expect(result).toEqual({
      rows: [
        { key: 'PAY-7', assignee: 'Ada', status: 'In Progress' },
        { key: 'PAY-8', assignee: null, status: 'To Do' },
      ],
      count: 2,
      partial: false,
    });
    expect(result.rows.map((row) => Object.keys(row))).toEqual([
      ['key', 'assignee', 'status'],
      ['key', 'assignee', 'status'],
    ]);
  });

  it('counts one Unassigned handoff that expands to PAY-10', () => {
    expect(evaluate(unassignedHandoffs, pay42)).toEqual({
      rows: [{ key: 'PAY-10', summary: 'Ship refund email' }],
      count: 1,
      partial: false,
    });
  });

  it('never matches the done blocker or the relates-to link', () => {
    const anyLink = { ...blockerOwners, relation: 'any', status: 'any' } satisfies Plugin;
    const keys = (plugin: Plugin) => evaluate(plugin, pay42).rows.map((row) => row.key);
    expect(keys(blockerOwners)).not.toContain('PAY-9');
    expect(keys({ ...anyLink, status: 'open' })).not.toContain('PAY-9');
    expect(keys(blockerOwners)).not.toContain('PAY-11');
    expect(keys(unassignedHandoffs)).not.toContain('PAY-11');
  });

  it('matches every direction and status only when the plugin allows any', () => {
    const anyLink = { ...blockerOwners, relation: 'any', status: 'any' } satisfies Plugin;
    expect(evaluate(anyLink, pay42).rows.map((row) => row.key)).toEqual(['PAY-7', 'PAY-8', 'PAY-9', 'PAY-10', 'PAY-11']);
  });

  it('dedupes by issue ID and sorts by project, then issue number', () => {
    const plugin = { ...unassignedHandoffs, relation: 'any', fields: ['key'] } satisfies Plugin;
    const facts: Fact[] = [
      ...pay42,
      { ...pay42[3], direction: 'other' },
      { id: '20002', key: 'ABC-2', direction: 'blocks', statusCategory: 'new', assignee: null },
    ];
    expect(evaluate(plugin, facts)).toEqual({
      rows: [{ key: 'ABC-2' }, { key: 'PAY-8' }, { key: 'PAY-10' }, { key: 'PAY-11' }],
      count: 4,
      partial: false,
    });
  });

  it('keeps fields in the requested order', () => {
    const plugin = { ...blockerOwners, fields: ['status', 'key'] } satisfies Plugin;
    expect(evaluate(plugin, pay42).rows.map((row) => Object.keys(row))).toEqual([
      ['status', 'key'],
      ['status', 'key'],
    ]);
  });
});

describe('evaluate with unknown data', () => {
  it('marks an unknown status partial and never counts it', () => {
    const facts: Fact[] = [...pay42, { id: '10012', key: 'PAY-12', direction: 'blockedBy', assignee: 'Lin' }];
    const result = evaluate(blockerOwners, facts);
    expect(result.partial).toBe(true);
    expect(result.rows.map((row) => row.key)).toEqual(['PAY-7', 'PAY-8']);
    expect(result.count).toBe(2);
  });

  it('treats an unrecognized status category as unknown', () => {
    const facts: Fact[] = [{ id: '10012', key: 'PAY-12', direction: 'blockedBy', statusCategory: 'To Do', assignee: 'Lin' }];
    expect(evaluate(blockerOwners, facts)).toEqual({ rows: [], count: 0, partial: true });
  });

  it('marks an unknown assignee partial and never counts it', () => {
    const facts: Fact[] = [...pay42, { id: '10013', key: 'PAY-13', direction: 'blocks', statusCategory: 'new', summary: 'Hidden owner' }];
    const result = evaluate(unassignedHandoffs, facts);
    expect(result).toEqual({ rows: [{ key: 'PAY-10', summary: 'Ship refund email' }], count: 1, partial: true });
  });

  it('ignores unknowns that a known filter already excludes', () => {
    const facts: Fact[] = [
      { id: '10014', key: 'PAY-14', direction: 'other' },
      { id: '10015', key: 'PAY-15', direction: 'blockedBy', statusCategory: 'done' },
    ];
    expect(evaluate(blockerOwners, facts)).toEqual({ rows: [], count: 0, partial: false });
  });

  it('keeps a match with a missing display field but marks it partial', () => {
    const facts: Fact[] = [{ id: '10016', key: 'PAY-16', direction: 'blockedBy', statusCategory: 'new', assignee: null }];
    expect(evaluate(blockerOwners, facts)).toEqual({ rows: [{ key: 'PAY-16', assignee: null }], count: 1, partial: true });
  });

  it('returns an empty, complete result when nothing is linked', () => {
    expect(evaluate(blockerOwners, [])).toEqual({ rows: [], count: 0, partial: false });
  });
});
