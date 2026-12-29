/** Stable SQL abstraction for D1, Neon Postgres and local test adapters. */
import { fromNeon } from "./neon.ts";
export type SqlValue = string | number | null;
export interface Statement { sql: string; params?: SqlValue[] }
export interface QueryResult<T = Record<string, unknown>> { rows: T[]; changes: number }
export interface WorkspaceDb {
  readonly dialect?: "sqlite" | "postgres";
  query<T = Record<string, unknown>>(statement: Statement): Promise<QueryResult<T>>;
  /** All statements committed together; failure rolls back the batch. */
  batch(statements: Statement[]): Promise<QueryResult[]>;
}
interface D1Result { success: boolean; results?: Record<string, unknown>[]; meta?: { changes?: number } }
interface D1Statement { bind(...args: SqlValue[]): D1Statement; all(): Promise<D1Result> }
export interface D1Binding { prepare(sql: string): D1Statement; batch(statements: D1Statement[]): Promise<D1Result[]> }
function result<T>(r: D1Result): QueryResult<T> {
  if (!r?.success) throw new Error("Workspace database query failed");
  return { rows: (r.results ?? []) as T[], changes: r.meta?.changes ?? 0 };
}
export function fromD1(binding: D1Binding): WorkspaceDb {
  const prepare = (s: Statement) => binding.prepare(s.sql).bind(...(s.params ?? []));
  return {
    dialect:"sqlite",
    async query<T>(s: Statement) { return result<T>(await prepare(s).all()); },
    async batch(stmts) { return (await binding.batch(stmts.map(prepare))).map(r => result(r)); },
  };
}
/**
 * D1 REST documents string-valued parameters. Internal statements use positional
 * placeholders only (no '?' inside SQL literals). Bind strings; encode validated
 * numbers using a fixed SQL cast and null using fixed NULL, never interpolate data.
 */
export function encodeRestStatement(s: Statement): { sql: string; params: string[] } {
  let i = 0;
  const values = s.params ?? [];
  const params: string[] = [];
  const sql = s.sql.replace(/\?/g, () => {
    if (i >= values.length) throw new Error("SQL parameter count mismatch");
    const value = values[i++];
    if (value === null) return "NULL";
    if (typeof value === "number") {
      if (!Number.isSafeInteger(value)) throw new Error("Invalid numeric SQL parameter");
      params.push(String(value));
      return "CAST(? AS INTEGER)";
    }
    params.push(value);
    return "?";
  });
  if (i !== values.length) throw new Error("SQL parameter count mismatch");
  return { sql, params };
}
export function fromD1Rest(config: {accountId: string; databaseId: string; apiToken: string; fetcher?: typeof fetch}): WorkspaceDb {
  if (!/^[a-f0-9]{32}$/i.test(config.accountId) ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(config.databaseId) ||
      !config.apiToken.trim()) throw new Error("Invalid workspace database configuration");
  const url = `https://api.cloudflare.com/client/v4/accounts/${config.accountId}/d1/database/${config.databaseId}/query`;
  const send = async (payload: unknown, count: number) => {
    const response = await (config.fetcher ?? fetch)(url, {
      method: "POST", headers: { authorization: `Bearer ${config.apiToken}`, "content-type": "application/json" },
      body: JSON.stringify(payload), redirect: "error", signal: AbortSignal.timeout(8_000), cache: "no-store",
    });
    if (!response.ok) throw new Error("Workspace database unavailable");
    const body = await response.json() as { success?: boolean; result?: D1Result[] };
    if (!body.success || !Array.isArray(body.result) || body.result.length !== count)
      throw new Error("Workspace database query failed");
    return body.result;
  };
  return {
    dialect:"sqlite",
    async query<T>(s: Statement) { return result<T>((await send(encodeRestStatement(s), 1))[0]); },
    async batch(stmts) {
      if (!stmts.length) return [];
      return (await send({batch: stmts.map(encodeRestStatement)}, stmts.length)).map(r => result(r));
    },
  };
}
export class WorkspaceError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status = 400) { super(message); this.code=code; this.status=status; }
}
let configured: WorkspaceDb | undefined;
/** Integration hook for a Worker binding. Do not expose an untrusted client SQL endpoint. */
export function configureWorkspaceDb(db: WorkspaceDb): void { configured = db; }
/** Optional restricted runtime credential; retain the legacy secret for rollback.
 * An explicitly present but invalid runtime credential must never fall back to the old role.
 */
export function selectNeonUrl(env: Record<string,string|undefined>): string | undefined {
  const runtimeUrl = env.WORKSPACE_RUNTIME_DATABASE_URL;
  if (runtimeUrl !== undefined) {
    if (!runtimeUrl.trim() || env.WORKSPACE_DB_PROVIDER === "d1")
      throw new WorkspaceError("WORKSPACE_UNAVAILABLE","Invalid runtime database configuration.",503);
    return runtimeUrl;
  }
  return env.WORKSPACE_DB_PROVIDER === "d1" ? undefined : env.DATABASE_URL;
}
export function getWorkspaceDb(): WorkspaceDb {
  if (configured) return configured;
  const env: Record<string,string|undefined> = typeof process !== "undefined" ? process.env : {};
  const provider=env.WORKSPACE_DB_PROVIDER;
  if(provider&&provider!=="neon"&&provider!=="d1")
    throw new WorkspaceError("WORKSPACE_UNAVAILABLE","Invalid workspace database provider.",503);
  // Prefer Neon on the owner's new deployment. Do not silently fail over
  // after a configured Neon error (that would split private user data).
  const neonUrl = selectNeonUrl(env);
  if(neonUrl){
    configured=fromNeon(neonUrl);
    return configured;
  }
  if(provider==="neon")throw new WorkspaceError("WORKSPACE_UNAVAILABLE","Neon DATABASE_URL is not configured.",503);
  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const databaseId = env.CLOUDFLARE_D1_DATABASE_ID;
  const apiToken = env.CLOUDFLARE_D1_API_TOKEN ?? env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !databaseId || !apiToken)
    throw new WorkspaceError("WORKSPACE_UNAVAILABLE", "Persistent workspace storage is not configured.", 503);
  configured = fromD1Rest({accountId,databaseId,apiToken});
  return configured;
}
export const sql = (statement: string, ...params: SqlValue[]): Statement => ({sql:statement,params});
export async function rows<T>(db: WorkspaceDb, statement: string, ...params: SqlValue[]): Promise<T[]> {
  return (await db.query<T>(sql(statement,...params))).rows;
}
export async function one<T>(db: WorkspaceDb, statement: string, ...params: SqlValue[]): Promise<T | null> {
  return (await rows<T>(db,statement,...params))[0] ?? null;
}
