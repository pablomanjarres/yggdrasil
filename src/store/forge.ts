import { kvs } from '@forge/kvs';
import type { StorageAdapter } from './types';

/** Forge KVS adapter. Server only: KVS partitions by installation, the store adds the account. */
export const forgeStorage: StorageAdapter = {
  get: (key) => kvs.get<unknown>(key),

  async set(key, value, options = {}) {
    if (options.ttlSeconds) await kvs.set(key, value, { ttl: { value: options.ttlSeconds, unit: 'SECONDS' } });
    else await kvs.set(key, value);
  },

  async create(key, value) {
    try {
      await kvs.set(key, value, { keyPolicy: 'FAIL_IF_EXISTS' });
      return true;
    } catch (error) {
      // A rejected write means the key exists; anything else is a real failure.
      if ((await kvs.get<unknown>(key)) !== undefined) return false;
      throw error;
    }
  },

  delete: (key) => kvs.delete(key),
};
