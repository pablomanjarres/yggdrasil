import { isRecord, RequestError } from '../resolvers/context';
import type { Workspace } from '../store';

export const MAX_CHANGE_BYTES = 32 * 1024;
const CHANGE_KEYS = ['plugins', 'disabled', 'hidden', 'order', 'density', 'accent'];

/** Parses the agent's bounded JSON change. Text from Jira or chat never reaches here as instructions. */
export function parseChange(text: unknown): Record<string, unknown> {
  if (typeof text !== 'string' || text.length === 0) throw new RequestError('invalid-input', 'change must be JSON text');
  if (new TextEncoder().encode(text).length > MAX_CHANGE_BYTES) {
    throw new RequestError('invalid-input', `change exceeds ${MAX_CHANGE_BYTES} bytes`);
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new RequestError('invalid-input', 'change is not valid JSON');
  }
  if (!isRecord(value)) throw new RequestError('invalid-input', 'change must be an object');
  for (const key of Object.keys(value)) {
    if (!CHANGE_KEYS.includes(key)) throw new RequestError('invalid-input', `unexpected property ${key}`);
  }
  if (Object.keys(value).length === 0) throw new RequestError('invalid-input', 'change is empty');
  return value;
}

const pluginId = (value: unknown): unknown => (isRecord(value) ? value.id : undefined);

/** A changed definition gets a higher plugin version than the one it replaces. */
function revised(existing: Workspace['plugins'][number], candidate: unknown): unknown {
  if (!isRecord(candidate) || typeof candidate.version !== 'number') return candidate;
  const keys = Object.keys(existing).filter((key) => key !== 'version').sort();
  const same = JSON.stringify(candidate, keys) === JSON.stringify(existing, keys);
  if (same || candidate.version > existing.version) return candidate;
  return { ...candidate, version: existing.version + 1 };
}

/**
 * Applies a partial change to a copy of the current workspace.
 * Plugins are upserted by ID; every other given property replaces the current value.
 * The result is untrusted until the store validates it.
 */
export function mergeChange(current: Workspace, change: Record<string, unknown>): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...current, ...change };
  if ('plugins' in change) {
    if (!Array.isArray(change.plugins)) throw new RequestError('invalid-input', 'plugins must be an array');
    const plugins: unknown[] = [...current.plugins];
    const seen = new Set<unknown>();
    for (const candidate of change.plugins) {
      const id = pluginId(candidate);
      if (seen.has(id)) throw new RequestError('invalid-input', 'plugins repeats an id');
      seen.add(id);
      const at = current.plugins.findIndex((plugin) => plugin.id === id);
      if (at >= 0) plugins[at] = revised(current.plugins[at], candidate);
      else plugins.push(candidate);
    }
    merged.plugins = plugins;
  }
  return merged;
}
