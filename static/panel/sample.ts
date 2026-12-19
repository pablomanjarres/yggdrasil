import type { Fact } from '../../src/core';
import { rankRecovery, type Recovery } from '../../src/core/recovery';
import type { JiraReadResult } from '../../src/jira';
import { createStore, type StorageAdapter } from '../../src/store';

type Ticket = Required<Omit<Fact, 'direction' | 'otherBlockers'>>;
function ticket(id: string, summary: string, status: string, assignee: string | null): Ticket {
  const statusCategory = status === 'Done' ? 'done' : status === 'To do' ? 'new' : 'indeterminate';
  return { id, key: 'PAY-' + id, summary, status, statusCategory, assignee };
}
const release = ticket('42', 'Release the checkout fix', 'In progress', 'Sam');
const links: Fact[] = [
  { ...ticket('7', 'Fix duplicate payment retries', 'In progress', 'Ada'), direction: 'blockedBy' },
  { ...ticket('8', 'Verify the webhook signature', 'To do', null), direction: 'blockedBy' },
  { ...ticket('9', 'Update the checkout SDK', 'Done', 'Ada'), direction: 'blockedBy' },
  { ...ticket('10', 'Roll out to all merchants', 'To do', null), direction: 'blocks', otherBlockers: [] },
  { ...ticket('11', 'Document the rollback steps', 'To do', null), direction: 'other' },
];
export const tickets = [release, ...links];
export function sampleRead(key: string): JiraReadResult {
  const issue = tickets.find(t => t.key === key);
  if (!issue) throw Error('Choose an issue from the sample project.');
  const link = links.find(t => t.key === key);
  const reversed = { blocks: 'blockedBy', blockedBy: 'blocks', other: 'other' } as const;
  const otherBlockers = links.filter(f => f.direction === 'blockedBy' && f.statusCategory !== 'done' && f.key !== key).map(f => f.key);
  const facts = link ? [{ ...release, direction: reversed[link.direction], otherBlockers }] : links;
  return { issue: { key, summary: issue.summary ?? '', status: issue.status ?? '', statusCategory: issue.statusCategory }, facts, partial: false, reasons: [] };
}

export function sampleRecovery(key: string): Recovery {
  const options = [
    ticket('14', 'Check refund alerts', 'To do', 'Sam'),
    ticket('15', 'Add retry metrics', 'To do', 'Sam'),
    ticket('11', 'Document the rollback steps', 'To do', null),
  ].map(t => ({ key:t.key, fields:{
    summary:t.summary, status:{name:t.status, statusCategory:{key:t.statusCategory}},
    assignee:t.assignee && {accountId:t.assignee}, issuelinks:[], priority:{name:'Medium'},
  }}));
  const accountId = tickets.find(t => t.key === key)?.assignee;
  return {scope:'sprint', label:'Checkout sprint', ...rankRecovery(options, accountId ? {key,accountId} : {key})};
}

const prefix = 'yggdrasil.sample.v1.';
const browserStorage: StorageAdapter = {
  async get(key) {
    const text = localStorage.getItem(prefix + key);
    if (!text) return undefined;
    const { value, expires } = JSON.parse(text);
    if (!expires || expires > Date.now()) return value;
    localStorage.removeItem(prefix + key);
  },
  async set(key, value, options) {
    const expires = options?.ttlSeconds ? Date.now() + options.ttlSeconds * 1000 : undefined;
    localStorage.setItem(prefix + key, JSON.stringify({ value, expires }));
  },
  async create(key, value) {
    const insert = async () => {
      if (localStorage.getItem(prefix + key) !== null) return false;
      await this.set(key, value);
      return true;
    };
    return navigator.locks ? navigator.locks.request(prefix + key, insert) : insert();
  },
  async delete(key) { localStorage.removeItem(prefix + key); },
};
export const sampleStore = createStore(browserStorage);
