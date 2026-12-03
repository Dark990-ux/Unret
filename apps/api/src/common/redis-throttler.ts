import { Logger } from '@nestjs/common';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import type IORedis from 'ioredis';

// Counts hits in a time window and blocks once over the limit. Times are in milliseconds.
const SCRIPT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
local blocked = redis.call('PTTL', KEYS[2])
if blocked > 0 then return {hits, ttl, 1, blocked} end
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return {hits, ttl, 1, tonumber(ARGV[3])}
end
return {hits, ttl, 0, 0}`;

/**
 * Request limits (e.g. 10 sign-in attempts a minute) counted in Redis, so they hold across all API servers.
 * If Redis can't be reached, the server counts in its own memory for that request instead of refusing everyone.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  private log = new Logger('RequestLimits');
  private fallback = new ThrottlerStorageService();
  private warned = 0;
  constructor(private redis: IORedis) {}

  async increment(key: string, ttl: number, limit: number, blockDuration: number, throttlerName: string) {
    try {
      const k = `unret:throttle:${throttlerName}:${key}`;
      const [hits, ttlMs, blocked, blockMs] = (await this.redis.eval(SCRIPT, 2, k, `${k}:blocked`, ttl, limit, blockDuration || ttl)) as number[];
      return { totalHits: hits, timeToExpire: Math.max(0, Math.ceil(ttlMs / 1000)), isBlocked: blocked === 1, timeToBlockExpire: Math.max(0, Math.ceil(blockMs / 1000)) };
    } catch (e) {
      if (Date.now() - this.warned > 60_000) { this.warned = Date.now(); this.log.warn(`Redis unavailable, counting on this server only: ${(e as Error).message}`); }
      return this.fallback.increment(key, ttl, limit, blockDuration, throttlerName);
    }
  }
}

export { ThrottlerStorage };
