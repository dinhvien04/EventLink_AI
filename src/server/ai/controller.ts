import { getWorkspaceDb, WorkspaceError, type WorkspaceDb } from "../db/client.ts";
import { createIntegratedToolRuntime } from "../db/integration.ts";
import { failure, guardOrigin, readJson, reserveAssistantInference, sessionFor, success, type Session } from "../db/session.ts";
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
        // Reserve global and active-owner quotas, serialized against erasure.
        if (!await reserveAssistantInference(db, session!.ownerId, now))
          throw new WorkspaceError("QUOTA_EXCEEDED", "Assistant inference budget exhausted.", 429);
      };
      return success(await runAssistant(input, runtime, model, reserve, signal), session);
    } catch (error) {
      return failure(error, session);
    }
  };
}
