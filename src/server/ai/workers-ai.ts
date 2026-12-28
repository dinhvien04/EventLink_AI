import { WorkspaceError } from "../db/client.ts";

export interface ModelCall { id: string; type: "function"; function: { name: string; arguments: string } }
export type ModelMessage =
  | { role: "system" | "user" | "assistant"; content: string }
  | { role: "assistant"; content: null; tool_calls: ModelCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
export interface ModelTurn { calls: ModelCall[] }
export type Model = (messages: ModelMessage[], tools: readonly unknown[], signal: AbortSignal) => Promise<ModelTurn>;
type Config = { account: string; token: string; model: string };
const unavailable = () => new WorkspaceError("SERVICE_UNAVAILABLE", "Assistant inference is unavailable.", 503);
const invalid = () => new WorkspaceError("INVALID_RESPONSE", "Invalid assistant inference response.", 502);

export function modelConfig(env: Record<string, string | undefined> = process.env): Config {
  const account = env.CLOUDFLARE_ACCOUNT_ID ?? "";
  const token = env.CLOUDFLARE_AI_API_TOKEN ?? "";
  const model = env.EVENTLINK_AI_MODEL ?? "";
  // Explicit opt-in: never silently select a paid or third-party model.
  if (env.EVENTLINK_AI_ENABLED !== "1" || !/^[a-f0-9]{32}$/i.test(account) ||
      !token.trim() || !/^@cf\/[\w.-]+\/[\w.-]+$/.test(model)) throw unavailable();
  return { account, token, model };
}

export function parseModelTurn(body: unknown): ModelTurn {
  if (!body || typeof body !== "object" || !("choices" in body) || !Array.isArray(body.choices)) throw invalid();
  const choice = body.choices[0];
  const message = choice?.message;
  if (!message || message.role !== "assistant" || choice.finish_reason === "length") throw invalid();
  if (message.tool_calls == null) {
    if (typeof message.content !== "string") throw invalid();
    // The model's prose is deliberately not returned as verified event information.
    return { calls: [] };
  }
  if (!Array.isArray(message.tool_calls) || message.tool_calls.length > 4) throw invalid();
  const seen = new Set<string>();
  const calls: ModelCall[] = [];
  for (const call of message.tool_calls) {
    if (call?.type !== "function" || typeof call.id !== "string" ||
        !/^[\w.-]{1,128}$/.test(call.id) || seen.has(call.id) ||
        typeof call.function?.name !== "string" || !/^[a-z_]{1,80}$/.test(call.function.name) ||
        typeof call.function.arguments !== "string" || call.function.arguments.length > 8000) throw invalid();
    seen.add(call.id);
    calls.push({ id: call.id, type: "function", function: { name: call.function.name, arguments: call.function.arguments } });
  }
  return { calls };
}

export function createWorkersAi(config: Config, fetcher: typeof fetch = fetch): Model {
  return async (messages, tools, signal) => {
    let response: Response;
    try {
      response = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${config.account}/ai/v1/chat/completions`, {
        method: "POST", headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
        body: JSON.stringify({ model: config.model, messages, tools, max_tokens: 512, temperature: 0, stream: false }),
        redirect: "error", cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
      });
    } catch {
      if (signal.aborted) throw new WorkspaceError("TIMEOUT", "Assistant request timed out.", 504);
      throw unavailable();
    }
    if (response.status === 429) throw new WorkspaceError("RATE_LIMITED", "AI inference limit reached.", 429);
    if (!response.ok) throw unavailable();
    try {
      const reader = response.body?.getReader();
      if (!reader) throw invalid();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 65536) { await reader.cancel(); throw invalid(); }
          chunks.push(value);
        }
      } finally { reader.releaseLock(); }
      return parseModelTurn(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    } catch { throw invalid(); }
  };
}
