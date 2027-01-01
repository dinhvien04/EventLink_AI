import { boundedRead } from "./deadline.ts";
import { TtlCache } from "./cache.ts";
import { type LimitGate, type RequestBudget } from "./limits.ts";
import {
  RetrievalError,
  type SearchProvider,
  type SearchQuery,
  type SearchHit,
} from "./types.ts";
export type PreferredSearchProvider = "tavily" | "exa";
export interface SequentialSearchQuota {
  exhausted(name: PreferredSearchProvider): Promise<boolean>;
  reserve(name: PreferredSearchProvider): Promise<{status: "reserved"; period: string} | {status: "exhausted"} | {status: "primary_not_exhausted"}>;
  markExhausted(name: PreferredSearchProvider, period: string): Promise<void>;
}
export class SearchService {
  private readonly cache = new TtlCache<SearchHit[]>(5 * 60_000, 128);
  private readonly providers: SearchProvider[];
  private readonly gate: LimitGate;
  constructor(providers: SearchProvider[], gate: LimitGate) {
    this.providers = providers;
    this.gate = gate;
  }
  get usesCreditPriority() { return this.providers.some(p => p.name === "tavily" || p.name === "exa"); }
  /** Consume results in provider order. Failed/insufficient *usable* results trigger bounded fallback. */
  async search(
    query: SearchQuery,
    budget: RequestBudget,
    accept: (hit: SearchHit) => Promise<boolean>,
    minimum = 3,
    quota?: SequentialSearchQuota,
    concurrency = 1,
    enough?: () => boolean,
  ): Promise<{ warnings: string[]; attempted: number; accepted: number; hits: SearchHit[]; retryAfterMs?: number }> {
    const warnings: string[] = [];
    const seen = new Set<string>();
    const discoveryHits: SearchHit[] = [];
    let accepted = 0;
    let attempted = 0;
    let succeeded = 0;
    let retryAfterMs: number | undefined;
    if (!this.providers.length)
      return {
        warnings: ["NO_SEARCH_PROVIDER_CONFIGURED"],
        attempted,
        accepted,
        hits: discoveryHits,
      };
    const ordered = quota ? (["tavily", "exa"] as const).flatMap(name => this.providers.find(p => p.name === name) ?? []) : this.providers;
    providers: for (const provider of ordered) {
      if (budget.signal.aborted || accepted >= minimum) break;
      const preferred = quota ? provider.name as PreferredSearchProvider : undefined;
      const key = JSON.stringify([
        provider.name,
        query.query,
        query.locale,
        query.limit,
        query.country,
      ]);
      let hits = this.cache.get(key);
      let reservationPeriod: string | undefined;
      if (hits && quota && preferred === "exa" && !await quota.exhausted("tavily")) {
        warnings.push("TAVILY_PRIMARY_NOT_EXHAUSTED"); break;
      }
      if (!hits) {
        if (quota && preferred) {
          // Local rate/deadline limits are not provider credit exhaustion.
          try { budget.useSearch(provider.name); }
          catch (err) {
            const e = err instanceof RetrievalError ? err : new RetrievalError("UNAVAILABLE");
            if (await quota.exhausted(preferred)) { warnings.push(`${preferred.toUpperCase()}_QUOTA`); continue; }
            warnings.push(`${provider.name.toUpperCase()}_${e.code}`); break;
          }
          // Deliberately outside the catch for upstream errors: DB failure
          // cannot be treated as an excuse to spend another provider's credits.
          const reservation = await quota.reserve(preferred);
          if (reservation.status === "primary_not_exhausted") { warnings.push("TAVILY_PRIMARY_NOT_EXHAUSTED"); break; }
          if (reservation.status === "exhausted") { warnings.push(`${preferred.toUpperCase()}_QUOTA`); continue; }
          reservationPeriod = reservation.period;
          if (budget.signal.aborted) { warnings.push("REQUEST_TIMEOUT"); break; }
        }
        try {
          if (!quota) budget.useSearch(provider.name);
          attempted++;
          const signal = AbortSignal.any([budget.signal, AbortSignal.timeout(6000)]);
          hits = await boundedRead(signal, () => provider.search(query,signal));
          this.cache.set(key, hits);
        } catch (err) {
          const e =
            err instanceof RetrievalError
              ? err
              : new RetrievalError("UNAVAILABLE");
          if (e.code === "RATE_LIMIT" && e.retryAfterMs !== undefined) {
            retryAfterMs = Math.max(retryAfterMs ?? 0, e.retryAfterMs);
            this.gate.backoff(provider.name, e.retryAfterMs);
          }
          else if (e.code === "QUOTA" && !quota) this.gate.backoff(provider.name, 60_000);
          warnings.push(`${provider.name.toUpperCase()}_${e.code}`);
          if (quota && preferred) {
            if (e.code !== "QUOTA") break;
            if (reservationPeriod) await quota.markExhausted(preferred, reservationPeriod);
          }
          continue;
        }
      }
      succeeded++;
      if (!hits.length) warnings.push("SEARCH_NO_RESULTS");
      // All leads survive reader failure; never confuse indexed snippets with event evidence.
      const candidates = hits.slice(0, quota ? 10 : 2).filter(hit => {
        if (seen.has(hit.url)) return false;
        seen.add(hit.url);
        discoveryHits.push(hit);
        return true;
      });
      const width = Math.max(1, Math.min(3, concurrency));
      for (let i = 0; i < candidates.length && accepted < minimum && !budget.signal.aborted; i += width) {
        if (!budget.remainingReads) { warnings.push("SOURCE_READ_LIMIT"); break; }
        const outcomes = await Promise.allSettled(candidates.slice(i, i + width).map(hit => accept(hit)));
        for (const result of outcomes) {
          if (result.status === "fulfilled") { if (result.value) accepted++; continue; }
          const e = result.reason instanceof RetrievalError ? result.reason : new RetrievalError("UNAVAILABLE");
          warnings.push(`SOURCE_${e.code}`);
        }
        if (enough?.()) break providers;
        // Individual source timeout/denial isn't a request-wide failure.
        if (!budget.remainingReads) { warnings.push("SOURCE_READ_LIMIT"); break; }
      }
      if (quota) break; // a successful primary response, even empty, never spends Exa
    }
    if (!succeeded) warnings.push("SEARCH_UNAVAILABLE");
    else if (!accepted) warnings.push("NO_VERIFIABLE_EVENT_FOUND");
    if (budget.signal.aborted) warnings.push("REQUEST_TIMEOUT");
    return { warnings: [...new Set(warnings)], attempted, accepted, hits: discoveryHits, ...(retryAfterMs!==undefined?{retryAfterMs}:{}) };
  }
}
