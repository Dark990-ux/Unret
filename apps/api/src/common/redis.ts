import IORedis from 'ioredis';

/**
 * The Redis connection shared by request limits, live updates and the scheduled-jobs lock, so several API
 * servers act as one. Without REDIS_URL (and in tests) each server keeps these in its own memory, which is
 * fine for a single server.
 */
let shared: IORedis | null | undefined;

export function sharedRedis(): IORedis | null {
  if (shared !== undefined) return shared;
  const url = process.env.REDIS_URL;
  if (!url || process.env.NODE_ENV === 'test') return (shared = null);
  shared = new IORedis(url, { maxRetriesPerRequest: 3, enableOfflineQueue: true });
  shared.on('error', () => undefined); // reported by the users of the connection
  return shared;
}

export const redisUrl = () => (process.env.NODE_ENV === 'test' ? undefined : process.env.REDIS_URL || undefined);
