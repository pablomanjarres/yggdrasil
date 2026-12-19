import { vi } from 'vitest';
import { createLinkReader, type JiraResponse } from '../index';

export const reply = (status: number, body: unknown = {}): JiraResponse => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
});

const status = (name: string, key: string) => ({ name, statusCategory: { key } });
export const linked = (id: string, key: string, summary: string, category: string) => ({
  id,
  key,
  fields: { summary, status: status(category === 'done' ? 'Done' : 'Open', category) },
});
export const blocks = { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' };
export const relates = { name: 'Relates', inward: 'relates to', outward: 'relates to' };

export const pay42Links = [
  { type: blocks, inwardIssue: linked('7', 'PAY-7', 'Ledger API', 'indeterminate') },
  { type: blocks, inwardIssue: linked('8', 'PAY-8', 'Refund flow', 'new') },
  { type: blocks, inwardIssue: linked('9', 'PAY-9', 'Old cleanup', 'done') },
  { type: blocks, outwardIssue: linked('10', 'PAY-10', 'Release notes', 'new') },
  { type: relates, outwardIssue: linked('11', 'PAY-11', 'Docs', 'new') },
];
export const rootBody = (links: unknown[] = pay42Links) => ({
  id: '42',
  key: 'PAY-42',
  fields: { summary: 'Checkout ready', status: status('Ready', 'new'), issuelinks: links },
});
const searchIssue = (id: string, key: string, assignee: string | null, category: string) => ({
  id,
  key,
  fields: {
    summary: `${key} now`,
    status: status(category === 'done' ? 'Done' : 'Open', category),
    assignee: assignee === null ? null : { displayName: assignee },
  },
});
export const allSearch = [
  searchIssue('7', 'PAY-7', 'Ada', 'indeterminate'),
  searchIssue('8', 'PAY-8', null, 'new'),
  searchIssue('9', 'PAY-9', 'Ada', 'done'),
  searchIssue('10', 'PAY-10', null, 'new'),
  searchIssue('11', 'PAY-11', null, 'new'),
];

/** The search entry for PAY-10, the open issue PAY-42 blocks, with its own links. */
export const downstream = (issuelinks: unknown, category = 'new') => {
  const base = searchIssue('10', 'PAY-10', null, category);
  return { ...base, fields: { ...base.fields, issuelinks } };
};
export const rootEdge = { type: blocks, inwardIssue: linked('42', 'PAY-42', 'Checkout ready', 'new') };
export const searchWith = (pay10: unknown) =>
  reply(200, { issues: allSearch.map((issue) => (issue.key === 'PAY-10' ? pay10 : issue)) });

interface Site {
  root?: JiraResponse;
  types?: JiraResponse;
  search?: JiraResponse;
}

export function fakeJira(site: Site = {}) {
  const paths: string[] = [];
  const request = vi.fn((path: unknown) => {
    const url = String(path);
    paths.push(url);
    if (url.startsWith('/rest/api/3/issueLinkType')) return Promise.resolve(site.types ?? reply(200, { issueLinkTypes: [blocks, relates] }));
    if (url.startsWith('/rest/api/3/search/jql')) return Promise.resolve(site.search ?? reply(200, { issues: allSearch }));
    if (url.startsWith('/rest/api/3/issue/')) return Promise.resolve(site.root ?? reply(200, rootBody()));
    return Promise.reject(new Error(`unexpected ${url}`));
  });
  return { request, paths, read: createLinkReader(request) };
}
