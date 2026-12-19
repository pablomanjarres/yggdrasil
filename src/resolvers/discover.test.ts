import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JiraReadError } from '../jira';
import { RequestError } from './context';
import { DISCOVER_JQL, discover, discoverWith } from './discover';

const forge = vi.hoisted(() => ({ requestJira: vi.fn() }));

vi.mock('@forge/api', () => ({
  route: (parts: TemplateStringsArray, ...values: unknown[]) =>
    parts.reduce((path, part, i) => path + part + (i < values.length ? encodeURIComponent(String(values[i])) : ''), ''),
  default: { asUser: () => ({ requestJira: forge.requestJira }), asApp: () => ({ requestJira: vi.fn() }) },
}));

const ctx = { accountId: 'acc-1', extension: { type: 'jira:globalPage' } };
const status = (category: string) => ({ name: category, statusCategory: { key: category } });
const linked = (id: string, key: string, category?: string) => ({
  id,
  key,
  fields: category === undefined ? { summary: key } : { summary: key, status: status(category) },
});
const outward = (id: string, key: string, category?: string, type = 'Blocks') => ({
  type: { name: type },
  outwardIssue: linked(id, key, category),
});
const inward = (id: string, key: string, category = 'new') => ({
  type: { name: 'Blocks' },
  inwardIssue: linked(id, key, category),
});
const issue = (key: string, links: unknown[], category = 'indeterminate') => ({
  id: key.replace(/\D/g, ''),
  key,
  fields: { summary: `${key} summary`, status: status(category), issuelinks: links },
});
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

describe('discover', () => {
  beforeEach(() => forge.requestJira.mockReset());

  it('finds work in active sprints by the number of open incoming blockers', async () => {
    forge.requestJira.mockResolvedValue(ok({issues:[
      issue('PAY-1', [outward('2','PAY-2','new')]),
      issue('PAY-2', [inward('1','PAY-1'), inward('3','PAY-3','done')]),
      issue('PAY-4', [inward('1','PAY-1'), inward('2','PAY-2')]),
    ]}));
    await expect(discover({mode:'sprint'}, ctx)).resolves.toEqual([
      {key:'PAY-4', summary:'PAY-4 summary', count:2},
      {key:'PAY-2', summary:'PAY-2 summary', count:1},
    ]);
    expect(decodeURIComponent(forge.requestJira.mock.calls[0]![0])).toContain('sprint in openSprints()');
    await expect(discover({mode:'other'}, ctx)).rejects.toThrow('invalid-input');
  });

  it('issues one read-only search and ranks the top three by distinct open outward blocks', async () => {
    forge.requestJira.mockResolvedValue(
      ok({
        issues: [
          issue('PAY-1', [outward('11', 'PAY-11', 'new')]),
          issue('PAY-2', [
            outward('21', 'PAY-21', 'new'),
            outward('21', 'PAY-21', 'new'),
            outward('22', 'PAY-22', 'indeterminate'),
            outward('23', 'PAY-23', 'done'),
            inward('24', 'PAY-24'),
            inward('25', 'PAY-25'),
            outward('26', 'PAY-26', 'new', 'Relates'),
          ]),
          issue('PAY-3', [outward('31', 'PAY-31', 'new'), outward('32', 'PAY-32', 'new'), outward('33', 'PAY-33', 'new')]),
          issue('PAY-4', [inward('41', 'PAY-41'), inward('42', 'PAY-42')]),
          issue('PAY-5', [outward('51', 'PAY-51', 'new')]),
        ],
      }),
    );

    await expect(discover(undefined, ctx)).resolves.toEqual([
      { key: 'PAY-3', summary: 'PAY-3 summary', count: 3 },
      { key: 'PAY-2', summary: 'PAY-2 summary', count: 2 },
      { key: 'PAY-1', summary: 'PAY-1 summary', count: 1 },
    ]);
    expect(forge.requestJira).toHaveBeenCalledTimes(1);
    const [path] = forge.requestJira.mock.calls[0] as [string];
    expect(path).toBe(
      `/rest/api/3/search/jql?jql=${encodeURIComponent(DISCOVER_JQL)}&fields=summary,status,issuelinks&maxResults=40`,
    );
    expect(forge.requestJira.mock.calls[0]).toHaveLength(1);
  });

  it('counts only issues blocked from this side, so JQL matches on the inward side never count', async () => {
    forge.requestJira.mockResolvedValue(ok({ issues: [issue('PAY-4', [inward('41', 'PAY-41'), inward('42', 'PAY-42')])] }));
    await expect(discover({}, ctx)).resolves.toEqual([]);
  });

  it('skips invalid keys, done or unknown roots, and unreadable or unknown-status links', async () => {
    forge.requestJira.mockResolvedValue(
      ok({
        issues: [
          issue('not a key', [outward('1', 'PAY-1', 'new')]),
          { key: 'PAY-6', fields: { summary: 'no status', issuelinks: [outward('61', 'PAY-61', 'new')] } },
          issue('PAY-7', [outward('71', 'PAY-71', 'new')], 'done'),
          issue('PAY-8', [
            outward('81', 'PAY-81'),
            outward('82', 'bad key', 'new'),
            { type: { name: 'Blocks' }, outwardIssue: { key: 'PAY-83' } },
            outward('84', 'PAY-84', 'mystery'),
          ]),
          issue('PAY-9', [outward('91', 'PAY-91', 'new')]),
          issue('PAY-9', [outward('91', 'PAY-91', 'new')]),
          null,
          'junk',
        ],
      }),
    );
    await expect(discover(null, ctx)).resolves.toEqual([{ key: 'PAY-9', summary: 'PAY-9 summary', count: 1 }]);
  });

  it('returns only key, summary and count', async () => {
    forge.requestJira.mockResolvedValue(ok({ issues: [issue('PAY-1', [outward('11', 'PAY-11', 'new')])] }));
    const [first] = await discover(undefined, ctx);
    expect(Object.keys(first ?? {}).sort()).toEqual(['count', 'key', 'summary']);
  });

  it('returns [] when nothing visible blocks open work', async () => {
    forge.requestJira.mockResolvedValue(ok({ issues: [] }));
    await expect(discover(undefined, ctx)).resolves.toEqual([]);
  });

  it('works without an extension type on the context', async () => {
    forge.requestJira.mockResolvedValue(ok({ issues: [] }));
    await expect(discover(undefined, { accountId: 'acc-1' })).resolves.toEqual([]);
  });

  describe('rejects before reading Jira', () => {
    const cases: [string, unknown, unknown, string][] = [
      ['no account', undefined, { extension: { type: 'jira:globalPage' } }, 'unauthenticated'],
      ['empty account', undefined, { accountId: '' }, 'unauthenticated'],
      ['an extra payload property', { accountId: 'other' }, ctx, 'invalid-input'],
      ['a non-object payload', 'PAY-1', ctx, 'invalid-input'],
      ['an issue-pinned context', undefined, { accountId: 'a', extension: { type: 'jira:issueContext', issue: { key: 'PAY-1' } } }, 'issue-mismatch'],
      ['issue context without a key', undefined, { accountId: 'a', extension: { type: 'jira:issueContext' } }, 'issue-mismatch'],
      ['a pinned issue on another module', undefined, { accountId: 'a', extension: { issue: { key: 'PAY-1' } } }, 'issue-mismatch'],
      ['another module type', undefined, { accountId: 'a', extension: { type: 'jira:projectPage' } }, 'issue-mismatch'],
    ];
    it.each(cases)('%s', async (_name, payload, context, code) => {
      const failure = await discover(payload, context).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(RequestError);
      expect((failure as RequestError).code).toBe(code);
      expect(forge.requestJira).not.toHaveBeenCalled();
    });
  });

  describe('API failures throw instead of returning []', () => {
    const cases: [string, () => unknown, string][] = [
      ['denied', () => ({ ok: false, status: 403, json: async () => ({}) }), 'denied'],
      ['unauthorized', () => ({ ok: false, status: 401, json: async () => ({}) }), 'denied'],
      ['rate limited', () => ({ ok: false, status: 429, json: async () => ({}) }), 'rate-limited'],
      ['server error', () => ({ ok: false, status: 500, json: async () => ({}) }), 'unavailable'],
      ['bad JSON', () => ({ ok: true, status: 200, json: async () => { throw new Error('bad'); } }), 'unavailable'],
      ['no issues array', () => ok({ errorMessages: ['x'] }), 'unavailable'],
    ];
    it.each(cases)('%s', async (_name, response, code) => {
      forge.requestJira.mockResolvedValue(response());
      const failure = await discover(undefined, ctx).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(JiraReadError);
      expect((failure as JiraReadError).code).toBe(code);
    });

    it('network error', async () => {
      const offline = async (): Promise<never> => {
        throw new Error('offline');
      };
      const failure = await discoverWith(offline).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(JiraReadError);
      expect((failure as JiraReadError).code).toBe('unavailable');
    });
  });
});
