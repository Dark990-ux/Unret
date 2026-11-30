/**
 * "On my way": the professional tells the customer they set off and when they expect to arrive.
 * Optionally (app, with permission) they share their live position until they arrive; it is deleted on arrival,
 * on start or cancellation, and is never shown once it is older than LIVE_FRESH_MINUTES or the trip is older than TRIP_HOURS.
 */
export const ETA_CHOICES = [10, 15, 20, 30, 45, 60] as const;
/** "On my way" is possible from this long before the appointment (or any time for an unscheduled job). */
export const ON_MY_WAY_WINDOW_HOURS = 12;
/** A trip older than this is treated as over (no countdown, no position). */
export const TRIP_HOURS = 3;
/** A shared position older than this is not shown. */
export const LIVE_FRESH_MINUTES = 10;

type Trip = { enRouteAt: Date | null; etaAt: Date | null; arrivedAt: Date | null; proLat: number | null; proLng: number | null; proLocationAt: Date | null; status: string };

export function arrivalView(j: Trip, now = new Date()) {
  const active = !!j.enRouteAt && !j.arrivedAt && ['ACCEPTED', 'SCHEDULED'].includes(j.status) && now.getTime() - j.enRouteAt.getTime() < TRIP_HOURS * 3600e3;
  const live = active && j.proLat != null && j.proLng != null && !!j.proLocationAt && now.getTime() - j.proLocationAt.getTime() < LIVE_FRESH_MINUTES * 60e3;
  if (!active && !j.arrivedAt) return null;
  return {
    state: j.arrivedAt ? ('arrived' as const) : ('on_the_way' as const),
    enRouteAt: j.enRouteAt,
    etaAt: active ? j.etaAt : null,
    arrivedAt: j.arrivedAt,
    /** Only while on the way, recent, and shared by the professional. */
    position: live ? { lat: j.proLat!, lng: j.proLng!, at: j.proLocationAt! } : null,
  };
}

/** Whether the professional can tap "On my way" now. */
export function canSetOff(j: { status: string; scheduledStartAt: Date | null; arrivedAt: Date | null }, now = new Date()) {
  if (!['ACCEPTED', 'SCHEDULED'].includes(j.status) || j.arrivedAt) return false;
  return !j.scheduledStartAt || j.scheduledStartAt.getTime() - now.getTime() <= ON_MY_WAY_WINDOW_HOURS * 3600e3;
}

export const CLEAR_POSITION = { proLat: null, proLng: null, proLocationAt: null };

/** "Book now": a new instant booking can be declined for free during its first hours. */
export const DECLINE_BOOKING_HOURS = 2;
export function canDeclineBooking(j: { status: string; createdAt: Date; instantBooking?: boolean; request?: { instantBooking: boolean } }, now = new Date()) {
  const instant = j.instantBooking ?? j.request?.instantBooking ?? false;
  return instant && ['ACCEPTED', 'SCHEDULED'].includes(j.status) && now.getTime() - j.createdAt.getTime() < DECLINE_BOOKING_HOURS * 3600e3;
}
