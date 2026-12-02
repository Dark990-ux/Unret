import { Global, Injectable, Module } from '@nestjs/common';
import { maskContacts } from '@unret/shared';
import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../common/prisma.service';

/**
 * Contact details stay inside UNRET until there is an accepted job: phone numbers, emails and messenger links
 * are replaced by a placeholder in messages, requests, offers and public profiles. Once the customer and the
 * professional have a job together, their chat is free and the job page shows both contacts.
 * The original text is not kept; only the number of attempts is recorded (to spot people who keep trying).
 */
@Injectable()
export class ContactsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  /** Do these two have a job together (accepted, under way, done or in dispute)? */
  async connected(customerId: string, professionalId: string) {
    const n = await this.prisma.job.count({ where: { customerId, professionalId, status: { in: ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'DISPUTED'] } } });
    return n > 0;
  }

  /** Hides contact details in one text and records the attempt. */
  async clean(text: string | null | undefined, actorId: string, where: string): Promise<{ text: string; hidden: boolean }> {
    if (!text) return { text: text ?? '', hidden: false };
    const r = maskContacts(text);
    if (r.found.length) await this.audit.log({ actorId, action: 'contact.hidden', entityType: 'User', entityId: actorId, metadata: { where, kinds: r.found } });
    return { text: r.text, hidden: r.found.length > 0 };
  }

  /** The same for several fields of one object (only strings that are present are changed). */
  async cleanFields<T extends Record<string, any>>(obj: T, keys: (keyof T)[], actorId: string, where: string): Promise<{ value: T; hidden: boolean }> {
    const out: Record<string, any> = { ...obj };
    let hidden = false;
    for (const k of keys) {
      if (typeof out[k as string] !== 'string') continue;
      const r = await this.clean(out[k as string], actorId, `${where}.${String(k)}`);
      out[k as string] = r.text;
      hidden ||= r.hidden;
    }
    return { value: out as T, hidden };
  }
}

@Global()
@Module({ providers: [ContactsService], exports: [ContactsService] })
export class ContactsModule {}
