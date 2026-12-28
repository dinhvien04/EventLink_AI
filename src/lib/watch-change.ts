import type { WatchRecord } from "../contracts/eventlink.ts";
import { isWatchResponse } from "./validate.ts";

export const watchChangeBody = (id: string, enabled: boolean) => ({
  id,
  enabled,
  consent: true as const,
});
export const isWatchChangeFor =
  (record: WatchRecord, enabled: boolean) =>
  (value: unknown): value is { watch: WatchRecord } =>
    isWatchResponse(value) &&
    value.watch.id === record.id &&
    value.watch.eventId === record.eventId &&
    value.watch.enabled === enabled;
