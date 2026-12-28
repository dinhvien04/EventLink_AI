import type { WorkspaceDb } from "../db/client.ts";
import { createNeonSmartNotificationStore } from "./neon-store.ts";
import { configureSmartNotificationStore } from "./port.ts";

/** Only a trusted server operator can activate smart storage. SQLite/D1 and
 * deployments without the explicit flag retain #24's legacy mode. If enabled
 * before the migration/grants, operations fail closed (503), never fake smart
 * persistence or silently route to another database. */
export function neonSmartNotificationStoreFor(db:WorkspaceDb) {
  return process.env.EVENTLINK_SMART_NOTIFICATIONS_ENABLED==="1"&&db.dialect==="postgres"
    ? createNeonSmartNotificationStore(db) : null;
}
configureSmartNotificationStore(neonSmartNotificationStoreFor);
