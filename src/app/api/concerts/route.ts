import { concertControllers } from "../../../server/db/concerts/catalog.ts";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const GET=concertControllers.list;
