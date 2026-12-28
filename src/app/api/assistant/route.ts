import { createAssistantController } from "../../../server/ai/controller.ts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const POST = createAssistantController();
