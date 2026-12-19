import { describe, expect, it } from 'vitest';
import { decision } from './decision';
import type { Fact } from './types';

const issue = { key: 'PAY-42', summary: 'Checkout redesign', status: 'In Review' };
const input = (facts: Fact[], partial = false, reasons: string[] = []) => ({ issue, facts, partial, reasons });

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
const waiting: Fact = {
  id: '10012', key: 'PAY-12', direction: 'blocks', statusCategory: 'new',
  status: 'To Do', assignee: null, summary: 'Mobile checkout',
};
const related: Fact = {
  id: '10011', key: 'PAY-11', direction: 'other', statusCategory: 'new',
  status: 'To Do', assignee: 'Lin', summary: 'Copy review',
};

describe('decision', () => {
  it('holds the release for one assigned open blocker and names the owner action', () => {
    const result = decision(input([ada]));
    expect(result).toMatchObject({ state: 'blocked', unowned: 0, partial: false, downstream: [] });
    expect(result.blockers).toEqual([{ key: 'PAY-7', summary: 'Card vault', status: 'In Progress', assignee: 'Ada' }]);
    expect(result.brief).toBe([
      'Release check: PAY-42 · Checkout redesign (In Review)',
      'Recommendation: Hold. 1 open blocker.',
      '',
      'Blockers',
      '- PAY-7 · Card vault · In Progress · Owner: Ada',
      '',
      'Next steps',
      '- Ada: finish PAY-7 or confirm it no longer blocks PAY-42.',
      '- Run this check again before releasing PAY-42.',
    ].join('\n'));
  });

  it('counts a blocker without an owner and asks for one', () => {
    const result = decision(input([nobody, ada]));
    expect(result.state).toBe('blocked');
    expect(result.unowned).toBe(1);
    expect(result.blockers.map(row => row.key)).toEqual(['PAY-7', 'PAY-8']);
    expect(result.brief).toContain('Recommendation: Hold. 2 open blockers, 1 without an owner.');
    expect(result.brief).toContain('- PAY-8 · Ledger export · To Do · Owner: Unassigned');
    expect(result.brief).toContain('- Assign an owner to PAY-8 and agree when it will be done.');
  });

  it('treats a missing owner as unknown, not unassigned, and marks the data partial', () => {
    const { assignee: _omit, ...unknownOwner } = ada;
    const result = decision(input([unknownOwner]));
    expect(result.state).toBe('blocked');
    expect(result.unowned).toBe(0);
    expect(result.partial).toBe(true);
    expect(result.brief).toContain('- PAY-7 · Card vault · In Progress · Owner: Owner unknown');
    expect(result.brief).toContain('- Find out who owns PAY-7 in Jira.');
    expect(result.brief).toContain('Data gaps');
  });

  it('ignores closed blockers and unrelated links but never calls visible links safe', () => {
    const result = decision(input([done, related]));
    expect(result).toMatchObject({ state: 'clear', blockers: [], downstream: [], unowned: 0, partial: false });
    expect(result.brief).toContain('Recommendation: Verify before release.');
    expect(result.brief).toContain('No open blockers among the visible linked issues.');
    expect(result.brief).toContain('Jira links do not show every dependency');
    expect(result.brief).not.toMatch(/safe|ready to release|go ahead/i);
    expect(result.brief).not.toContain('PAY-9');
    expect(result.brief).not.toContain('PAY-11');
  });

  it('dedupes a blocker linked twice and groups steps per owner', () => {
    const second: Fact = { ...ada, id: '10010', key: 'PAY-10', summary: 'Refund flow', status: 'To Do', statusCategory: 'new' };
    const result = decision(input([ada, { ...ada }, second, nobody, { ...nobody }]));
    expect(result.blockers.map(row => row.key)).toEqual(['PAY-7', 'PAY-8', 'PAY-10']);
    expect(result.unowned).toBe(1);
    expect(result.brief.match(/PAY-7 · Card vault/g)).toHaveLength(1);
    expect(result.brief).toContain('- Ada: finish PAY-7 and PAY-10 or confirm they no longer block PAY-42.');
  });

  it('keeps downstream work separate and does not count it as a blocker', () => {
    const result = decision(input([waiting, done]));
    expect(result.state).toBe('clear');
    expect(result.blockers).toEqual([]);
    expect(result.unowned).toBe(0);
    expect(result.downstream).toEqual([{ key: 'PAY-12', summary: 'Mobile checkout', status: 'To Do', assignee: null }]);
    const [, tail] = result.brief.split('\nWaiting on PAY-42\n');
    expect(tail).toContain('- PAY-12 · Mobile checkout · To Do · Owner: Unassigned');
    expect(result.brief.indexOf('Waiting on PAY-42')).toBeGreaterThan(result.brief.indexOf('Next steps'));
    expect(result.brief).toContain('Tell these owners if the PAY-42 release moves.');
  });

  it('omits the downstream section when nothing waits on the issue', () => {
    expect(decision(input([ada])).brief).not.toContain('Waiting on');
  });

  it('reports unknown instead of clear when the read was partial', () => {
    const result = decision(input([done], true, ['links-capped', 'rate-limited', 'links-capped']));
    expect(result.state).toBe('unknown');
    expect(result.partial).toBe(true);
    expect(result.brief).toContain('Recommendation: Verify before release. Jira data was incomplete, so open blockers may be hidden.');
    expect(result.brief).not.toContain('No open blockers');
    expect(result.brief.match(/More links exist than were read/g)).toHaveLength(1);
    expect(result.brief).toContain('Jira limited requests. Run the check again shortly.');
  });

  it('reports unknown when an inbound link has no readable status', () => {
    const { statusCategory: _c, ...noStatus } = nobody;
    const result = decision(input([noStatus]));
    expect(result.state).toBe('unknown');
    expect(result.unowned).toBe(0);
    expect(result.brief).toContain('1 inbound link has no readable status.');
  });

  it('still holds on a known blocker when other data is partial', () => {
    const result = decision(input([ada], true, ['linked-issue-unavailable']));
    expect(result.state).toBe('blocked');
    expect(result.partial).toBe(true);
    expect(result.brief).toContain('Recommendation: Hold. 1 open blocker. Jira data was incomplete, so more may exist.');
    expect(result.brief).toContain('Some linked issues were hidden or unavailable.');
  });

  it('describes unrecognized reasons without echoing internal codes or issue ids', () => {
    const result = decision(input([ada], true, ['x-internal-code']));
    expect(result.brief).toContain('Some Jira data could not be read.');
    expect(result.brief).not.toContain('x-internal-code');
    expect(result.brief).not.toMatch(/100\d\d/);
  });

  it('keeps each row on one line and labels missing fields', () => {
    const { summary: _s, status: _t, ...bare } = ada;
    const multiline = { ...nobody, summary: 'Ledger\n  export\tfix' };
    const result = decision(input([bare, multiline]));
    expect(result.brief).toContain('- PAY-7 · Summary unavailable · Unknown status · Owner: Ada');
    expect(result.brief).toContain('- PAY-8 · Ledger export fix · To Do · Owner: Unassigned');
  });

  it('labels a source issue with missing text', () => {
    const result = decision({ ...input([]), issue: { key: 'PAY-1', summary: ' ', status: '' } });
    expect(result.brief.split('\n')[0]).toBe('Release check: PAY-1 · Summary unavailable (Unknown status)');
  });
});
