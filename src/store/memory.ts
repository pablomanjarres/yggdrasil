import type { StorageAdapter } from './types';

/** In-memory storage with TTL, for tests and local previews. Values are copied as JSON. */
export function memoryStorage(now: () => number = () => Date.now()): StorageAdapter & { keys(): string[] } {
  const entries = new Map<string, { json: string; expiresAt: number | null }>();

  function live(key: string) {
    const entry = entries.get(key);
    if (entry && entry.expiresAt !== null && entry.expiresAt <= now()) entries.delete(key);
    return entries.get(key);
  }

  function write(key: string, value: unknown, ttlSeconds?: number) {
    entries.set(key, { json: JSON.stringify(value), expiresAt: ttlSeconds ? now() + ttlSeconds * 1000 : null });
  }

  return {
    async get(key) {
      const entry = live(key);
      return entry ? (JSON.parse(entry.json) as unknown) : undefined;
    },
    async set(key, value, options = {}) {
      write(key, value, options.ttlSeconds);
    },
    async create(key, value) {
      if (live(key)) return false;
      write(key, value);
      return true;
    },
    async delete(key) {
      entries.delete(key);
    },
    keys: () => [...entries.keys()].filter((key) => live(key)),
  };
}
