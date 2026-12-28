/** An omitted list is not evidence of either success or failure. */
export type PersistenceState = "confirmed" | "unconfirmed" | "unknown";
export function catalogPersistence(
  id: string,
  persistedEventIds?: string[],
): PersistenceState {
  return persistedEventIds === undefined
    ? "unknown"
    : persistedEventIds.includes(id)
      ? "confirmed"
      : "unconfirmed";
}
