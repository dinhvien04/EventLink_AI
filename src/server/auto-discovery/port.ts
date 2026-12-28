import type { Event } from "../../contracts/eventlink.ts";
import type { WorkspaceDb } from "../db/client.ts";
import type { DiscoveryTask } from "./plan.ts";

/** Persist only direct reviewed event observations, never indexed snippets.
 * A grant is a reference to externally reviewed permission, NOT a notification
 * occurrence identity. No automatic enablement of recurring concert sources. */
export interface DiscoveryObservation {
  event: Event;
  localDate: string;
  observedAt: string;
  artistNames: string[];
  permissions: {url:string;permissionRef:string;expiresAt:string}[];
}
export interface DiscoveryLease {
  day: string;
  key: string;
  token: string;
  leaseUntil: string;
  attempts: number; // increment on claim, inclusive of current attempt
}
export type DiscoveryCompletion = {observations:DiscoveryObservation[]; warnings:string[]; partial:boolean; retryAfterMs?:number};
export interface AutoDiscoveryStore {
  /** Idempotent unique (day,key); never reset attempts or re-open completed work. */
  seedDay(day:string, tasks:readonly DiscoveryTask[], now:string):Promise<number>;
  /** Atomically claim one due job, including expired leases; skip terminal/expired
   * jobs, respect maxAttempts. Mark expired/exhausted jobs dead for inspection. */
  claimDue(now:string, leaseUntil:string, maxAttempts:number):Promise<DiscoveryLease|null>;
  /** Atomic fenced catalog upsert + job completion. Only live matching token;
   * idempotent across unknown commit outcomes. No overwrite of newer event /
   * authoritative ticket/metadata history, no deletion/negative inference, no
   * notifications. Reserve existing catalog-ingest quota for new writes.
   * Check permission expiry and job expiry in the transaction. */
  commit(job:DiscoveryLease,result:DiscoveryCompletion,now:string):Promise<boolean>;
  /** Same live-lease fence. Monotonic attempts; dead is terminal. */
  retry(job:DiscoveryLease,availableAt:string,warning:string,now:string):Promise<boolean>;
  dead(job:DiscoveryLease,warning:string,now:string):Promise<boolean>;
}
type Factory=(db:WorkspaceDb)=>AutoDiscoveryStore|null;
let factory:Factory|undefined;
/** Agent C/Lead composition root; never a client/AI API or in-memory fallback. */
export function configureAutoDiscoveryStore(value:Factory):void{factory=value;}
export const getAutoDiscoveryStore=(db:WorkspaceDb)=>factory?.(db)??null;
