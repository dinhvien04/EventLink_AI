import { getWorkspaceDb, WorkspaceError, type WorkspaceDb } from "../db/client.ts";
import { createIntegratedToolRuntime } from "../db/integration.ts";
import { failure, guardOrigin, readJson, reserveQuota, sessionFor, success, type Session } from "../db/session.ts";
import { parseAssistant, runAssistant } from "./assistant.ts";
import { withinDeadline } from "./deadline.ts";
import { createWorkersAi, modelConfig, type Model } from "./workers-ai.ts";

export function createAssistantController(getDb: () => WorkspaceDb = getWorkspaceDb, getModel: () => Model = () => createWorkersAi(modelConfig())) {
  return async function POST(req: Request): Promise<Response> {
    let session: Session | undefined;
    try {
      const signal = AbortSignal.any([req.signal, AbortSignal.timeout(24000)]);
      guardOrigin(req);
      const input = parseAssistant(await withinDeadline(signal, () => readJson(req)));
      const model = getModel();
      const db = getDb();
      session = await withinDeadline(signal, () => sessionFor(req, db));
      const runtime = createIntegratedToolRuntime({ db, ownerId: session.ownerId });
      const reserve = async () => {
        if (signal.aborted) throw new WorkspaceError("TIMEOUT", "Assistant request timed out.", 504);
        const now = new Date().toISOString();
        // Charge each inference call before the network request, never refund ambiguous failures.
        // Day-scoped pseudonymous quota key: do not retain a raw owner id in
        // the new quota bucket. Existing maintenance removes old day buckets.
        const dayKey = Buffer.from(await crypto.subtle.digest("SHA-256",
          new TextEncoder().encode("assistant:" + now.slice(0,10) + ":" + session!.ownerId))).toString("hex");
        if (!await reserveQuota(db, "assistant:day", 20, now) ||
            !await reserveQuota(db, "assistant:session:" + dayKey, 6, now))
          throw new WorkspaceError("QUOTA_EXCEEDED", "Assistant inference budget exhausted.", 429);
      };
      return success(await runAssistant(input, runtime, model, reserve, signal), session);
    } catch (error) {
      return failure(error, session);
    }
  };
}
