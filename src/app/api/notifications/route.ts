import "../../../server/notifications/composition.ts";
import { createNotificationController } from "../../../server/notifications/controller.ts";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const controller = createNotificationController();
export const GET = controller.GET;
export const PATCH = controller.PATCH;
export const POST = controller.POST;
