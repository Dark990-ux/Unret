import { INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import IORedis from 'ioredis';
import type { ServerOptions } from 'socket.io';

/**
 * Live updates (new messages, notifications, job changes) through Redis, so a person connected to one API
 * server gets events sent from another. Used when REDIS_URL is set.
 */
export class RedisIoAdapter extends IoAdapter {
  private adapter?: ReturnType<typeof createAdapter>;
  constructor(app: INestApplicationContext, private url: string) { super(app); }

  connect() {
    const pub = new IORedis(this.url, { maxRetriesPerRequest: null });
    const sub = pub.duplicate();
    const log = new Logger('LiveUpdates');
    for (const c of [pub, sub]) c.on('error', (e) => log.warn(`Redis: ${e.message}`));
    this.adapter = createAdapter(pub, sub);
  }

  createIOServer(port: number, options?: ServerOptions) {
    const server = super.createIOServer(port, options);
    if (this.adapter) server.adapter(this.adapter);
    return server;
  }
}
