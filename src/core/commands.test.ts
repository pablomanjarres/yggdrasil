import { describe, expect, it } from 'vitest';
import blockerOwnersInput from '../../plugins/blocker-owners.json';
import unassignedHandoffsInput from '../../plugins/unassigned-handoffs.json';
import { shortcut } from './commands';
import type { Plugin } from './types';

const blockerOwners = blockerOwnersInput as Plugin;
const unassignedHandoffs = unassignedHandoffsInput as Plugin;
const installed: Plugin = { ...blockerOwners, id: 'my-blockers', name: 'My blockers' };

describe('shortcut creates example tools', () => {
  it.each([
    ['Show open blockers', blockerOwners],
    ['who owns the open blockers?', blockerOwners],
    ['  SHOW   open blockers with assignees. ', blockerOwners],
    ['Blocker owners', blockerOwners],
    ['Show unassigned handoffs', unassignedHandoffs],
    ['unassigned handoffs', unassignedHandoffs],
  ])('%s', (text, plugin) => {
    expect(shortcut(text, [])).toEqual({ kind: 'create', plugin, compact: false, pin: false });
  });

  it('shows only unassigned open blockers on explicit request', () => {
    expect(shortcut('Show unassigned blockers', [])).toMatchObject({
      kind: 'create', plugin: { name: 'Unassigned blockers', relation: 'blockedBy', assignee: 'unassigned', status: 'open' },
    });
  });

  it('reads the full create request with layout options', () => {
    const text = 'Make a tool called Blocker owners. Show open blockers with assignees. Pin it first and use compact rows.';
    expect(shortcut(text, [installed])).toEqual({ kind: 'create', plugin: blockerOwners, compact: true, pin: true });
  });

  it('names a copy and derives its id', () => {
    const result = shortcut('Make a tool called Release blockers. Show open blockers. Use compact rows', []);
    expect(result).toEqual({
      kind: 'create',
      plugin: { ...blockerOwners, id: 'release-blockers', name: 'Release blockers' },
      compact: true,
      pin: false,
    });
  });

  it('returns a fresh copy each time', () => {
    const first = shortcut('Show open blockers', []);
    if (first.kind !== 'create') throw new Error('expected create');
    first.plugin.name = 'Changed';
    expect(shortcut('Show open blockers', [])).toMatchObject({ plugin: { name: 'Blocker owners' } });
  });
});

describe('shortcut runs and lists', () => {
  it('lists all links', () => {
    expect(shortcut('List all links', [])).toEqual({ kind: 'all' });
    expect(shortcut('show all links.', [])).toEqual({ kind: 'all' });
  });

  it('runs an installed tool by Run or its exact name', () => {
    expect(shortcut('Run my BLOCKERS', [installed])).toEqual({ kind: 'run', id: 'my-blockers' });
    expect(shortcut('My blockers', [installed])).toEqual({ kind: 'run', id: 'my-blockers' });
    expect(shortcut('Blocker owners', [blockerOwners])).toEqual({ kind: 'run', id: 'blocker-owners' });
  });

  it('creates rather than reuses for a described request', () => {
    expect(shortcut('Show open blockers', [installed])).toMatchObject({ kind: 'create', plugin: { id: 'blocker-owners' } });
  });
});

describe('shortcut rejects anything it does not support', () => {
  it.each([
    'Show unassigned blockers in urgent issues',
    'Show open blockers assigned to Ada',
    'Show open blockers. Show unassigned handoffs',
    'Show open blockers. Use comfortable rows',
    'Show open blockers, please',
    'Run Blocker owners',
    'Run',
    'Make a tool called Blocker owners',
    'Make a tool called Unassigned handoffs. Show open blockers',
    'Make a tool called 1 blockers. Show open blockers',
    'Make a tool called Blocker, owners. Show open blockers',
    'constructor',
    '...',
    '',
    `Show open blockers. ${'Pin it first. '.repeat(30)}`,
  ])('%j', (text) => {
    expect(shortcut(text, [])).toEqual({ kind: 'unknown' });
  });
});
