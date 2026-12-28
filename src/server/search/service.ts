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
  reserve(name: PreferredSearchProvider): Promise<boolean>;
  markExhausted(name: PreferredSearchProvider): Promise<void>;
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
    const ordered = quota ? (["tavily", "exa"] as const).flatMap(name => this.providers.find(p => p.name === name) ?? []) : this.providers;
    for (const provider of ordered) {
      if (budget.signal.aborted || accepted >= minimum) break;
      const preferred = quota ? provider.name as PreferredSearchProvider : undefined;
      if (quota && preferred === "exa" && !await quota.exhausted("tavily")) {
        warnings.push("TAVILY_PRIMARY_NOT_EXHAUSTED");
        break;
      }
      const key = JSON.stringify([
        provider.name,
        query.query,
        query.locale,
        query.limit,
      ]);
      let hits = this.cache.get(key);
      if (!hits) {
        if (quota && preferred) {
          if (await quota.exhausted(preferred)) { warnings.push(`${preferred.toUpperCase()}_QUOTA`); continue; }
          // Local rate/deadline limits are not provider credit exhaustion.
          try { budget.useSearch(provider.name); }
          catch (err) {
            const e = err instanceof RetrievalError ? err : new RetrievalError("UNAVAILABLE");
            warnings.push(`${provider.name.toUpperCase()}_${e.code}`); break;
          }
          // Deliberately outside the catch for upstream errors: DB failure
          // cannot be treated as an excuse to spend another provider's credits.
          if (!await quota.reserve(preferred)) { warnings.push(`${preferred.toUpperCase()}_QUOTA`); continue; }
          if (budget.signal.aborted) { warnings.push("REQUEST_TIMEOUT"); break; }
        }
        try {
          if (!quota) budget.useSearch(provider.name);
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
          if (quota && preferred) {
            if (e.code !== "QUOTA") break;
            await quota.markExhausted(preferred);
          }
          continue;
        }
      }
      succeeded++;
      // Leave budget for fallback when high-ranked pages cannot be normalized.
      for (const hit of hits.slice(0, quota ? 6 : 2)) {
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
      if (quota) break; // a successful primary response, even empty, never spends Exa
    }
    if (!succeeded) warnings.push("SEARCH_UNAVAILABLE");
    else if (!accepted) warnings.push("NO_VERIFIABLE_EVENT_FOUND");
    if (budget.signal.aborted) warnings.push("REQUEST_TIMEOUT");
    return { warnings: [...new Set(warnings)], attempted, accepted };
  }
}
