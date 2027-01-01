import { withinDeadline } from "./deadline.ts";
import { WorkspaceError } from "../db/client.ts";

export interface ModelCall { id: string; type: "function"; function: { name: string; arguments: string } }
export type ModelMessage =
  | { role: "system" | "user" | "assistant"; content: string }
  | { role: "assistant"; content: null; tool_calls: ModelCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
export interface ModelTurn { calls: ModelCall[]; content?: string }
export type Model = (messages: ModelMessage[], tools: readonly unknown[], signal: AbortSignal) => Promise<ModelTurn>;
type Config = { account: string; token: string; model: string };
const unavailable = () => new WorkspaceError("SERVICE_UNAVAILABLE", "Assistant inference is unavailable.", 503);
const invalid = () => new WorkspaceError("INVALID_RESPONSE", "Invalid assistant inference response.", 502);

type Env = Record<string, string | undefined>;
export function configIssues(env: Env = process.env) {
  const checks = {
    EVENTLINK_AI_ENABLED: /^1$/,
    CLOUDFLARE_ACCOUNT_ID: /^[a-f0-9]{32}$/i,
    CLOUDFLARE_AI_API_TOKEN: /^[!-~]+$/,
    EVENTLINK_AI_MODEL: /^@cf\/[\w.-]+\/[\w.-]+$/,
  };
  const missing: string[] = [], invalid: string[] = [];
  for (const [name, pattern] of Object.entries(checks)) {
    const value = env[name];
    if (!value?.trim()) missing.push(name);
    else if (!pattern.test(value)) invalid.push(name);
  }
  return { missing, invalid };
}

export class ConfigError extends WorkspaceError {
  readonly issues: ReturnType<typeof configIssues>;
  constructor(issues: ReturnType<typeof configIssues>) {
    super("SERVICE_UNAVAILABLE", "Assistant inference is unavailable.", 503);
    this.issues = issues;
  }
}

export function modelConfig(env: Env = process.env): Config {
  const issues = configIssues(env);
  if (issues.missing.length || issues.invalid.length) throw new ConfigError(issues);
  return { account: env.CLOUDFLARE_ACCOUNT_ID!, token: env.CLOUDFLARE_AI_API_TOKEN!, model: env.EVENTLINK_AI_MODEL! };
}

export class ProviderError extends WorkspaceError {
  readonly upstreamStatus: number;
  constructor(status: number) {
    const limited = status === 429;
    super(limited ? "RATE_LIMITED" : "SERVICE_UNAVAILABLE",
      limited ? "AI inference limit reached." : "Assistant inference is unavailable.", limited ? 429 : 503);
    this.upstreamStatus = status;
  }
}

export function parseModelTurn(body: unknown): ModelTurn {
  if (!body || typeof body !== "object" || !("choices" in body) || !Array.isArray(body.choices)) throw invalid();
  const choice = body.choices[0];
  const message = choice?.message;
  if (!message || message.role !== "assistant" || (choice.finish_reason != null && !["stop", "tool_calls"].includes(choice.finish_reason))) throw invalid();
  const raw = message.tool_calls ?? [];
  if (!Array.isArray(raw) || raw.length > 4) throw invalid();
  if (!raw.length) {
    if ((choice.finish_reason != null && choice.finish_reason !== "stop") ||
        typeof message.content !== "string" || !message.content.trim() ||
        message.content.length > 2500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(message.content)) throw invalid();
    // Transport only. The caller must explicitly approve prose before display.
    return { calls: [], content: message.content.trim() };
  }
  // A tool plan never carries displayable prose, even on mixed turns.
  const seen = new Set<string>();
  const calls: ModelCall[] = [];
  for (const call of raw) {
    if (call?.type !== "function" || typeof call.id !== "string" ||
        !/^[\w.-]{1,128}$/.test(call.id) || seen.has(call.id) ||
        typeof call.function?.name !== "string" || !/^[a-z_]{1,80}$/.test(call.function.name) ||
        typeof call.function.arguments !== "string" || call.function.arguments.length > 8000) throw invalid();
    seen.add(call.id);
    calls.push({ id: call.id, type: "function", function: { name: call.function.name, arguments: call.function.arguments } });
  }
  return { calls };
}

async function readTurn(response: Response, signal: AbortSignal): Promise<ModelTurn> {
  const reader = response.body?.getReader();
  if (!reader) throw invalid();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await withinDeadline(signal, () => reader.read());
      if (done) break;
      size += value.byteLength;
      if (size > 65536) throw invalid();
      chunks.push(value);
    }
    return parseModelTurn(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally { reader.releaseLock(); }
}

export function createWorkersAi(config: Config, fetcher: typeof fetch = fetch, timeoutMs = 9000): Model {
  return async (messages, tools, signal) => {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
    let response: Response | undefined;
    try {
      response = await withinDeadline(deadline, () =>
        fetcher(`https://api.cloudflare.com/client/v4/accounts/${config.account}/ai/v1/chat/completions`, {
          method: "POST", headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
          // The Workers AI chat endpoint rejects null content on tool-call turns.
          body: JSON.stringify({ model: config.model, ...(tools.length ? { tools } : {}), max_tokens: 512, temperature: 0, stream: false,
            messages: messages.map(m => m.content === null ? { ...m, content: "" } : m),
          }),
          redirect: "error", cache: "no-store", signal: deadline,
        }));
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new ProviderError(response.status);
      }
      return await readTurn(response, deadline);
    } catch (error) {
      if (deadline.aborted || (error instanceof Error && error.name === "TimeoutError"))
        throw new WorkspaceError("TIMEOUT", "Assistant request timed out.", 504);
      if (error instanceof ProviderError) throw error;
      throw response ? invalid() : unavailable();
    }
  };
}
