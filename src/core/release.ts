import { evaluate } from './evaluate';
import { starters } from './examples';
import type { ReadResult, Row } from './types';

export function releaseCheck(data: ReadResult) {
  const result = evaluate({ ...starters[0], fields: ['key', 'summary', 'status', 'assignee'] }, data.facts);
  const partial = data.partial || result.partial;
  const unassigned = result.rows.filter(row => row.assignee === null).length;
  const blockers = result.count === 1 ? '1 open blocker' : result.count + ' open blockers';
  const headline = result.count ? blockers + ' · ' + unassigned + ' unassigned' :
    partial ? 'Blocker count unknown' : 'No open blockers in visible links';
  const lines = result.rows.map(row => [row.key, row.summary ?? 'Summary unavailable',
    row.status ?? 'Unknown status', owner(row)].join(' · '));
  if (partial) lines.unshift('Incomplete Jira data. Verify access, missing fields and remaining links.');
  return { ...result, partial, headline, unassigned, brief: [headline, ...lines].join('\n') };
}

export function owner(row: Row) {
  return row.assignee === null ? 'Unassigned' : row.assignee ?? 'Owner unknown';
}
