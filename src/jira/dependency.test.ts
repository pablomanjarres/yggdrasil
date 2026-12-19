import { describe, expect, it, vi } from 'vitest';
import { LINK_CAP } from './parse';
import { blocks, downstream, fakeJira, linked, relates, reply, rootBody, rootEdge, searchWith } from './tests/fixtures';

vi.mock('@forge/api', () => ({
  route: (parts: TemplateStringsArray, ...values: unknown[]) =>
    parts.reduce((path, part, i) => path + part + (i < values.length ? encodeURIComponent(String(values[i])) : ''), ''),
  default: {},
}));

const blocker = (id: string, key: string, category: string) => ({ type: blocks, inwardIssue: linked(id, key, key, category) });

async function pay10(issuelinks: unknown, category = 'new') {
  const { read, request, paths } = fakeJira({ search: searchWith(downstream(issuelinks, category)) });
  const result = await read('PAY-42');
  const fact = result.facts.find((f) => f.key === 'PAY-10');
  return { result, fact, request, paths };
}

describe('two-hop dependency evidence', () => {
  it('lists distinct visible open blockers of a downstream issue, excluding the selected issue', async () => {
    const { result, fact, request, paths } = await pay10([
      rootEdge,
      blocker('20', 'PAY-20', 'indeterminate'),
      blocker('20', 'PAY-20', 'indeterminate'),
      blocker('21', 'PAY-21', 'done'),
      blocker('24', 'PAY-24', 'new'),
      { type: relates, inwardIssue: linked('22', 'PAY-22', 'Docs', 'new') },
      { type: blocks, outwardIssue: linked('23', 'PAY-23', 'Later', 'new') },
    ]);
    expect(fact?.otherBlockers).toEqual(['PAY-20', 'PAY-24']);
    expect(result).toMatchObject({ partial: false, reasons: [] });
    expect(request).toHaveBeenCalledTimes(3);
    const search = decodeURIComponent(paths.find((p) => p.startsWith('/rest/api/3/search/jql')) ?? '');
    expect(search).toContain('fields=summary,status,assignee,issuelinks&');
  });

  it('reports an empty list when the selected issue is the only open visible blocker', async () => {
    const { fact } = await pay10([rootEdge, blocker('21', 'PAY-21', 'done')]);
    expect(fact?.otherBlockers).toEqual([]);
  });

  it('keeps only keys, never nested issue data', async () => {
    const { fact } = await pay10([rootEdge, blocker('20', 'PAY-20', 'new')]);
    expect(Object.keys(fact ?? {}).sort()).toEqual([
      'assignee',
      'direction',
      'id',
      'key',
      'otherBlockers',
      'status',
      'statusCategory',
      'summary',
    ]);
    expect(JSON.stringify(fact)).not.toContain('fields');
  });

  it('never adds the evidence to upstream or related facts', async () => {
    const { result } = await pay10([rootEdge]);
    for (const f of result.facts.filter((f) => f.key !== 'PAY-10')) expect(f).not.toHaveProperty('otherBlockers');
  });

  const many = Array.from({ length: LINK_CAP }, (_, i) => blocker(String(200 + i), `PAY-${200 + i}`, 'new'));
  it.each([
    ['links are not readable', undefined, 'new'],
    ['links are not a list', { bad: true }, 'new'],
    ['the reverse edge to the selected issue is missing', [blocker('20', 'PAY-20', 'new')], 'new'],
    ['the reverse edge names the selected id with another key', [{ type: blocks, inwardIssue: linked('42', 'PAY-99', 'x', 'new') }], 'new'],
    ['a link entry is malformed', [rootEdge, { type: blocks, inwardIssue: { key: 'PAY-20' } }], 'new'],
    ['a link type is unnamed', [rootEdge, { type: {}, inwardIssue: linked('20', 'PAY-20', 'x', 'new') }], 'new'],
    ['a blocker status is unknown', [rootEdge, { type: blocks, inwardIssue: { id: '20', key: 'PAY-20', fields: {} } }], 'new'],
    ['one id appears under two keys', [rootEdge, blocker('20', 'PAY-20', 'new'), blocker('20', 'PAY-25', 'new')], 'new'],
    ['the link list exceeds the cap', [rootEdge, ...many], 'new'],
    ['the downstream issue is done', [rootEdge], 'done'],
    ['the downstream status is unknown', [rootEdge], 'mystery'],
  ])('leaves the evidence unknown when %s', async (_, links, category) => {
    const { result, fact } = await pay10(links, category);
    expect(fact).toBeDefined();
    expect(fact).not.toHaveProperty('otherBlockers');
    expect(result.reasons).toEqual([]);
  });

  it('leaves the evidence unknown when the downstream issue is missing from the search', async () => {
    const { read } = fakeJira({ search: reply(200, { issues: [] }) });
    const result = await read('PAY-42');
    expect(result.facts.find((f) => f.key === 'PAY-10')).not.toHaveProperty('otherBlockers');
  });

  it('exposes the selected issue status category, and omits it when unknown', async () => {
    expect((await fakeJira().read('PAY-42')).issue.statusCategory).toBe('new');
    const body = rootBody();
    const unknown = { ...body, fields: { ...body.fields, status: { name: 'Ready' } } };
    const result = await fakeJira({ root: reply(200, unknown) }).read('PAY-42');
    expect(result.issue).not.toHaveProperty('statusCategory');
  });
});
