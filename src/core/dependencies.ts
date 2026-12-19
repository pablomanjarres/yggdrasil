import type { Fact } from './types';

export function isOpen(category: string | undefined) {
  return category === 'new' || category === 'indeterminate';
}

type IssueData = { facts?: Fact[]; issue?: { statusCategory?: string } | null; partial?: boolean };

/** Only direct, open Jira links. A link alone says nothing about release readiness. */
export function dependencies({ facts = [], issue, partial }: IssueData) {
  function links(direction: Fact['direction']) {
    const distinct = new Map<string, Fact>();
    for (const fact of facts) {
      const id = fact.id ?? fact.key;
      if (fact.direction === direction && isOpen(fact.statusCategory) && !distinct.has(id)) {
        distinct.set(id, fact);
      }
    }
    return [...distinct.values()];
  }

  const waitingOnThis = links('blocks');
  const blockingThis = links('blockedBy');
  const afterFix: Record<'lastBlocker' | 'stillBlocked' | 'unknown', Fact[]> = {
    lastBlocker: [], stillBlocked: [], unknown: [],
  };
  for (const fact of waitingOnThis) {
    if (partial || !isOpen(issue?.statusCategory) || !fact.otherBlockers) afterFix.unknown.push(fact);
    else if (fact.otherBlockers.length) afterFix.stillBlocked.push(fact);
    else afterFix.lastBlocker.push(fact);
  }
  return { waitingOnThis, blockingThis, afterFix };
}
