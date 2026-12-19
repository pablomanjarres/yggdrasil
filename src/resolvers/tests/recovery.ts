export const DEV = 'dev-account-1';
export const OTHER = 'other-account-2';
export const SPRINT = 'customfield_10020';
export const ctx = { accountId: 'viewer-1', extension: { type: 'jira:issueContext', issue: { key: 'PAY-42' } } };

export const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
export const fail = (status: number) => ({ ok: false, status, json: async () => ({}) });
const status = (name: string, key: string) => ({ name, statusCategory: { key } });
export const project = { id: '10001', key: 'PAY', name: 'Payments' };
export const fieldList = [
  { id: 'summary', name: 'Summary', schema: { type: 'string' } },
  { id: SPRINT, name: 'Sprint', schema: { type: 'array', custom: 'com.pyxis.greenhopper.jira:gh-sprint' } },
];
export const sprint = (id: number, state: string, name = `Sprint ${id}`) => ({ id, state, name, boardId: 1 });
export const rootIssue = (fields: Record<string, unknown> = {}) => ({
  id: '42',
  key: 'PAY-42',
  fields: { project, assignee: { accountId: DEV, displayName: 'Dev', emailAddress: 'dev@example.test' }, [SPRINT]: [sprint(6, 'closed'), sprint(7, 'active', 'Sprint 7')], ...fields },
});
export const outward = (key: string, category: string) => ({ type: { name: 'Blocks' }, outwardIssue: { id: key.slice(4), key, fields: { status: status(category, category) } } });
export const candidate = (key: string, assignee: string | null, extra: Record<string, unknown> = {}) => ({
  id: key.slice(4),
  key,
  fields: {
    summary: `${key} summary`,
    status: status('To Do', 'new'),
    priority: { name: 'Medium' },
    assignee: assignee === null ? null : { accountId: assignee, displayName: assignee, emailAddress: `${assignee}@example.test` },
    issuelinks: [],
    project,
    [SPRINT]: [sprint(7, 'active')],
    ...extra,
  },
});
