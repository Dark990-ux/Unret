/** A customer can be rated within this many days after the job. */
export const RATE_DAYS = 30;

/** Can the professional rate this job's customer now? After a completed job, or a cancelled one whose time had come (e.g. a no-show). */
export function canRateCustomer(j: { status: string; completedAt: Date | null; cancelledAt: Date | null; scheduledStartAt: Date | null; customerRating?: unknown }, now = Date.now()) {
  if (j.customerRating) return false;
  if (j.status === 'COMPLETED' && j.completedAt) return now - j.completedAt.getTime() < RATE_DAYS * 864e5;
  if (j.status === 'CANCELLED' && j.cancelledAt && j.scheduledStartAt && j.scheduledStartAt <= j.cancelledAt) return now - j.cancelledAt.getTime() < RATE_DAYS * 864e5;
  return false;
}
