import { Prisma } from '@prisma/client';

/** A system note for a job's history, ready for `jobEvent.create` (see jobEventNote in @unret/shared). */
export const ev = (x: { note: string; data: unknown }) => ({ note: x.note, data: x.data as Prisma.InputJsonValue });
