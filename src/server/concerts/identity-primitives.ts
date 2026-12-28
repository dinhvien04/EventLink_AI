/** Explicit source identity only; these are not a fuzzy entity-resolution engine. */
export const occurrencePropertyId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_.:-]{1,80}$/.test(value);
export const occurrenceValue = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_.:-]{1,120}$/.test(value);

/** Mirrors PR #24's exact, accent-preserving name-follow key.
 * This identifies a published name, not a globally unique person.
 */
export function concertArtistFollowKey(name: unknown): string | null {
  if (typeof name !== "string" || !name.trim() || name.length > 120 ||
      /[\u0000-\u001f\u007f;]/u.test(name)) return null;
  return name.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("vi");
}

export const CONCERT_LIFECYCLE = [
  "EventScheduled", "EventRescheduled", "EventPostponed",
  "EventCancelled", "EventMovedOnline",
] as const;
export type ConcertLifecycle = typeof CONCERT_LIFECYCLE[number];
export function isConcertLifecycle(value: unknown): value is ConcertLifecycle {
  return typeof value === "string" && (CONCERT_LIFECYCLE as readonly string[]).includes(value);
}
