import assert from "node:assert/strict";
import test from "node:test";
import { AlkitabClient, ApiError } from "../src/index.ts";

test("search encodes options and returns typed payload", async () => {
  let requested;
  const client = new AlkitabClient("https://example.test/api", async (url) => {
    requested = new URL(url);
    return new Response(JSON.stringify({ hits: [], total: 0, offset: 0 }), { status: 200 });
  });
  const result = await client.search({ q: "kasih setia", version: "owb-id-l", mode: "all", normalize: true, limit: 5 });
  assert.equal(requested.pathname, "/api/v1/search");
  assert.equal(requested.searchParams.get("q"), "kasih setia");
  assert.equal(requested.searchParams.get("normalize"), "1");
  assert.equal(requested.searchParams.get("mode"), "all");
  assert.equal(result.total, 0);
});

test("API errors retain status and message", async () => {
  const client = new AlkitabClient("https://example.test", async () =>
    new Response(JSON.stringify({ error: "not found" }), { status: 404 }));
  await assert.rejects(client.coverage("missing"), (error) =>
    error instanceof ApiError && error.status === 404 && error.message === "not found");
});

test("plan dates include a start date", async () => {
  let requested;
  const client = new AlkitabClient("https://example.test", async (url) => {
    requested = new URL(url);
    return new Response(JSON.stringify({ plan: "bible-365", day: 2, days: 365, readings: [] }), { status: 200 });
  });
  await client.planDate("bible-365", "2026-01-02", "2026-01-01");
  assert.equal(requested.pathname, "/v1/plans/bible-365/dates/2026-01-02");
  assert.equal(requested.searchParams.get("start"), "2026-01-01");
});

test("metrics returns plain text", async () => {
  const client = new AlkitabClient("https://example.test/api", async (url) => {
    assert.equal(new URL(url).pathname, "/api/metrics");
    return new Response("alkitab_http_requests_total 4\n", { status: 200 });
  });
  assert.match(await client.metrics(), /requests_total 4/);
});
