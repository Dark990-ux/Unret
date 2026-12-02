import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../../common/decorators';
import { PrismaService } from '../../common/prisma.service';
import { StorageService } from '../files/storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ContactsService } from '../contacts/contacts.module';
import { RealtimeGateway } from '../realtime/realtime.gateway';

type Tx = Prisma.TransactionClient | PrismaService;
const PAGE = 50;
/** Voice messages are capped at 5 minutes. */
export const VOICE_MAX_SECONDS = 300;

/** Escapes LIKE wildcards so a search for "50%" means the literal text. */
const likeEscape = (q: string) => q.replace(/[\\%_]/g, (c) => '\\' + c);

@Injectable()
export class ConversationsService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private realtime: RealtimeGateway,
    private notifications: NotificationsService,
    private contacts: ContactsService,
  ) {}

  /** One conversation per (request, customer, professional); request-less threads are also unique per pair. */
  async ensure(input: { requestId?: string | null; customerId: string; professionalId: string; jobId?: string | null }, tx: Tx = this.prisma) {
    const existing = await tx.conversation.findFirst({
      where: { requestId: input.requestId ?? null, customerId: input.customerId, professionalId: input.professionalId },
    });
    if (existing) {
      if (input.jobId && !existing.jobId) return tx.conversation.update({ where: { id: existing.id }, data: { jobId: input.jobId } });
      return existing;
    }
    return tx.conversation.create({ data: { requestId: input.requestId ?? null, customerId: input.customerId, professionalId: input.professionalId, jobId: input.jobId ?? null } });
  }

  /** Customer contacts a professional (optionally about a request), or a matched professional asks the customer for clarification. */
  async start(user: AuthUser, dto: { professionalId?: string; requestId?: string }) {
    if (dto.requestId) {
      const req = await this.prisma.serviceRequest.findUnique({ where: { id: dto.requestId } });
      if (!req) throw new NotFoundException('Request not found');
      if (req.customerId === user.id) {
        if (!dto.professionalId) throw new BadRequestException('professionalId is required');
        const involved = await this.prisma.requestMatch.findFirst({ where: { requestId: req.id, professionalId: dto.professionalId, notifiedAt: { not: null } } })
          ?? await this.prisma.offer.findFirst({ where: { requestId: req.id, professionalId: dto.professionalId } });
        if (!involved) throw new ForbiddenException('This professional is not involved in your request');
        return this.ensure({ requestId: req.id, customerId: user.id, professionalId: dto.professionalId });
      }
      if (!user.professionalId) throw new ForbiddenException();
      const match = await this.prisma.requestMatch.findFirst({ where: { requestId: req.id, professionalId: user.professionalId, notifiedAt: { not: null } } });
      if (!match) throw new ForbiddenException('You were not matched with this request');
      return this.ensure({ requestId: req.id, customerId: req.customerId, professionalId: user.professionalId });
    }
    if (!dto.professionalId) throw new BadRequestException('professionalId is required');
    const pro = await this.prisma.professionalProfile.findUnique({ where: { id: dto.professionalId } });
    if (!pro || pro.visibility === 'HIDDEN') throw new NotFoundException('Professional not found');
    if (pro.userId === user.id) throw new BadRequestException('You cannot message yourself');
    return this.ensure({ customerId: user.id, professionalId: pro.id });
  }

  async assertParticipant(conversationId: string, user: AuthUser) {
    const c = await this.prisma.conversation.findUnique({ where: { id: conversationId }, include: { professional: { select: { userId: true } } } });
    if (!c) throw new NotFoundException('Conversation not found');
    const isCustomer = c.customerId === user.id;
    const isPro = c.professional.userId === user.id;
    if (!isCustomer && !isPro && user.role !== 'ADMIN') throw new ForbiddenException();
    return { c, isCustomer, isPro, otherUserId: isCustomer ? c.professional.userId : c.customerId };
  }

  async list(user: AuthUser) {
    const rows = await this.prisma.conversation.findMany({
      where: { OR: [{ customerId: user.id }, ...(user.professionalId ? [{ professionalId: user.professionalId }] : [])] },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
      include: {
        customer: { select: { id: true, name: true, avatarKey: true } },
        professional: { select: { id: true, userId: true, businessName: true, user: { select: { name: true, avatarKey: true } } } },
        request: { select: { id: true, title: true } },
        job: { select: { id: true, status: true } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    return Promise.all(
      rows.map(async (c) => {
        const asCustomer = c.customerId === user.id;
        const lastRead = asCustomer ? c.customerLastReadAt : c.professionalLastReadAt;
        const unread = await this.prisma.message.count({
          where: { conversationId: c.id, senderId: { not: user.id }, ...(lastRead ? { createdAt: { gt: lastRead } } : {}) },
        });
        return {
          id: c.id,
          role: asCustomer ? 'customer' : 'professional',
          counterpart: asCustomer
            ? { name: c.professional.businessName ?? c.professional.user.name, avatarUrl: this.storage.signedUrl(c.professional.user.avatarKey), professionalId: c.professional.id }
            : { name: c.customer.name, avatarUrl: this.storage.signedUrl(c.customer.avatarKey) },
          request: c.request,
          job: c.job,
          lastMessage: c.messages[0] ? { body: c.messages[0].body, kind: c.messages[0].kind, createdAt: c.messages[0].createdAt, mine: c.messages[0].senderId === user.id } : null,
          lastMessageAt: c.lastMessageAt,
          unread,
        };
      }),
    );
  }

  /**
   * A page of messages, oldest first. By default the latest ones; `before` pages back in time, `after` pages forward,
   * and `around` (a message id, e.g. a search result) opens the conversation at that message.
   */
  async messages(conversationId: string, user: AuthUser, before?: string, opts: { after?: string; around?: string } = {}) {
    const { c, isCustomer, otherUserId } = await this.assertParticipant(conversationId, user);
    const include = { sender: { select: { id: true, name: true } } } as const;
    let items;
    let hasMore = false;
    let hasNewer = false;
    if (opts.around) {
      const target = await this.prisma.message.findFirst({ where: { id: opts.around, conversationId } });
      if (!target) throw new NotFoundException('Message not found');
      const half = Math.floor(PAGE / 2);
      const olderRows = await this.prisma.message.findMany({ where: { conversationId, createdAt: { lt: target.createdAt } }, orderBy: { createdAt: 'desc' }, take: half + 1, include });
      const newerRows = await this.prisma.message.findMany({ where: { conversationId, createdAt: { gte: target.createdAt } }, orderBy: { createdAt: 'asc' }, take: PAGE - half + 1, include });
      hasMore = olderRows.length > half;
      if (hasMore) olderRows.pop();
      hasNewer = newerRows.length > PAGE - half;
      if (hasNewer) newerRows.pop();
      items = [...newerRows.reverse(), ...olderRows];
    } else if (opts.after) {
      const rows = await this.prisma.message.findMany({ where: { conversationId, createdAt: { gt: new Date(opts.after) } }, orderBy: { createdAt: 'asc' }, take: PAGE + 1, include });
      hasNewer = rows.length > PAGE;
      if (hasNewer) rows.pop();
      items = rows.reverse();
    } else {
      items = await this.prisma.message.findMany({
        where: { conversationId, ...(before ? { createdAt: { lt: new Date(before) } } : {}) },
        orderBy: { createdAt: 'desc' },
        take: PAGE + 1,
        include,
      });
      hasMore = items.length > PAGE;
      if (hasMore) items.pop();
    }
    if (!before && !opts.after) await this.markRead(conversationId, isCustomer, otherUserId, user.id);
    const full = await this.prisma.conversation.findUniqueOrThrow({
      where: { id: c.id },
      include: {
        customer: { select: { id: true, name: true } },
        professional: { select: { id: true, businessName: true, user: { select: { id: true, name: true } } } },
        request: { select: { id: true, title: true, status: true } },
        job: { select: { id: true, status: true } },
      },
    });
    return {
      conversation: full,
      hasMore,
      /** Only after opening at a search result: there are later messages still to load. */
      hasNewer,
      /** Messages I sent up to this moment have been seen by the other person. */
      otherLastReadAt: isCustomer ? full.professionalLastReadAt : full.customerLastReadAt,
      /** Contact details can be shared freely (they have a job together); otherwise they are hidden. */
      contactsOpen: await this.contacts.connected(full.customerId, full.professionalId),
      messages: items.reverse().map((m) => ({ ...m, attachmentUrl: this.storage.signedUrl(m.attachmentKey), mine: m.senderId === user.id })),
    };
  }

  async send(conversationId: string, user: AuthUser, body: string, attachmentKey?: string, voice?: { key: string; durationSec?: number }) {
    const { isCustomer, otherUserId } = await this.assertParticipant(conversationId, user);
    if (!body?.trim() && !attachmentKey && !voice?.key) throw new BadRequestException('Message is empty');
    let attachmentName: string | undefined;
    let attachmentMime: string | undefined;
    let durationSec: number | undefined;
    if (voice?.key) {
      if (attachmentKey) throw new BadRequestException('Send the voice message on its own');
      this.storage.assertOwned(voice.key, user.id, 'voice');
      const file = await this.storage.readOwned(voice.key, user.id, 'voice');
      attachmentKey = voice.key;
      attachmentName = voice.key.split('/').pop();
      attachmentMime = file.mime;
      durationSec = Math.min(VOICE_MAX_SECONDS, Math.max(1, Math.round(Number(voice.durationSec) || 1)));
      body = '';
    } else if (attachmentKey) {
      this.storage.assertOwned(attachmentKey, user.id, 'message');
      attachmentName = attachmentKey.split('/').pop();
      attachmentMime = /\.pdf$/i.test(attachmentKey) ? 'application/pdf' : 'image';
    }
    // Before an accepted job together, contact details in the message are hidden.
    const conv = await this.prisma.conversation.findUniqueOrThrow({ where: { id: conversationId }, select: { customerId: true, professionalId: true } });
    let text = body?.trim() ?? '';
    let contactHidden = false;
    if (text && !(await this.contacts.connected(conv.customerId, conv.professionalId))) ({ text, hidden: contactHidden } = await this.contacts.clean(text, user.id, 'message'));
    const now = new Date();
    const msg = await this.prisma.message.create({
      data: { conversationId, senderId: user.id, kind: durationSec ? 'VOICE' : 'TEXT', body: text, attachmentKey, attachmentName, attachmentMime, durationSec },
      include: { sender: { select: { id: true, name: true } } },
    });
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: now, ...(isCustomer ? { customerLastReadAt: now } : { professionalLastReadAt: now }) },
    });
    const payload = { ...msg, attachmentUrl: this.storage.signedUrl(msg.attachmentKey) };
    this.realtime.emitToUser(otherUserId, 'message', { ...payload, mine: false });
    this.realtime.emitToUser(user.id, 'message', { ...payload, mine: true });
    await this.notifications.notify({
      userId: otherUserId,
      type: 'NEW_MESSAGE',
      title: `New message from ${msg.sender?.name ?? 'UNRET'}`,
      body: msg.body.slice(0, 140) || (msg.kind === 'VOICE' ? '🎤 Voice message' : '📎 Attachment'),
      data: { conversationId, url: `/messages/${conversationId}` },
      collapse: { key: `conversation:${conversationId}`, title: (n) => `${n} new messages from ${msg.sender?.name ?? 'UNRET'}` },
    });
    return { ...payload, contactHidden };
  }

  /**
   * Searches the text of the user's conversations, ignoring case and Romanian diacritics ("tantar" finds "țânțar").
   * With `conversationId`, only that conversation. Newest matches first.
   */
  async search(user: AuthUser, q: string, conversationId?: string) {
    const term = (q ?? '').trim().slice(0, 100);
    if (term.length < 2) return { query: term, results: [] };
    if (conversationId) await this.assertParticipant(conversationId, user);
    const pattern = `%${likeEscape(term)}%`;
    const mine = Prisma.sql`(c."customerId" = ${user.id}${user.professionalId ? Prisma.sql` OR c."professionalId" = ${user.professionalId}` : Prisma.empty})`;
    const rows = await this.prisma.$queryRaw<{ id: string; conversationId: string; body: string; kind: string; senderId: string | null; createdAt: Date }[]>`
      SELECT m.id, m."conversationId", m.body, m.kind::text AS kind, m."senderId", m."createdAt"
      FROM "Message" m JOIN "Conversation" c ON c.id = m."conversationId"
      WHERE ${conversationId ? Prisma.sql`m."conversationId" = ${conversationId}` : mine}
        AND m.kind IN ('TEXT', 'SYSTEM')
        AND unaccent(lower(m.body)) LIKE unaccent(lower(${pattern}))
      ORDER BY m."createdAt" DESC
      LIMIT 50`;
    if (!rows.length) return { query: term, results: [] };
    const convs = await this.prisma.conversation.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.conversationId))] } },
      include: {
        customer: { select: { name: true, avatarKey: true } },
        professional: { select: { businessName: true, user: { select: { name: true, avatarKey: true } } } },
        request: { select: { title: true } },
      },
    });
    const byId = new Map(convs.map((c) => [c.id, c]));
    return {
      query: term,
      results: rows.map((r) => {
        const c = byId.get(r.conversationId)!;
        const asCustomer = c.customerId === user.id;
        return {
          messageId: r.id,
          conversationId: r.conversationId,
          kind: r.kind,
          mine: r.senderId === user.id,
          createdAt: r.createdAt,
          snippet: snippet(r.body, term),
          counterpart: asCustomer
            ? { name: c.professional.businessName ?? c.professional.user.name, avatarUrl: this.storage.signedUrl(c.professional.user.avatarKey) }
            : { name: c.customer.name, avatarUrl: this.storage.signedUrl(c.customer.avatarKey) },
          request: c.request,
        };
      }),
    };
  }

  /** System messages record offer/job events inside the relevant conversation. */
  async system(conversationId: string, body: string, tx: Tx = this.prisma) {
    const msg = await tx.message.create({ data: { conversationId, kind: 'SYSTEM', body } });
    await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: new Date() } });
    return msg;
  }

  /** Marks the conversation read for this user and tells the other person ("Seen"). */
  async read(conversationId: string, user: AuthUser) {
    const { isCustomer, otherUserId } = await this.assertParticipant(conversationId, user);
    const readAt = await this.markRead(conversationId, isCustomer, otherUserId, user.id);
    return { conversationId, readAt };
  }

  private async markRead(conversationId: string, isCustomer: boolean, otherUserId: string, readerId: string) {
    const readAt = new Date();
    await this.prisma.conversation.update({ where: { id: conversationId }, data: isCustomer ? { customerLastReadAt: readAt } : { professionalLastReadAt: readAt } });
    // The chat is open, so its "new message" notification is read too.
    await this.prisma.notification.updateMany({ where: { userId: readerId, type: 'NEW_MESSAGE', readAt: null, data: { path: ['conversationId'], equals: conversationId } }, data: { readAt } });
    this.realtime.emitToUser(otherUserId, 'read', { conversationId, readAt });
    return readAt;
  }
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** About 120 characters of the message around the first match, so the result shows why it matched. */
export function snippet(body: string, term: string, width = 120): string {
  // Folding keeps the same length for Romanian letters (ș → s), so positions line up with the original text.
  const at = fold(body).indexOf(fold(term));
  if (body.length <= width || at < 0) return body.length <= width ? body : body.slice(0, width - 1) + '…';
  const start = Math.max(0, Math.min(at - Math.floor((width - term.length) / 3), body.length - width));
  return (start > 0 ? '…' : '') + body.slice(start, start + width).trim() + (start + width < body.length ? '…' : '');
}
