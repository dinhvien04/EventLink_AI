import { expect, test, type APIResponse } from "@playwright/test";

async function denied(response: APIResponse, status: number) {
  expect(response.status()).toBe(status);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  const body = await response.json();
  expect(body.ok).toBe(false);
  expect(typeof body.error?.code).toBe("string");
  expect(body).not.toHaveProperty("data");
  expect(body).not.toHaveProperty("stack");
  return body;
}

// Hit the actual Next route handlers, NOT Playwright route mocks. Inputs are
// intentionally rejected before any DB/provider calls and contain no secrets.
test("API boundary: malformed search/verification/assistant requests fail closed", async ({ request }) => {
  for (const endpoint of ["/api/events/search", "/api/events/verify", "/api/assistant"]) {
    await denied(await request.post(endpoint, { data: "{", headers: { "content-type": "application/json" } }), 400);
    const response = await request.post(endpoint, { data: { invalid: "x".repeat(26_000) } });
    await denied(response, endpoint === "/api/assistant" ? 413 : 400);
  }
});

test("API boundary: cross-site workspace operations denied before storage or model", async ({ request }) => {
  const headers = { origin: "https://cross-origin.fixture.invalid", "sec-fetch-site": "cross-site" };
  for (const endpoint of ["/api/watchlist", "/api/notifications", "/api/impact", "/api/planner", "/api/assistant"]) {
    await denied(await request.post(endpoint, { data: {}, headers }), 403);
  }
  await denied(await request.delete("/api/impact/workspace", { data: { consent: true }, headers }), 403);
});

test("API boundary: scheduler rejects missing authorization without queue access", async ({ request }) => {
  for (const endpoint of ["/api/events/cron", "/api/concerts/cron", "/api/watchlist/cron"]) {
    const response = await request.get(endpoint);
    expect([401, 503]).toContain(response.status()); // disabled configuration OR enabled but unauthorized
    const body = await denied(response, response.status());
    expect(body.error.code).toMatch(/UNAUTHORIZED|SERVICE_UNAVAILABLE/);
    expect(response.headers()["set-cookie"]).toBeUndefined();
  }
});

test("API boundary: manual budget distinguishes unknown from true zero; no session allocated", async ({ request }) => {
  const base = {
    budget: 100_000, currency: "VND", travelMode: "public_transport", travelMinutes: 40,
    costs: [{ label: "Travel", amount: 20_000, basis: "user_recorded" }],
  };
  const manual = async (body: unknown) => {
    const response = await request.post("/api/planner", { data: body as object });
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["set-cookie"]).toBeUndefined();
    const result = await response.json();
    expect(result.ok).toBe(true);
    return result.data;
  };
  expect(await manual(base)).toMatchObject({ total: null, partialTotal: 20_000, remainingBudget: null, budgetStatus: "unknown" });
  expect(await manual({ ...base, costs: [...base.costs, { label: "Ticket", amount: 0, basis: "user_recorded" }] })).toMatchObject({
    total: 20_000, remainingBudget: 80_000, budgetStatus: "within_budget",
  });
  await denied(await request.post("/api/planner", { data: { ...base, costs: [{ label: "Ticket", amount: 0, basis: "verified", evidenceIds: ["TEST-FIXTURE"] }] } }), 400);
});

test("API boundary: anonymous bell is not a private inbox or new session", async ({ request }) => {
  const response = await request.get("/api/notifications");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(response.headers()["set-cookie"]).toBeUndefined();
  expect(await response.json()).toMatchObject({ ok: true, data: {
    mode: "no_session", notifications: [], unreadCount: null, unreadCountExact: false,
  } });
});
