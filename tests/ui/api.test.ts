import { test } from "node:test";
import { strict as assert } from "node:assert";
import { apiRequest, ApiRequestError } from "../../src/lib/api.ts";
import { isSearch } from "../../src/lib/validate.ts";
test("client rejects untrusted paths before fetch", async () => {
  await assert.rejects(
    apiRequest("https://example.test", isSearch),
    (error: unknown) =>
      error instanceof ApiRequestError && error.code === "BAD_REQUEST",
  );
});
test("search payload validation rejects fake/incomplete events", () => {
  assert.equal(
    isSearch({
      events: [{ id: "hello", title: "test" }],
      evidence: [],
      warnings: [],
      freshness: { checkedAt: null, stale: false },
    }),
    false,
  );
  assert.equal(
    isSearch({
      events: [],
      evidence: [],
      warnings: [],
      freshness: { checkedAt: null, stale: false },
    }),
    true,
  );
});
test("HTTP errors and malformed responses are not presented as success", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response("not found", { status: 404 });
    await assert.rejects(
      apiRequest("/api/events/search", isSearch),
      (e: unknown) =>
        e instanceof ApiRequestError && e.code === "SERVICE_UNAVAILABLE",
    );
    globalThis.fetch = async () => new Response("{}", { status: 429 });
    await assert.rejects(
      apiRequest("/api/events/search", isSearch),
      (e: unknown) => e instanceof ApiRequestError && e.code === "RATE_LIMITED",
    );
    globalThis.fetch = async () =>
      Response.json({ ok: true, data: { events: [{}] } });
    await assert.rejects(
      apiRequest("/api/events/search", isSearch),
      (e: unknown) =>
        e instanceof ApiRequestError && e.code === "INVALID_RESPONSE",
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("typed HTTP failures retain not-found, quota and timeout codes", async () => {
  const original = globalThis.fetch;
  try {
    for (const [status, code] of [
      [404, "NOT_FOUND"],
      [429, "QUOTA_EXCEEDED"],
      [504, "TIMEOUT"],
    ] as const) {
      globalThis.fetch = async () =>
        Response.json(
          { ok: false, error: { code, message: "TEST FIXTURE" } },
          { status },
        );
      await assert.rejects(
        apiRequest("/api/events/test", isSearch),
        (e: unknown) =>
          e instanceof ApiRequestError &&
          e.code === code &&
          e.status === status,
      );
    }
  } finally {
    globalThis.fetch = original;
  }
});
