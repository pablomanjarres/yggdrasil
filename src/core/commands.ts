import { starters } from './examples';
import type { Plugin } from './types';
import { validatePlugin } from './validate';

export type Shortcut =
  | { kind: 'create'; plugin: Plugin; compact: boolean; pin: boolean }
  | { kind: 'run'; id: string }
  | { kind: 'all' }
  | { kind: 'unknown' };

const MAX_TEXT = 300;
const UNKNOWN: Shortcut = { kind: 'unknown' };

/** The exact requests each example answers, folded to lowercase without end punctuation. */
const ASKS = new Map<string, readonly string[]>([
  ['blocker-owners', ['show open blockers', 'show open blockers with assignees', 'who owns the open blockers']],
  ['unassigned-handoffs', ['show unassigned handoffs']],
]);

const OPTIONS = new Map<string, { compact: boolean; pin: boolean }>([
  ['pin it first and use compact rows', { compact: true, pin: true }],
  ['use compact rows and pin it first', { compact: true, pin: true }],
  ['pin it first', { compact: false, pin: true }],
  ['use compact rows', { compact: true, pin: false }],
]);

const ALL = new Set(['list all links', 'show all links']);
const CALLED = /^make a tool called (.+)$/i;

function byName(plugins: readonly Plugin[], name: string): Plugin | undefined {
  const folded = name.toLowerCase();
  return plugins.find((plugin) => plugin.name.toLowerCase() === folded);
}

/** A fresh validated copy of an example, renamed when a name is given. */
function create(base: Plugin, name: string | undefined, compact: boolean, pin: boolean): Shortcut {
  const renamed = name === undefined ? {} : { name, id: name.toLowerCase().replace(/ /g, '-') };
  const result = validatePlugin({ ...base, ...renamed });
  return result.ok ? { kind: 'create', plugin: result.plugin, compact, pin } : UNKNOWN;
}

/**
 * Maps a typed dashboard request to an action using fixed phrases only. Any wording outside those phrases,
 * including an extra qualifier, is unknown rather than approximated. Installed tools are reused only for
 * "Run <name>" or their exact name; other requests create a copy of an example.
 */
export function shortcut(text: string, plugins: readonly Plugin[]): Shortcut {
  if (text.length > MAX_TEXT) return UNKNOWN;
  const parts = text
    .split(/[.?!]+/)
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .filter((part) => part.length > 0);
  const [first, ...rest] = parts;
  if (first === undefined) return UNKNOWN;
  const head = first.toLowerCase();

  if (rest.length === 0) {
    if (head === 'show unassigned blockers') {
      return create({ ...starters[0], assignee: 'unassigned' }, 'Unassigned blockers', false, false);
    }
    if (ALL.has(head)) return { kind: 'all' };
    if (head.startsWith('run ')) {
      const installed = byName(plugins, first.slice(4));
      return installed ? { kind: 'run', id: installed.id } : UNKNOWN;
    }
    const installed = byName(plugins, first);
    if (installed) return { kind: 'run', id: installed.id };
    const named = byName(starters, first);
    if (named) return create(named, undefined, false, false);
  }

  const name = CALLED.exec(first)?.[1];
  const [ask, ...options] = name === undefined ? parts : rest;
  if (ask === undefined) return UNKNOWN;
  const base = starters.find((plugin) => ASKS.get(plugin.id)?.includes(ask.toLowerCase()));
  if (!base) return UNKNOWN;
  if (name !== undefined && starters.some((plugin) => plugin !== base && byName([plugin], name))) return UNKNOWN;

  let compact = false;
  let pin = false;
  for (const option of options) {
    const found = OPTIONS.get(option.toLowerCase());
    if (!found) return UNKNOWN;
    compact ||= found.compact;
    pin ||= found.pin;
  }
  return create(base, name, compact, pin);
}
