import { createDailyDiscoveryHandler } from "../../../../server/db/discovery/job.ts";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
export const GET=createDailyDiscoveryHandler();
