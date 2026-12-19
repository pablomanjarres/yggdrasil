import type { Evaluation, Fact, Plugin, Row } from './types';

type Verdict = 'match' | 'miss' | 'unknown';

const OPEN_CATEGORIES = new Set(['new', 'indeterminate']);
const KEY_PATTERN = /^([A-Z][A-Z0-9_]*)-([1-9][0-9]*)$/;

function relationVerdict(plugin: Plugin, fact: Fact): Verdict {
  return plugin.relation === 'any' || plugin.relation === fact.direction ? 'match' : 'miss';
}

function statusVerdict(plugin: Plugin, fact: Fact): Verdict {
  if (plugin.status === 'any') return 'match';
  const category = fact.statusCategory;
  if (category === 'done') return plugin.status === 'done' ? 'match' : 'miss';
  if (category !== undefined && OPEN_CATEGORIES.has(category)) return plugin.status === 'open' ? 'match' : 'miss';
  return 'unknown';
}

function assigneeVerdict(plugin: Plugin, fact: Fact): Verdict {
  if (plugin.assignee === 'any') return 'match';
  if (fact.assignee === null) return plugin.assignee === 'unassigned' ? 'match' : 'miss';
  if (typeof fact.assignee === 'string' && fact.assignee.length > 0) {
    return plugin.assignee === 'assigned' ? 'match' : 'miss';
  }
  return 'unknown';
}

function verdict(plugin: Plugin, fact: Fact): Verdict {
  const verdicts = [relationVerdict(plugin, fact), statusVerdict(plugin, fact), assigneeVerdict(plugin, fact)];
  if (verdicts.includes('miss')) return 'miss';
  return verdicts.includes('unknown') ? 'unknown' : 'match';
}

function compareKeys(a: string, b: string): number {
  const left = KEY_PATTERN.exec(a);
  const right = KEY_PATTERN.exec(b);
  if (left && right) {
    if (left[1] !== right[1]) return left[1] < right[1] ? -1 : 1;
    return Number(left[2]) - Number(right[2]);
  }
  if (left || right) return left ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function project(plugin: Plugin, fact: Fact): { row: Row; complete: boolean } {
  const row: Partial<Row> = {};
  let complete = true;
  for (const field of plugin.fields) {
    if (field === 'key') {
      row.key = fact.key;
    } else if (fact[field] === undefined) {
      complete = false;
    } else if (field === 'assignee') {
      row.assignee = fact.assignee;
    } else {
      row[field] = fact[field];
    }
  }
  // The schema requires the key field, so this keeps its position in the requested order.
  return { row: { ...row, key: fact.key }, complete };
}

/**
 * Evaluates a plugin against the visible facts of one issue. Unknown filter values never match and mark the
 * result partial, as do missing display fields. Rows are deduplicated by issue ID, sorted by project key and
 * issue number, and hold the requested fields in order.
 */
export function evaluate(plugin: Plugin, facts: Fact[]): Evaluation {
  const matches = new Map<string, Fact>();
  let partial = false;
  for (const fact of facts) {
    const result = verdict(plugin, fact);
    if (result === 'unknown') partial = true;
    if (result === 'match' && !matches.has(fact.id)) matches.set(fact.id, fact);
  }

  const rows = [...matches.values()]
    .sort((a, b) => compareKeys(a.key, b.key) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((fact) => {
      const { row, complete } = project(plugin, fact);
      if (!complete) partial = true;
      return row;
    });

  return { rows, count: rows.length, partial };
}
