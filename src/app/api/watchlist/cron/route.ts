import { createWatchCronHandler } from "../../../../server/watchlist/job.ts";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=60;
export const GET=createWatchCronHandler();
