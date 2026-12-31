import {vietnamDayStart} from "../../lib/event-lifecycle.ts";
import {sql} from "./client.ts";

/** Filter before pagination. Only an explicit later schedule on the same
 * official page can restore a paused event. Ticket inventory is independent. */
export function activeCatalogWindow(now:string) {
 return sql(`(e.ends_at > ? OR (e.ends_at IS NULL AND (e.starts_at IS NULL OR e.starts_at >= ?)))
   AND NOT EXISTS (
     SELECT 1 FROM workspace_evidence paused
     WHERE paused.event_id=e.id AND paused.url=e.official_url
       AND paused.source_type IN ('official_organizer','authorized_seller')
       AND paused.retrieved_at<=?
       AND ((paused.claim='event_lifecycle' AND paused.excerpt IN ('eventStatus=EventCancelled','eventStatus=EventPostponed'))
         OR (paused.claim='event_closed' AND paused.excerpt LIKE 'eventStatus=%EventCancelled;%'))
       AND NOT EXISTS (
         SELECT 1 FROM workspace_evidence resumed
         WHERE resumed.event_id=e.id AND resumed.url=paused.url
           AND resumed.source_type=paused.source_type AND resumed.claim='event_lifecycle'
           AND resumed.excerpt IN ('eventStatus=EventScheduled','eventStatus=EventRescheduled')
           AND resumed.retrieved_at>paused.retrieved_at AND resumed.retrieved_at<=?
       )
   )`,now,new Date(vietnamDayStart(Date.parse(now))).toISOString(),now,now);
}
