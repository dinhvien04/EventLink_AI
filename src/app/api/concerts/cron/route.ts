import { collectConcertBatch } from "../../../../server/concerts/collector.ts";
import { createConcertCronHandler } from "../../../../server/db/concerts/job.ts";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
export const GET=createConcertCronHandler(collectConcertBatch);
