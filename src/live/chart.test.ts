import { describe, expect, it } from 'vitest';
import { chartRequest } from './chart';

describe('owner chart requests', () => {
  it.each([
    'Chart who’s waiting on this issue by owner (open outgoing “blocks” links). Click a bar to show an editable delay notice below it with their ticket keys.',
    "Chart who's waiting on me",
    'Build me a bar chart of downstream owners with editable drafts',
    'Show a chart by assignee of issues blocked by this ticket',
    'Add a chart of who this issue blocks',
  ])('routes %s downstream', q => expect(chartRequest(q)).toBe('waiting'));
  it.each(['Chart who is blocking this ticket', 'Make a chart of blocker owners', 'Graph upstream owners'])(
    'routes %s upstream', q => expect(chartRequest(q)).toBe('blockers'));
  it.each(['Chart who’s waiting on me by priority', 'Graph upstream and downstream owners',
    'Who is blocking me?', 'Do not add a chart of blocker owners', 'Change the graph of upstream owners',
    'Show a chart of who is waiting on me and send an email', 'Chart the open issues by owner',
    'Make a pie chart of downstream owners', 'Build a timer'])(
    'keeps other requests with the agent: %s', q => expect(chartRequest(q)).toBeUndefined());
});
