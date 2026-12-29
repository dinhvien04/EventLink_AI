import type { Event } from "../contracts/eventlink.ts";
const ICT_OFFSET = 7 * 3600000;
export function vietnamDayStart(now: number): number {
  return Math.floor((now + ICT_OFFSET) / 86400000) * 86400000 - ICT_OFFSET;
}
/** Known end is authoritative. A missing end stays visible through the Vietnam
 * civil day of the announced start, without inventing an event end time.
 * Undated leads remain unknown, not asserted as ongoing. */
export function isDiscoveryVisible(event: Pick<Event,"startsAt"|"endsAt">,now:number): boolean {
  if (!Number.isFinite(now) || now <= 0) return true;
  const end=event.endsAt ? Date.parse(event.endsAt) : NaN;
  if(Number.isFinite(end)) return end > now;
  const start=event.startsAt ? Date.parse(event.startsAt) : NaN;
  return !Number.isFinite(start) || start >= vietnamDayStart(now);
}
