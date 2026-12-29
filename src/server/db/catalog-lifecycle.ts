import {vietnamDayStart} from "../../lib/event-lifecycle.ts";
import {sql} from "./client.ts";
/** SQL predicate over the fixed event alias e; data remains for direct detail
 * and history. Apply before ordering/pagination, including explicit dates. */
export function activeCatalogWindow(now:string) {
 return sql("(e.ends_at > ? OR (e.ends_at IS NULL AND (e.starts_at IS NULL OR e.starts_at >= ?)))",
   now,new Date(vietnamDayStart(Date.parse(now))).toISOString());
}
