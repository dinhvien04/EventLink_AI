import { RetrievalError, type ProviderName } from "./types.ts";
export interface Limits {
  requestsPerMinute: number;
  callsPerDay: number;
  callsPerMonth: number;
  perRequestSearchCalls: number;
  perRequestReads: number;
  /** On-demand discovery only; verification/collection retain their own stricter caps. */
  perDiscoveryReads?: number;
  requestTimeoutMs: number;
}
const integer = (s: string | undefined, fallback: number, max: number) =>
  s && /^\d+$/.test(s) && Number.isSafeInteger(Number(s))
    ? Math.min(max, Number(s))
    : fallback;
export function configuredLimits(
  env: Record<string, string | undefined> = process.env,
): Limits {
  return {
    requestsPerMinute: integer(env.EVENTLINK_REQUESTS_PER_MINUTE, 20, 120),
    callsPerDay: integer(env.EVENTLINK_PROVIDER_CALLS_PER_DAY, 120, 120),
    callsPerMonth: integer(env.EVENTLINK_PROVIDER_CALLS_PER_MONTH, 3000, 3000),
    perRequestSearchCalls: 3,
    perRequestReads: 12,
    perDiscoveryReads: 32,
    requestTimeoutMs: 25_000,
  };
}
/** Local process counters; lead must back them with a shared store and provider billing caps for multi-instance production. */
export class LimitGate {
  private counters = new Map<string, { period: number; count: number }>();
  private cooldown = new Map<ProviderName, number>();
  readonly limits: Limits;
  private readonly now: () => number;
  constructor(limits: Limits, now = Date.now) {
    this.limits = limits;
    this.now = now;
  }
  private consume(
    entries: { key: string; period: number; max: number }[],
    code: "RATE_LIMIT" | "QUOTA",
  ): void {
    for (const { key, period, max } of entries) {
      const prior = this.counters.get(key);
      if ((prior?.period === period ? prior.count : 0) >= max)
        throw new RetrievalError(code);
    }
    for (const { key, period } of entries) {
      const prior = this.counters.get(key);
      this.counters.set(key, {
        period,
        count: prior?.period === period ? prior.count + 1 : 1,
      });
    }
  }
  start(discovery = false, timeoutMs?:number): RequestBudget {
    this.consume(
      [
        {
          key: "requests",
          period: Math.floor(this.now() / 60_000),
          max: this.limits.requestsPerMinute,
        },
      ],
      "RATE_LIMIT",
    );
    return new RequestBudget(this, discovery, timeoutMs);
  }
  provider(name: ProviderName): void {
    const now = this.now();
    if ((this.cooldown.get(name) ?? 0) > now)
      throw new RetrievalError("RATE_LIMIT");
    const date = new Date(now);
    this.consume(
      [
        {
          key: `${name}:day`,
          period: Math.floor(now / 86_400_000),
          max: this.limits.callsPerDay,
        },
        {
          key: `${name}:month`,
          period: date.getUTCFullYear() * 12 + date.getUTCMonth(),
          max: this.limits.callsPerMonth,
        },
      ],
      "QUOTA",
    );
  }
  backoff(name: ProviderName, ms = 60_000): void {
    this.cooldown.set(name, this.now() + ms);
  }
}
export class RequestBudget {
  private searches = 0;
  private reads = 0;
  readonly signal: AbortSignal;
  private readonly gate: LimitGate;
  private readonly discovery: boolean;
  constructor(gate: LimitGate, discovery = false, timeoutMs?:number) {
    this.gate = gate;
    this.discovery = discovery;
    this.signal = AbortSignal.timeout(Math.min(gate.limits.requestTimeoutMs,timeoutMs??gate.limits.requestTimeoutMs));
  }
  useSearch(name: ProviderName): void {
    if (this.signal.aborted) throw new RetrievalError("TIMEOUT");
    if (this.searches >= this.gate.limits.perRequestSearchCalls)
      throw new RetrievalError("QUOTA");
    this.gate.provider(name);
    this.searches++;
  }
  get remainingReads(): number {
    return Math.max(0, (this.discovery ? this.gate.limits.perDiscoveryReads ?? this.gate.limits.perRequestReads : this.gate.limits.perRequestReads) - this.reads);
  }
  get readsUsed(): number { return this.reads; }
  useRead(): void {
    if (this.signal.aborted) throw new RetrievalError("TIMEOUT");
    if (!this.remainingReads)
      throw new RetrievalError(this.discovery ? "READ_LIMIT" : "QUOTA");
    this.reads++;
  }
}
