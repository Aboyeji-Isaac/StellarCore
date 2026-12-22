import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getHealthResult, HEALTH_CHECK_TIMEOUT_MS } from "@/lib/api/health";
import { createRateLimiter } from "@/lib/api/rateLimiter";
import { handleHealthRequest } from "@/lib/api/requestHandlers";
import { buildExplorerRequest, EXPLORER_ENDPOINT_IDS, isAllowlistedExplorerPath } from "@/lib/developerExplorer/endpoints";

let ip = 0;
const request = (query = "") => {
  ip += 1;
  return new Request(`https://stellarcore.test/api/health${query}`, { headers: { "x-forwarded-for": `192.0.2.${ip}` } });
};

test("a reachable database returns 200 ok and nothing else", async () => {
  const response = await handleHealthRequest(request(), { ping: async () => [{ "?column?": 1 }] });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("an unreachable database returns 503 without error details", async () => {
  const response = await handleHealthRequest(request(), {
    ping: async () => { throw new Error("connect ECONNREFUSED db.internal.example.com:5432"); },
  });
  assert.equal(response.status, 503);
  const text = await response.text();
  assert.deepEqual(JSON.parse(text), { status: "unavailable" });
  assert.doesNotMatch(text, /ECONNREFUSED|internal|5432|version|host|ms/i);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("a slow database returns 503 at the time limit instead of hanging", async () => {
  const started = Date.now();
  const result = await getHealthResult({ ping: () => new Promise(() => {}), timeoutMs: 50 });
  assert.equal(result.status, 503);
  assert.ok(Date.now() - started < 1_000);
  assert.ok(HEALTH_CHECK_TIMEOUT_MS <= 3_000, "the default limit is a few seconds");
});

test("the health check is rate limited like the other public routes", async () => {
  const limiter = createRateLimiter(1, 60_000);
  const req = new Request("https://stellarcore.test/api/health", { headers: { "x-forwarded-for": "198.51.100.77" } });
  const now = 1_700_000_000_000;
  assert.equal((await limiter.check(req, now)).allowed, true);
  const second = await limiter.check(req, now);
  assert.equal(second.allowed, false);
  const source = readFileSync("lib/api/requestHandlers.ts", "utf8");
  const handler = source.slice(source.indexOf("export async function handleHealthRequest"));
  assert.match(handler, /getRateLimiter\(\)\.check\(request, Date\.now\(\)\)/);
});

test("query parameters are rejected", async () => {
  const response = await handleHealthRequest(request("?verbose=1"), { ping: async () => 1 });
  assert.equal(response.status, 400);
});

test("the route, explorer and API reference list the health check", () => {
  assert.match(readFileSync("app/api/health/route.ts", "utf8"), /export const GET = withRequestId\(handleGet\);/);
  assert.ok((EXPLORER_ENDPOINT_IDS as readonly string[]).includes("health.check"));
  const built = buildExplorerRequest({ endpoint: "health.check", params: {} }, { anchorSlugs: [], corridorSlugs: [] });
  assert.ok(built.ok);
  assert.equal(built.ok && built.request.path, "/api/health");
  assert.ok(isAllowlistedExplorerPath("/api/health"));
  assert.ok(!isAllowlistedExplorerPath("/api/health?verbose=1"));
  assert.match(readFileSync("docs/api-reference.md", "utf8"), /^## GET \/api\/health$/m);
});
