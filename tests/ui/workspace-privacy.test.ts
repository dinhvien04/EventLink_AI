import { test } from "node:test";
import { strict as assert } from "node:assert";
import {
  apiRequest,
  ApiRequestError,
  eraseWorkspace,
  workspaceIsActive,
} from "../../src/lib/api.ts";
import {
  applyNotificationRead,
  isNotificationReadFor,
} from "../../src/lib/notification-read.ts";
import type { WatchNotification } from "../../src/contracts/eventlink.ts";

test("workspace erasure requires exact confirmation, gates ordinary requests, rejects stale responses", async () => {
  const original = globalThis.fetch;
  let deletionAttempts = 0;
  let releaseOld!: (response: Response) => void;
  const oldResponse = new Promise<Response>((resolve) => {
    releaseOld = resolve;
  });
  let confirmErase!: (response: Response) => void;
  const finalResponse = new Promise<Response>((resolve) => {
    confirmErase = resolve;
  });
  const validString = (value: unknown): value is string =>
    typeof value === "string";
  try {
    globalThis.fetch = async (path, init) => {
      if (path === "/api/impact/workspace") {
        assert.equal(init?.method, "DELETE");
        assert.equal(init?.credentials, "same-origin");
        assert.equal(init?.body, JSON.stringify({ consent: true }));
        deletionAttempts++;
        if (deletionAttempts === 1)
          return Response.json(
            {
              ok: false,
              error: { code: "SERVICE_UNAVAILABLE", message: "TEST FIXTURE" },
            },
            { status: 503 },
          );
        if (deletionAttempts === 2)
          return Response.json({ ok: true, data: { deleted: false } });
        return finalResponse;
      }
      assert.equal(path, "/api/assistant");
      return oldResponse; // deliberately ignores AbortSignal to exercise generation check
    };
    await assert.rejects(
      eraseWorkspace(),
      (e: unknown) =>
        e instanceof ApiRequestError && e.code === "SERVICE_UNAVAILABLE",
    );
    assert.ok(workspaceIsActive());
    await assert.rejects(
      eraseWorkspace(),
      (e: unknown) =>
        e instanceof ApiRequestError && e.code === "INVALID_RESPONSE",
    );
    assert.ok(workspaceIsActive());
    const pending = apiRequest("/api/assistant", validString);
    const stale = assert.rejects(
      pending,
      (e: unknown) =>
        e instanceof ApiRequestError && e.code === "WORKSPACE_INTERRUPTED",
    );
    const erasing = eraseWorkspace();
    assert.equal(workspaceIsActive(), false);
    await assert.rejects(
      apiRequest("/api/watchlist", validString),
      (e: unknown) =>
        e instanceof ApiRequestError && e.code === "WORKSPACE_INTERRUPTED",
    );
    confirmErase(Response.json({ ok: true, data: { deleted: true } }));
    await erasing;
    releaseOld(Response.json({ ok: true, data: "TEST FIXTURE old chat" }));
    await stale;
    assert.equal(workspaceIsActive(), false);
    await assert.rejects(
      apiRequest("/api/watchlist", validString),
      (e: unknown) =>
        e instanceof ApiRequestError && e.code === "WORKSPACE_INTERRUPTED",
    );
    assert.equal(deletionAttempts, 3);
  } finally {
    globalThis.fetch = original;
  }
});

const readAt = "2026-12-28T04:30:00Z";
const notification: WatchNotification = {
  id: "fixture-n",
  watchId: "fixture-watch",
  title: "TEST FIXTURE",
  kind: "status",
  oldValue: null,
  newValue: "UNKNOWN",
  observedAt: readAt,
  createdAt: readAt,
  readAt: null,
  evidence: [],
  channel: "in_app",
  deliveryStatus: "stored",
};
test("notification read response validates exact ID and server timestamp, then updates only that row", () => {
  const response = { notification: { id: notification.id, readAt } };
  assert.equal(isNotificationReadFor(notification.id)(response), true);
  assert.equal(isNotificationReadFor("other")(response), false);
  assert.equal(
    isNotificationReadFor(notification.id)({
      notification: { id: notification.id, readAt: null },
    }),
    false,
  );
  assert.equal(
    isNotificationReadFor(notification.id)({
      notification: { id: notification.id, readAt: "invalid" },
    }),
    false,
  );
  const other = { ...notification, id: "other" };
  assert.deepEqual(applyNotificationRead([notification, other], response), [
    { ...notification, readAt },
    other,
  ]);
  assert.equal(applyNotificationRead(undefined, response), undefined);
});
