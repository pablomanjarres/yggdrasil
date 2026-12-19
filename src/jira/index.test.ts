import { beforeEach, describe, expect, it, vi } from 'vitest';
import { evaluate, validatePlugin } from '../core';
import blockerOwners from '../../plugins/blocker-owners.json';
import unassignedHandoffs from '../../plugins/unassigned-handoffs.json';
import { JiraReadError, createLinkReader, readLinks } from './index';

import { reply, linked, blocks, relates, pay42Links, rootBody, allSearch, fakeJira } from './tests/fixtures';

const forge = vi.hoisted(() => ({ requestJira: vi.fn() }));

vi.mock('@forge/api', () => ({
  route: (parts: TemplateStringsArray, ...values: unknown[]) =>
    parts.reduce((path, part, i) => path + part + (i < values.length ? encodeURIComponent(String(values[i])) : ''), ''),
  default: { asUser: () => ({ requestJira: forge.requestJira }), asApp: () => ({ requestJira: vi.fn() }) },
}));

describe('readLinks', () => {
  beforeEach(() => forge.requestJira.mockReset());

  it('normalizes PAY-42 links with directions, status categories and assignees', async () => {
    const { read, paths } = fakeJira();
    const result = await read('PAY-42');

    expect(result.issue).toEqual({ key: 'PAY-42', summary: 'Checkout ready', status: 'Ready', statusCategory: 'new' });
    expect(result.partial).toBe(false);
    expect(result.reasons).toEqual([]);
    expect(result.facts.map((f) => [f.key, f.direction, f.statusCategory, f.assignee])).toEqual([
      ['PAY-7', 'blockedBy', 'indeterminate', 'Ada'],
      ['PAY-8', 'blockedBy', 'new', null],
      ['PAY-9', 'blockedBy', 'done', 'Ada'],
      ['PAY-10', 'blocks', 'new', null],
      ['PAY-11', 'other', 'new', null],
    ]);
    expect(result.facts[0]).toEqual({
      id: '7',
      key: 'PAY-7',
      direction: 'blockedBy',
      status: 'Open',
      statusCategory: 'indeterminate',
      summary: 'PAY-7 now',
      assignee: 'Ada',
    });
    expect(paths).toContain('/rest/api/3/issue/PAY-42?fields=summary,status,issuelinks');
    const search = paths.find((p) => p.startsWith('/rest/api/3/search/jql'));
    expect(decodeURIComponent(search ?? '')).toBe(
      '/rest/api/3/search/jql?jql=id in (7,8,9,10,11)&fields=summary,status,assignee,issuelinks&maxResults=20',
    );
  });

  it('feeds the core evaluator the PAY-42 acceptance results', async () => {
    const { read } = fakeJira();
    const { facts } = await read('PAY-42');
    const run = (input: unknown) => {
      const checked = validatePlugin(input);
      if (!checked.ok) throw new Error(checked.errors.join('; '));
      return evaluate(checked.plugin, facts);
    };
    const owners = run(blockerOwners);
    expect(owners.partial).toBe(false);
    expect(owners.rows.map((row) => row.key)).toEqual(['PAY-7', 'PAY-8']);
    const handoffs = run(unassignedHandoffs);
    expect(handoffs.count).toBe(1);
    expect(handoffs.rows.map((row) => row.key)).toEqual(['PAY-10']);
  });

  it('only issues single-argument reads, so no method or body can be sent', async () => {
    const { read, request } = fakeJira();
    await read('PAY-42');
    expect(request).toHaveBeenCalledTimes(3);
    for (const call of request.mock.calls) expect(call).toHaveLength(1);
  });

  it('reads through the current user', async () => {
    forge.requestJira.mockImplementation((path: unknown) => {
      const url = String(path);
      if (url.startsWith('/rest/api/3/issueLinkType')) return Promise.resolve(reply(200, { issueLinkTypes: [blocks] }));
      if (url.startsWith('/rest/api/3/search/jql')) return Promise.resolve(reply(200, { issues: allSearch }));
      return Promise.resolve(reply(200, rootBody()));
    });
    const result = await readLinks('PAY-42');
    expect(forge.requestJira).toHaveBeenCalledTimes(3);
    expect(result.facts).toHaveLength(5);
  });

  it('skips the search when the issue has no links', async () => {
    const { read, paths } = fakeJira({ root: reply(200, rootBody([])) });
    const result = await read('PAY-42');
    expect(result).toMatchObject({ facts: [], partial: false, reasons: [] });
    expect(paths.some((p) => p.includes('search'))).toBe(false);
  });

  it('hides details of a linked issue the user can no longer read', async () => {
    const visible = allSearch.filter((issue) => issue.key !== 'PAY-8');
    const { read } = fakeJira({ search: reply(200, { issues: visible }) });
    const result = await read('PAY-42');
    expect(result.partial).toBe(true);
    expect(result.reasons).toEqual(['linked-issue-unavailable']);
    expect(result.facts[1]).toEqual({ id: '8', key: 'PAY-8', direction: 'blockedBy' });
    expect(JSON.stringify(result.reasons)).not.toContain('PAY-8');
  });

  it('keeps embedded status but leaves assignees unknown when the linked read is rate limited', async () => {
    const { read } = fakeJira({ search: reply(429) });
    const result = await read('PAY-42');
    expect(result).toMatchObject({ partial: true, reasons: ['rate-limited'] });
    expect(result.facts[2]).toEqual({
      id: '9',
      key: 'PAY-9',
      direction: 'blockedBy',
      status: 'Done',
      statusCategory: 'done',
      summary: 'Old cleanup',
    });
    expect(result.facts.every((f) => f.assignee === undefined)).toBe(true);
  });

  it('marks a failed linked read partial', async () => {
    const { read } = fakeJira({ search: reply(500) });
    expect(await read('PAY-42')).toMatchObject({ partial: true, reasons: ['linked-read-failed'] });
  });

  it('treats a hidden assignee field as unknown, not unassigned', async () => {
    const issues = allSearch.map(({ id, key, fields }) => ({ id, key, fields: { summary: fields.summary, status: fields.status } }));
    const { read } = fakeJira({ search: reply(200, { issues }) });
    const result = await read('PAY-42');
    expect(result.facts.every((f) => !('assignee' in f))).toBe(true);
  });

  it('caps reads at 20 links and labels the result partial', async () => {
    const many = Array.from({ length: 23 }, (_, i) => ({
      type: blocks,
      inwardIssue: linked(String(100 + i), `PAY-${100 + i}`, 'Upstream', 'new'),
    }));
    const { read, paths } = fakeJira({ root: reply(200, rootBody(many)), search: reply(200, { issues: [] }) });
    const result = await read('PAY-42');
    expect(result.facts).toHaveLength(20);
    expect(result.partial).toBe(true);
    expect(result.reasons).toEqual(['links-capped', 'linked-issue-unavailable']);
    const search = decodeURIComponent(paths.find((p) => p.includes('search')) ?? '');
    expect(search).toContain('100,');
    expect(search).not.toContain('120');
  });

  it('guesses no direction when the Blocks link type is missing', async () => {
    const { read } = fakeJira({ types: reply(200, { issueLinkTypes: [relates] }) });
    const result = await read('PAY-42');
    expect(result.facts.every((f) => f.direction === 'other')).toBe(true);
    expect(result).toMatchObject({ partial: true, reasons: ['blocks-link-type-missing'] });
  });

  it('matches Blocks by exact type name only', async () => {
    const lookalike = { name: 'Blocks release', inward: 'is blocked by', outward: 'blocks' };
    const links = [{ type: lookalike, inwardIssue: linked('7', 'PAY-7', 'Ledger API', 'indeterminate') }];
    const { read } = fakeJira({ root: reply(200, rootBody(links)) });
    expect((await read('PAY-42')).facts[0]?.direction).toBe('other');
  });

  it('uses the embedded link type when the type list is unreadable', async () => {
    const { read } = fakeJira({ types: reply(403) });
    const result = await read('PAY-42');
    expect(result.partial).toBe(false);
    expect(result.facts[0]?.direction).toBe('blockedBy');
  });

  it('marks unreadable link entries partial', async () => {
    const links = [...pay42Links, { type: blocks, inwardIssue: { key: 'PAY-12' } }];
    const { read } = fakeJira({ root: reply(200, rootBody(links)) });
    const result = await read('PAY-42');
    expect(result.facts).toHaveLength(5);
    expect(result.reasons).toEqual(['link-unreadable']);
  });

  it.each([
    [403, 'denied'],
    [401, 'denied'],
    [404, 'not-found'],
    [429, 'rate-limited'],
    [503, 'unavailable'],
  ] as const)('raises %i on the root issue as %s', async (code, expected) => {
    const { read } = fakeJira({ root: reply(code) });
    await expect(read('PAY-42')).rejects.toMatchObject({ name: 'JiraReadError', code: expected });
  });

  it('raises unavailable when the root request throws', async () => {
    const read = createLinkReader(() => Promise.reject(new Error('network')));
    await expect(read('PAY-42')).rejects.toBeInstanceOf(JiraReadError);
  });

  it.each(['', 'PAY', 'PAY-0', '../PAY-1', 'PAY-1?x=1', 'PAY-1\n'])('rejects the key %j before any request', async (key) => {
    const { read, request } = fakeJira();
    await expect(read(key)).rejects.toMatchObject({ code: 'invalid-key' });
    expect(request).not.toHaveBeenCalled();
  });
});
