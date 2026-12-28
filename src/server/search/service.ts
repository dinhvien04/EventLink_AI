import { TtlCache } from "./cache.ts";
import { type LimitGate, type RequestBudget } from "./limits.ts";
import {
  RetrievalError,
  type SearchProvider,
  type SearchQuery,
  type SearchHit,
} from "./types.ts";
export class SearchService {
  private readonly cache = new TtlCache<SearchHit[]>(5 * 60_000, 128);
  private readonly providers: SearchProvider[];
  private readonly gate: LimitGate;
  constructor(providers: SearchProvider[], gate: LimitGate) {
    this.providers = providers;
    this.gate = gate;
  }
  /** Consume results in provider order. Failed/insufficient *usable* results trigger bounded fallback. */
  async search(
    query: SearchQuery,
    budget: RequestBudget,
    accept: (hit: SearchHit) => Promise<boolean>,
    minimum = 3,
  ): Promise<{ warnings: string[]; attempted: number; accepted: number }> {
    const warnings: string[] = [];
    const seen = new Set<string>();
    let accepted = 0;
    let attempted = 0;
    let succeeded = 0;
    if (!this.providers.length)
      return {
        warnings: ["NO_SEARCH_PROVIDER_CONFIGURED"],
        attempted,
        accepted,
      };
    for (const provider of this.providers) {
      if (budget.signal.aborted || accepted >= minimum) break;
      const key = JSON.stringify([
        provider.name,
        query.query,
        query.locale,
        query.limit,
      ]);
      let hits = this.cache.get(key);
      if (!hits) {
        try {
          budget.useSearch(provider.name);
          attempted++;
          hits = await provider.search(
            query,
            AbortSignal.any([budget.signal, AbortSignal.timeout(6000)]),
          );
          this.cache.set(key, hits);
        } catch (err) {
          const e =
            err instanceof RetrievalError
              ? err
              : new RetrievalError("UNAVAILABLE");
          if (e.code === "RATE_LIMIT" && e.retryAfterMs !== undefined)
            this.gate.backoff(provider.name, e.retryAfterMs);
          else if (e.code === "QUOTA") this.gate.backoff(provider.name, 60_000);
          warnings.push(`${provider.name.toUpperCase()}_${e.code}`);
          continue;
        }
      }
      succeeded++;
      // Leave budget for fallback when high-ranked pages cannot be normalized.
      for (const hit of hits.slice(0, 2)) {
        if (accepted >= minimum || budget.signal.aborted) break;
        if (seen.has(hit.url)) continue;
        seen.add(hit.url);
        try {
          if (await accept(hit)) accepted++;
        } catch (err) {
          const e =
            err instanceof RetrievalError
              ? err
              : new RetrievalError("UNAVAILABLE");
          warnings.push(`SOURCE_${e.code}`);
          if (e.code === "QUOTA" || e.code === "TIMEOUT") break;
        }
      }
    }
    if (!succeeded) warnings.push("SEARCH_UNAVAILABLE");
    else if (!accepted) warnings.push("NO_VERIFIABLE_EVENT_FOUND");
    if (budget.signal.aborted) warnings.push("REQUEST_TIMEOUT");
    return { warnings: [...new Set(warnings)], attempted, accepted };
  }
}
