import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { JwtService } from '@nestjs/jwt';

const tokens = new JwtService({});

/**
 * Limits count per signed-in account, and per IP address only for visitors who are not signed in.
 * Mobile networks put thousands of people behind one IP address: counting per IP would block them all together.
 * The token's signature is checked here (no database call); the auth guard still checks the account afterwards.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const header: string | undefined = req.headers?.authorization;
    const secret = process.env.JWT_ACCESS_SECRET;
    if (header?.startsWith('Bearer ') && secret) {
      try {
        const payload = tokens.verify<{ sub?: string }>(header.slice(7), { secret });
        if (payload?.sub) return `u:${payload.sub}`;
      } catch {
        // Not a valid token: counted by IP address like any visitor.
      }
    }
    return req.ip;
  }
}
