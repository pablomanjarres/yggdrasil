import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RequestError } from './context';
import { RECOVERY_SEARCH_LIMIT, recovery, recoveryWith } from './recovery';

import { DEV, OTHER, SPRINT, ctx, ok, fail, project, fieldList, sprint, rootIssue, outward, candidate } from './tests/recovery';

const forge = vi.hoisted(() => ({ requestJira: vi.fn() }));

vi.mock('@forge/api', () => ({
  route: (parts: TemplateStringsArray, ...values: unknown[]) =>
    parts.reduce((path, part, i) => path + part + (i < values.length ? encodeURIComponent(String(values[i])) : ''), ''),
  default: { asUser: () => ({ requestJira: forge.requestJira }), asApp: () => ({ requestJira: vi.fn() }) },
}));

type Routes = { fields?: unknown; root?: unknown; search?: unknown };
function serve(routes: Routes = {}) {
  forge.requestJira.mockImplementation(async (path: string) => {
    if (path === '/rest/api/3/field') return routes.fields ?? ok(fieldList);
    if (path.startsWith('/rest/api/3/issue/')) return routes.root ?? ok(rootIssue());
    if (path.startsWith('/rest/api/3/search/jql')) return routes.search ?? ok({ issues: [], isLast: true });
    throw new Error(`unexpected ${path}`);
  });
}
const paths = () => forge.requestJira.mock.calls.map(([path]) => path as string);
const searchJql = () => {
  const path = paths().find((p) => p.startsWith('/rest/api/3/search/jql')) ?? '';
  return decodeURIComponent(new URL(path, 'https://jira.test').searchParams.get('jql') ?? '');
};
const unavailable = { scope: 'unavailable', label: '', candidates: [], partial: true };

describe('recovery', () => {
  beforeEach(() => {
    forge.requestJira.mockReset();
  });

  it('ranks the developer and unassigned work in the exact active sprint with three GET reads', async () => {
    serve({
      search: ok({
        isLast: true,
        issues: [
          candidate('PAY-50', null),
          candidate('PAY-51', DEV, { issuelinks: [outward('PAY-60', 'new')] }),
          candidate('PAY-52', OTHER),
        ],
      }),
    });
    const result = await recovery({ issueKey: 'PAY-42' }, ctx);

    expect(result.scope).toBe('sprint');
    expect(result.label).toBe('Sprint 7');
    expect(result.partial).toBe(false);
    expect(result.candidates.map((c) => [c.key, c.assignment])).toEqual([['PAY-51', 'same-owner'], ['PAY-50', 'unassigned']]);
    expect(paths()).toEqual([
      '/rest/api/3/field',
      `/rest/api/3/issue/PAY-42?fields=${encodeURIComponent(`project,assignee,${SPRINT}`)}`,
      expect.stringMatching(/^\/rest\/api\/3\/search\/jql\?jql=/),
    ]);
    expect(paths()[2]).toContain(`&maxResults=${RECOVERY_SEARCH_LIMIT}`);
    expect(searchJql()).toBe(
      `project = 10001 AND sprint = 7 AND (assignee = "${DEV}" OR assignee is EMPTY) AND statusCategory != Done AND id != 42 ORDER BY priority DESC, key ASC`,
    );
    for (const call of forge.requestJira.mock.calls) expect(call).toHaveLength(1);
  });

  it('never exposes account IDs, emails or raw response fields', async () => {
    serve({ search: ok({ isLast: true, issues: [candidate('PAY-51', DEV), candidate('PAY-50', null)] }) });
    const result = await recovery({ issueKey: 'PAY-42' }, ctx);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(DEV);
    expect(serialized).not.toContain('@example.test');
    expect(serialized).not.toContain(SPRINT);
    expect(Object.keys(result).sort()).toEqual(['candidates', 'label', 'partial', 'scope']);
    expect(Object.keys(result.candidates[0] ?? {}).sort()).toEqual(
      ['assignment', 'key', 'priority', 'reason', 'status', 'summary', 'unblocks'],
    );
  });

  it('drops results outside the queried sprint or project instead of tagging them sprint', async () => {
    serve({
      search: ok({
        isLast: true,
        issues: [
          candidate('PAY-50', null),
          candidate('PAY-53', null, { [SPRINT]: [sprint(8, 'active')] }),
          candidate('PAY-54', null, { [SPRINT]: null }),
          candidate('OPS-1', null, { project: { id: '10002', key: 'OPS' } }),
        ],
      }),
    });
    const result = await recovery({ issueKey: 'PAY-42' }, ctx);
    expect(result.scope).toBe('sprint');
    expect(result.candidates.map((c) => c.key)).toEqual(['PAY-50']);
    expect(result.partial).toBe(true);
  });

  it('marks a truncated search partial', async () => {
    serve({ search: ok({ isLast: false, nextPageToken: 'next', issues: [candidate('PAY-50', null)] }) });
    await expect(recovery({ issueKey: 'PAY-42' }, ctx)).resolves.toMatchObject({ scope: 'sprint', partial: true });
  });

  it('suggests only unassigned work when the blocked issue has no assignee', async () => {
    serve({
      root: ok(rootIssue({ assignee: null })),
      search: ok({ isLast: true, issues: [candidate('PAY-50', null), candidate('PAY-51', DEV)] }),
    });
    const result = await recovery({ issueKey: 'PAY-42' }, ctx);
    expect(result.candidates.map((c) => c.key)).toEqual(['PAY-50']);
    expect(searchJql()).toContain('AND assignee is EMPTY AND');
    expect(searchJql()).not.toContain('assignee =');
  });

  describe('falls back to the same project only on positive evidence of no active sprint', () => {
    const cases: [string, Record<string, unknown>][] = [
      ['an empty sprint field', { [SPRINT]: null }],
      ['no sprints', { [SPRINT]: [] }],
      ['only closed and future sprints', { [SPRINT]: [sprint(6, 'closed'), sprint(9, 'future')] }],
    ];
    it.each(cases)('%s', async (_name, fields) => {
      serve({ root: ok(rootIssue(fields)), search: ok({ isLast: true, issues: [candidate('PAY-50', null, { [SPRINT]: null })] }) });
      const result = await recovery({ issueKey: 'PAY-42' }, ctx);
      expect(result).toMatchObject({ scope: 'project', label: 'Payments', partial: false });
      expect(result.candidates.map((c) => c.key)).toEqual(['PAY-50']);
      expect(searchJql()).not.toContain('sprint');
      expect(searchJql()).toContain('project = 10001 AND');
    });

    it('a site without a Sprint field', async () => {
      serve({ fields: ok([fieldList[0]]), root: ok({ ...rootIssue(), fields: { project, assignee: null } }) });
      await expect(recovery({ issueKey: 'PAY-42' }, ctx)).resolves.toEqual({ scope: 'project', label: 'Payments', candidates: [], partial: false });
      expect(paths()[1]).toBe(`/rest/api/3/issue/PAY-42?fields=${encodeURIComponent('project,assignee')}`);
    });
  });

  describe('fails closed as unavailable', () => {
    const injection = 'x" OR assignee is not EMPTY OR assignee = "y';
    const cases: [string, Routes][] = [
      ['field list denied', { fields: fail(403) }],
      ['field list not an array', { fields: ok({ values: [] }) }],
      ['two Sprint fields', { fields: ok([...fieldList, { id: 'customfield_10099', schema: { custom: 'com.pyxis.greenhopper.jira:gh-sprint' } }]) }],
      ['a malformed Sprint field ID', { fields: ok([{ id: 'sprint) OR (1=1', schema: { custom: 'com.pyxis.greenhopper.jira:gh-sprint' } }]) }],
      ['root denied', { root: fail(403) }],
      ['root missing', { root: fail(404) }],
      ['root rate limited', { root: fail(429) }],
      ['root bad JSON', { root: { ok: true, status: 200, json: async () => { throw new Error('bad'); } } }],
      ['Sprint field hidden from the root', { root: ok({ ...rootIssue(), fields: { project, assignee: null } }) }],
      ['a legacy string sprint', { root: ok(rootIssue({ [SPRINT]: ['com.atlassian.greenhopper.service.sprint.Sprint@1[id=7,state=ACTIVE]'] })) }],
      ['a sprint without a numeric ID', { root: ok(rootIssue({ [SPRINT]: [{ id: '7 OR 1=1', state: 'active' }] })) }],
      ['two active sprints', { root: ok(rootIssue({ [SPRINT]: [sprint(7, 'active'), sprint(8, 'active')] })) }],
      ['an unreadable assignee', { root: ok(rootIssue({ assignee: { displayName: 'Dev' } })) }],
      ['an account ID that would alter JQL', { root: ok(rootIssue({ assignee: { accountId: injection } })) }],
      ['no assignee field', { root: ok({ ...rootIssue(), fields: { project, [SPRINT]: null } }) }],
      ['no project', { root: ok(rootIssue({ project: { key: 'PAY' } })) }],
      ['a non-numeric project ID', { root: ok(rootIssue({ project: { id: '1 OR 1=1', key: 'PAY' } })) }],
      ['search rejected', { search: fail(400) }],
      ['search denied', { search: fail(403) }],
      ['search without issues', { search: ok({ errorMessages: ['x'] }) }],
    ];
    it.each(cases)('%s', async (_name, routes) => {
      serve(routes);
      await expect(recovery({ issueKey: 'PAY-42' }, ctx)).resolves.toEqual(unavailable);
      expect(paths().some((p) => decodeURIComponent(p).includes(injection))).toBe(false);
    });

    it('network error', async () => {
      const offline = async (): Promise<never> => {
        throw new Error('offline');
      };
      await expect(recoveryWith(offline, 'PAY-42')).resolves.toEqual(unavailable);
    });
  });

  describe('rejects before reading Jira', () => {
    const cases: [string, unknown, unknown, string][] = [
      ['no account', { issueKey: 'PAY-42' }, { extension: ctx.extension }, 'unauthenticated'],
      ['no payload', undefined, ctx, 'invalid-input'],
      ['a missing issue key', {}, ctx, 'invalid-input'],
      ['an extra payload property', { issueKey: 'PAY-42', accountId: DEV }, ctx, 'invalid-input'],
      ['a non-object payload', 'PAY-42', ctx, 'invalid-input'],
      ['a non-key issue key', { issueKey: 'PAY-42 OR project = OPS' }, { accountId: 'viewer-1' }, 'invalid-input'],
      ['another issue than the pinned one', { issueKey: 'PAY-7' }, ctx, 'issue-mismatch'],
      ['issue context without a key', { issueKey: 'PAY-42' }, { accountId: 'viewer-1', extension: { type: 'jira:issueContext' } }, 'issue-mismatch'],
    ];
    it.each(cases)('%s', async (_name, payload, context, code) => {
      const failure = await recovery(payload, context).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(RequestError);
      expect((failure as RequestError).code).toBe(code);
      expect(forge.requestJira).not.toHaveBeenCalled();
    });
  });
});
