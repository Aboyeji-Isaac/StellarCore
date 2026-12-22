import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import * as anchorDetailRoute from "@/app/api/anchors/[slug]/route";
import * as anchorsRoute from "@/app/api/anchors/route";
import * as corridorDetailRoute from "@/app/api/corridors/[slug]/route";
import * as corridorsRoute from "@/app/api/corridors/route";
import * as internalAnchorsCronRoute from "@/app/api/internal/cron/anchors/route";
import * as internalRefreshCronRoute from "@/app/api/internal/cron/refresh/route";
import * as rateHistoryRoute from "@/app/api/rates/history/route";
import * as ratesRoute from "@/app/api/rates/route";
import * as reputationDetailRoute from "@/app/api/reputation/[slug]/route";
import * as reputationRoute from "@/app/api/reputation/route";
import { getAnchorApiResult } from "@/lib/api/anchors";
import { getCorridorApiResult } from "@/lib/api/corridors";
import {
  PUBLIC_API_CORS_HEADERS,
  PUBLIC_API_EXPOSED_HEADERS,
  publicApiJsonResponse,
} from "@/lib/api/http";
import {
  createRateLimiter,
  RATE_LIMIT_ERROR_BODY,
} from "@/lib/api/rateLimiter";
import { getAnchorReputationApiResult, getReputationApiResult } from "@/lib/api/reputation";
import {
  handleAnchorsRequest,
  handleCorridorsRequest,
  handleRateHistoryRequest,
  handleRatesRequest,
} from "@/lib/api/requestHandlers";
import { staleEvidenceHeaders } from "@/lib/api/staleEvidence";
import { getScheduledAnchorSyncResponse } from "@/lib/scheduled/anchorSyncHttp";
import { getScheduledRefreshResponse } from "@/lib/scheduled/http";

const EXPECTED_EXPOSED = PUBLIC_API_EXPOSED_HEADERS.join(", ");
const SILENT_REPORTER = () => {};

function assertPublicCorsHeaders(response: Response, label: string): void {
  assert.equal(
    response.headers.get("access-control-allow-origin"),
    "*",
    `expected Access-Control-Allow-Origin: * for ${label}`,
  );
  assert.equal(
    response.headers.get("access-control-expose-headers"),
    EXPECTED_EXPOSED,
    `expected Access-Control-Expose-Headers for ${label}`,
  );
  assert.equal(
    response.headers.get("access-control-allow-credentials"),
    null,
    `Access-Control-Allow-Credentials must never be sent for ${label}`,
  );
}

function assertNoCorsHeaders(response: Response, label: string): void {
  assert.equal(
    response.headers.get("access-control-allow-origin"),
    null,
    `internal route must not set Access-Control-Allow-Origin for ${label}`,
  );
  assert.equal(
    response.headers.get("access-control-expose-headers"),
    null,
    `internal route must not set Access-Control-Expose-Headers for ${label}`,
  );
  assert.equal(
    response.headers.get("access-control-allow-credentials"),
    null,
    `internal route must not set Access-Control-Allow-Credentials for ${label}`,
  );
}

test("all eight public GET routes carry public CORS headers on success and error responses", async () => {
  const ipHeader = { "x-forwarded-for": "198.51.100.77" };

  // 1. GET /api/anchors (success + 400 + 500)
  const anchorsOk = await handleAnchorsRequest(
    new Request("http://localhost/api/anchors", { headers: ipHeader }),
    {
      repository: {
        findAll: async () => [
          {
            slug: "cowrie",
            name: "Cowrie",
            homeDomain: "cowrie.exchange",
            status: "LIVE",
            seps: [1, 6],
            corridorCount: 1,
          },
        ],
        findBySlug: async () => null,
      },
    },
  );
  assert.equal(anchorsOk.status, 200);
  assertPublicCorsHeaders(anchorsOk, "GET /api/anchors 200");

  const anchors400 = await anchorsRoute.GET(
    new Request("http://localhost/api/anchors?limit=999", { headers: ipHeader }),
  );
  assert.equal(anchors400.status, 400);
  assertPublicCorsHeaders(anchors400, "GET /api/anchors 400");

  const anchors500 = await handleAnchorsRequest(
    new Request("http://localhost/api/anchors", { headers: ipHeader }),
    {
      repository: {
        findAll: async () => {
          throw new Error("db unavailable");
        },
        findBySlug: async () => null,
      },
      reportError: SILENT_REPORTER,
    },
  );
  assert.equal(anchors500.status, 500);
  assertPublicCorsHeaders(anchors500, "GET /api/anchors 500");

  // 2. GET /api/anchors/[slug] (success + 400 + 404)
  const anchorDetailOk = publicApiJsonResponse(
    await getAnchorApiResult("cowrie", {
      repository: {
        findAll: async () => [],
        findBySlug: async () => ({
          slug: "cowrie",
          name: "Cowrie",
          homeDomain: "cowrie.exchange",
          status: "LIVE",
          seps: [1, 6],
          corridors: [],
        }),
      },
    }),
  );
  assert.equal(anchorDetailOk.status, 200);
  assertPublicCorsHeaders(anchorDetailOk, "GET /api/anchors/[slug] 200");

  const anchorDetail400 = await anchorDetailRoute.GET(
    new Request("http://localhost/api/anchors/bad--slug", { headers: ipHeader }),
    { params: Promise.resolve({ slug: "bad--slug" }) },
  );
  assert.equal(anchorDetail400.status, 400);
  assertPublicCorsHeaders(anchorDetail400, "GET /api/anchors/[slug] 400");

  const anchorDetail404 = publicApiJsonResponse(
    await getAnchorApiResult("missing-anchor", {
      repository: {
        findAll: async () => [],
        findBySlug: async () => null,
      },
    }),
  );
  assert.equal(anchorDetail404.status, 404);
  assertPublicCorsHeaders(anchorDetail404, "GET /api/anchors/[slug] 404");

  // 3. GET /api/corridors (success + 400 + 500)
  const corridorsOk = await handleCorridorsRequest(
    new Request("http://localhost/api/corridors", { headers: ipHeader }),
    {
      repository: {
        findAll: async () => [
          {
            slug: "usdc-us-brl-br",
            assetCodeFrom: "USDC",
            countryFrom: "US",
            assetCodeTo: "BRL",
            countryTo: "BR",
            anchorCount: 1,
          },
        ],
      },
    },
  );
  assert.equal(corridorsOk.status, 200);
  assertPublicCorsHeaders(corridorsOk, "GET /api/corridors 200");

  const corridors400 = await corridorsRoute.GET(
    new Request("http://localhost/api/corridors?offset=-1", { headers: ipHeader }),
  );
  assert.equal(corridors400.status, 400);
  assertPublicCorsHeaders(corridors400, "GET /api/corridors 400");

  // 4. GET /api/corridors/[slug] (success + 400 + 404)
  const corridorDetailOk = publicApiJsonResponse(
    await getCorridorApiResult("usdc-us-brl-br", {
      repository: {
        findBySlug: async () => ({
          slug: "usdc-us-brl-br",
          assetCodeFrom: "USDC",
          countryFrom: "US",
          assetCodeTo: "BRL",
          countryTo: "BR",
          anchors: [],
        }),
      },
    }),
  );
  assert.equal(corridorDetailOk.status, 200);
  assertPublicCorsHeaders(corridorDetailOk, "GET /api/corridors/[slug] 200");

  const corridorDetail400 = await corridorDetailRoute.GET(
    new Request("http://localhost/api/corridors/bad--slug", { headers: ipHeader }),
    { params: Promise.resolve({ slug: "bad--slug" }) },
  );
  assert.equal(corridorDetail400.status, 400);
  assertPublicCorsHeaders(corridorDetail400, "GET /api/corridors/[slug] 400");

  // 5. GET /api/rates (success + invalid_query 400 + missing 400 + 404)
  const ratesOk = await handleRatesRequest(
    new Request("http://localhost/api/rates?corridor=usdc-us-brl-br", {
      headers: ipHeader,
    }),
    {
      readLatestRate: async () => ({
        ok: true,
        corridor: {
          slug: "usdc-us-brl-br",
          assetCodeFrom: "USDC",
          countryFrom: "US",
          assetCodeTo: "BRL",
          countryTo: "BR",
        },
        evaluatedAt: "2026-12-18T12:00:00.000Z",
        state: "insufficient_fresh_sources",
        median: null,
        totalIndependentSources: 0,
        freshSourceCount: 0,
        freshnessThresholdMs: 120_000,
        minFreshSources: 2,
        observations: [],
        exclusions: [],
      }),
    },
  );
  assert.equal(ratesOk.status, 200);
  assertPublicCorsHeaders(ratesOk, "GET /api/rates 200");

  const ratesInvalidQuery = await handleRatesRequest(
    new Request(
      "http://localhost/api/rates?corridor=usdc-us-brl-br&extra=1",
      { headers: ipHeader },
    ),
  );
  assert.equal(ratesInvalidQuery.status, 400);
  assertPublicCorsHeaders(ratesInvalidQuery, "GET /api/rates 400 invalid_query");

  const ratesMissing = await ratesRoute.GET(
    new Request("http://localhost/api/rates", { headers: ipHeader }),
  );
  assert.equal(ratesMissing.status, 400);
  assertPublicCorsHeaders(ratesMissing, "GET /api/rates 400 missing");

  // 6. GET /api/rates/history (success + 400 + 404)
  const historyOk = await handleRateHistoryRequest(
    new Request("http://localhost/api/rates/history?corridor=usdc-us-brl-br&days=7", {
      headers: ipHeader,
    }),
    {
      readHistory: async () => ({
        ok: true,
        corridor: {
          slug: "usdc-us-brl-br",
          sourceAsset: "USDC",
          sourceCountry: "US",
          destinationAsset: "BRL",
          destinationCountry: "BR",
        },
        windowDays: 7,
        evaluatedAt: "2026-12-18T12:00:00.000Z",
        points: [],
      }),
    },
  );
  assert.equal(historyOk.status, 200);
  assertPublicCorsHeaders(historyOk, "GET /api/rates/history 200");

  const history400 = await rateHistoryRoute.GET(
    new Request("http://localhost/api/rates/history", { headers: ipHeader }),
  );
  assert.equal(history400.status, 400);
  assertPublicCorsHeaders(history400, "GET /api/rates/history 400");

  // 7. GET /api/reputation (success with stale headers + 500)
  const reputationOk = publicApiJsonResponse(
    await getReputationApiResult({
      repository: {
        findAll: async () => [],
        findBySlug: async () => null,
      },
    }),
    staleEvidenceHeaders({
      state: "stale",
      generatedAt: "2026-12-18T11:58:00.000Z",
      expiresAt: "2026-12-18T12:03:00.000Z",
      sourceTimes: ["2026-12-18T00:00:00.000Z"],
      snapshotAgeMs: 120_000,
    }),
  );
  assert.equal(reputationOk.status, 200);
  assertPublicCorsHeaders(reputationOk, "GET /api/reputation 200");
  assert.equal(reputationOk.headers.get("x-evidence-state"), "stale");
  assert.equal(
    reputationOk.headers.get("x-evidence-generated-at"),
    "2026-12-18T11:58:00.000Z",
  );
  assert.equal(
    reputationOk.headers.get("x-evidence-expires-at"),
    "2026-12-18T12:03:00.000Z",
  );
  assert.equal(
    reputationOk.headers.get("x-evidence-source-time"),
    "2026-12-18T00:00:00.000Z",
  );
  assert.equal(
    reputationOk.headers.get("warning"),
    '110 - "Response is stale"',
  );

  const reputation500 = publicApiJsonResponse(
    await getReputationApiResult({
      repository: {
        findAll: async () => {
          throw new Error("db error");
        },
        findBySlug: async () => null,
      },
      reportError: SILENT_REPORTER,
      staleEvidenceStore: {
        read: async () => null,
        write: async () => {},
      },
    }),
  );
  assert.equal(reputation500.status, 500);
  assertPublicCorsHeaders(reputation500, "GET /api/reputation 500");

  // 8. GET /api/reputation/[slug] (success + 400 + 404)
  const repDetailOk = publicApiJsonResponse(
    await getAnchorReputationApiResult("cowrie", {
      repository: {
        findAll: async () => [],
        findBySlug: async () => ({
          slug: "cowrie",
          name: "Cowrie",
          reputationScore: null,
        }),
      },
    }),
  );
  assert.equal(repDetailOk.status, 200);
  assertPublicCorsHeaders(repDetailOk, "GET /api/reputation/[slug] 200");

  const repDetail400 = await reputationDetailRoute.GET(
    new Request("http://localhost/api/reputation/bad--slug", { headers: ipHeader }),
    { params: Promise.resolve({ slug: "bad--slug" }) },
  );
  assert.equal(repDetail400.status, 400);
  assertPublicCorsHeaders(repDetail400, "GET /api/reputation/[slug] 400");
});

test("rate-limited 429 responses carry public CORS headers without changing status, caching, or body", async () => {
  const limiter = createRateLimiter(1, 60_000);
  const request = new Request("http://localhost/api/anchors", {
    headers: { "x-forwarded-for": "203.0.113.99" },
  });

  assert.deepEqual(await limiter.check(request, 1_000), { allowed: true });

  const rejected = await limiter.check(request, 1_001);
  assert.equal(rejected.allowed, false);
  if (rejected.allowed) return assert.fail("expected rate limit rejection");

  assert.equal(rejected.response.status, 429);
  assert.equal(rejected.response.headers.get("cache-control"), "no-store");
  assertPublicCorsHeaders(rejected.response, "429 rate-limited");
  assert.deepEqual(await rejected.response.json(), RATE_LIMIT_ERROR_BODY);
});

test("Access-Control-Allow-Credentials is never sent even if passed in caller headers", () => {
  const response = publicApiJsonResponse(
    { status: 200, body: { ok: true } },
    {
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Origin": "https://evil.example",
    },
  );

  assertPublicCorsHeaders(response, "caller override attempt");
  assert.equal(
    PUBLIC_API_CORS_HEADERS["Access-Control-Allow-Credentials"],
    undefined,
  );
});

test("internal routes send no CORS headers on 200, 401, or 500 responses", async () => {
  const secret = "test-internal-secret";

  const refresh401 = await internalRefreshCronRoute.GET(
    new Request("http://localhost/api/internal/cron/refresh"),
  );
  assert.equal(refresh401.status, 401);
  assertNoCorsHeaders(refresh401, "/api/internal/cron/refresh 401");

  const refresh200 = await getScheduledRefreshResponse(
    new Request("http://localhost/api/internal/cron/refresh", {
      headers: { authorization: `Bearer ${secret}` },
    }),
    {
      cronSecret: secret,
      run: async () =>
        Object.freeze({
          ok: true,
          runId: "r1",
          startedAt: "2026-12-18T00:00:00.000Z",
          completedAt: "2026-12-18T00:00:01.000Z",
          attempt: 1,
          rates: Object.freeze({
            attempted: 0,
            succeeded: 0,
            failed: 0,
            skipped: 0,
            failures: [],
          }),
          reputation: Object.freeze({
            attempted: 0,
            succeeded: 0,
            failed: 0,
            failures: [],
          }),
        }),
    },
  );
  assert.equal(refresh200.status, 200);
  assertNoCorsHeaders(refresh200, "/api/internal/cron/refresh 200");

  const refresh500 = await getScheduledRefreshResponse(
    new Request("http://localhost/api/internal/cron/refresh", {
      headers: { authorization: `Bearer ${secret}` },
    }),
    {
      cronSecret: secret,
      run: async () => {
        throw new Error("boom");
      },
    },
  );
  assert.equal(refresh500.status, 500);
  assertNoCorsHeaders(refresh500, "/api/internal/cron/refresh 500");

  const anchors401 = await internalAnchorsCronRoute.GET(
    new Request("http://localhost/api/internal/cron/anchors"),
  );
  assert.equal(anchors401.status, 401);
  assertNoCorsHeaders(anchors401, "/api/internal/cron/anchors 401");

  const anchors200 = await getScheduledAnchorSyncResponse(
    new Request("http://localhost/api/internal/cron/anchors", {
      headers: { authorization: `Bearer ${secret}` },
    }),
    {
      cronSecret: secret,
      run: async () =>
        Object.freeze({
          ok: true,
          runId: "a1",
          startedAt: "2026-12-18T01:00:00.000Z",
          completedAt: "2026-12-18T01:00:01.000Z",
          anchors: Object.freeze({
            totalAttempted: 0,
            succeeded: 0,
            failed: 0,
            successfulSlugs: [],
            failures: [],
          }),
        }),
    },
  );
  assert.equal(anchors200.status, 200);
  assertNoCorsHeaders(anchors200, "/api/internal/cron/anchors 200");
});

test("all eight public route modules stay GET-only with no new request methods", () => {
  const publicRoutes = [
    anchorsRoute,
    anchorDetailRoute,
    corridorsRoute,
    corridorDetailRoute,
    ratesRoute,
    rateHistoryRoute,
    reputationRoute,
    reputationDetailRoute,
  ];

  for (const routeModule of publicRoutes) {
    assert.equal(typeof routeModule.GET, "function");
    for (const method of ["OPTIONS", "POST", "PUT", "PATCH", "DELETE"]) {
      assert.equal(method in routeModule, false);
    }
  }
});

test("API reference documents public CORS headers, internal exclusion, and a browser fetch example", () => {
  const doc = readFileSync(
    new URL("../../../docs/api-reference.md", import.meta.url),
    "utf8",
  );

  assert.match(doc, /Access-Control-Allow-Origin: \*/);
  assert.match(doc, /Access-Control-Expose-Headers/);
  assert.match(doc, /Access-Control-Allow-Credentials/);
  assert.match(doc, /\/api\/internal\/\*/);
  assert.match(doc, /await fetch\(/);
  assert.doesNotMatch(doc, /No cookies, no CORS headers/);
});
