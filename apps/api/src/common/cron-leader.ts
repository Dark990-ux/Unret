import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { randomUUID } from 'crypto';
import { sharedRedis } from './redis';

const KEY = 'unret:scheduler:leader';
const HOLD_MS = 45_000;
const RENEW_MS = 15_000;
// Take the lead if free, or keep it if it is ours; let it go on shutdown only if it is ours.
const CLAIM = `if redis.call('SET', KEYS[1], ARGV[1], 'NX', 'PX', ARGV[2]) then return 1 end
if redis.call('GET', KEYS[1]) == ARGV[1] then redis.call('PEXPIRE', KEYS[1], ARGV[2]) return 1 end
return 0`;
const RELEASE = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;

/**
 * Scheduled jobs (reminders, payment checks, invoices, clean-up) must run once, not once per API server, or
 * people would get every reminder twice. With Redis, the servers pick one of them to run the schedule; if
 * that server stops, another takes over within a minute. Without Redis (a single server) everything runs here.
 * RUN_SCHEDULER=false turns the schedule off on a server altogether.
 */
@Injectable()
export class CronLeader implements OnApplicationBootstrap, OnApplicationShutdown {
  private log = new Logger('Scheduler');
  private id = randomUUID();
  private timer?: NodeJS.Timeout;
  private leading: boolean | null = null;

  constructor(private registry: SchedulerRegistry) {}

  onApplicationBootstrap() {
    if (process.env.RUN_SCHEDULER === 'false') { this.set(false); return; }
    const redis = sharedRedis();
    if (!redis) return; // one server: the schedule simply runs here
    this.set(false); // wait until this server is chosen
    const tick = async () => {
      try {
        this.set((await redis.eval(CLAIM, 1, KEY, this.id, HOLD_MS)) === 1);
      } catch (e) {
        // Can't reach Redis: stop rather than risk running the schedule on two servers at once.
        if (this.leading) this.log.warn(`Redis unavailable, pausing scheduled jobs: ${(e as Error).message}`);
        this.set(false);
      }
    };
    void tick();
    this.timer = setInterval(tick, RENEW_MS);
    this.timer.unref();
  }

  async onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    const redis = sharedRedis();
    if (redis && this.leading) await redis.eval(RELEASE, 1, KEY, this.id).catch(() => undefined);
  }

  private set(lead: boolean) {
    if (this.leading === lead) return;
    this.leading = lead;
    for (const job of this.registry.getCronJobs().values()) lead ? job.start() : job.stop();
    this.log.log(lead ? 'This server runs the scheduled jobs.' : 'Scheduled jobs run on another server.');
  }
}
