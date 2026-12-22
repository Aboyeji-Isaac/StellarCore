import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  clientIp,
  createRateLimiter,
  getRateLimiter,
  MAX_RATE_LIMIT_ENTRIES,
  PUBLIC_RATE_LIMIT,
  PUBLIC_RATE_LIMIT_WINDOW_MS,
  RATE_LIMIT_ERROR_BODY,
} from "@/lib/api/rateLimiter";

const BASE_URL = "http://localhost/api/anchors";

function requestWithIp(ip: string | null): Request {
  const headers = new Headers();
  if (ip !== null) headers.set("x-forwarded-for", ip);
  return new Request(BASE_URL, { headers });
}

test("production defaults are 100 requests per minute", () => {
  assert.equal(PUBLIC_RATE_LIMIT, 100);
  assert.equal(PUBLIC_RATE_LIMIT_WINDOW_MS, 60_000);
  assert.equal(getRateLimiter(), getRateLimiter());
});

test("requests up to the limit are allowed and exact boundary is enforced", async () => {
  const limiter = createRateLimiter(3, 60_000);
  const now = Date.now();

  for (let i = 0; i < 3; i += 1) {
    assert.deepEqual(await limiter.check(requestWithIp("203.0.113.1"), now), {
      allowed: true,
    });
  }

  const fourth = await limiter.check(requestWithIp("203.0.113.1"), now);
  assert.equal(fourth.allowed, false);
  if (fourth.allowed) return assert.fail("fourth request should be blocked");
  assert.equal(fourth.response.status, 429);
  assert.equal(fourth.response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await fourth.response.json(), RATE_LIMIT_ERROR_BODY);
});

test("different client IPs have independent budgets", async () => {
  const limiter = createRateLimiter(2, 60_000);
  const now = Date.now();

  assert.deepEqual(await limiter.check(requestWithIp("198.51.100.1"), now), {
    allowed: true,
  });
  assert.deepEqual(await limiter.check(requestWithIp("198.51.100.2"), now), {
    allowed: true,
  });
  assert.deepEqual(await limiter.check(requestWithIp("198.51.100.2"), now), {
    allowed: true,
  });
  const blocked = await limiter.check(requestWithIp("198.51.100.2"), now);
  assert.equal(blocked.allowed, false);
  assert.deepEqual(await limiter.check(requestWithIp("198.51.100.1"), now), {
    allowed: true,
  });
});

test("a fresh window resets the budget for the same client", async () => {
  const limiter = createRateLimiter(2, 60_000);
  const windowMs = 60_000;
  const now = 1_700_000_000_000;

  assert.deepEqual(await limiter.check(requestWithIp("198.51.100.9"), now), {
    allowed: true,
  });
  assert.deepEqual(await limiter.check(requestWithIp("198.51.100.9"), now), {
    allowed: true,
  });
  assert.equal(
    (await limiter.check(requestWithIp("198.51.100.9"), now)).allowed,
    false,
  );

  const nextWindow = now + windowMs;
  assert.deepEqual(
    await limiter.check(requestWithIp("198.51.100.9"), nextWindow),
    { allowed: true },
  );
});

test("first entry of x-forwarded-for is used; fallbacks are real-ip then anonymous", async () => {
  const limiter = createRateLimiter(1, 60_000);
  const now = Date.now();

  const proxied = new Request(BASE_URL, {
    headers: { "x-forwarded-for": "198.51.100.7, 10.0.0.1" },
  });
  const realIp = new Request(BASE_URL, { headers: { "x-real-ip": "203.0.113.8" } });
  const bare = new Request(BASE_URL);

  assert.deepEqual(await limiter.check(proxied, now), { allowed: true });
  assert.equal((await limiter.check(proxied, now)).allowed, false, "same ip");
  assert.deepEqual(await limiter.check(realIp, now), { allowed: true });
  assert.equal((await limiter.check(realIp, now)).allowed, false, "same ip");
  assert.deepEqual(await limiter.check(bare, now), { allowed: true });
  assert.equal((await limiter.check(bare, now)).allowed, false, "anonymous");
});

test("every current public GET route enforces the shared limiter", () => {
  const directRouteFiles = [
    "../../../app/api/anchors/[slug]/route.ts",
    "../../../app/api/corridors/[slug]/route.ts",
    "../../../app/api/reputation/route.ts",
    "../../../app/api/reputation/[slug]/route.ts",
  ];

  for (const relative of directRouteFiles) {
    const source = readFileSync(new URL(relative, import.meta.url), "utf8");
    assert.match(source, /@\/lib\/api\/rateLimiter/);
    assert.match(source, /getRateLimiter\(\)\.check\(request, Date\.now\(\)\)/);
  }

  const delegatedRoutes = [
    ["../../../app/api/anchors/route.ts", "handleAnchorsRequest"],
    ["../../../app/api/corridors/route.ts", "handleCorridorsRequest"],
    ["../../../app/api/rates/route.ts", "handleRatesRequest"],
    ["../../../app/api/rates/history/route.ts", "handleRateHistoryRequest"],
    ["../../../app/api/health/route.ts", "handleHealthRequest"],
  ] as const;

  for (const [relative, handler] of delegatedRoutes) {
    const source = readFileSync(new URL(relative, import.meta.url), "utf8");
    assert.match(source, /@\/lib\/api\/requestHandlers/);
    assert.match(source, new RegExp(`return ${handler}\\(request\\)`));
  }

  const corridorFeedRoute = readFileSync(
    new URL("../../../app/corridors/[slug]/feed.xml/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(corridorFeedRoute, /@\/lib\/api\/requestHandlers/);
  assert.match(corridorFeedRoute, /return handleCorridorFeedRequest\(request, slug\)/);

  const handlerSource = readFileSync(
    new URL("../../../lib/api/requestHandlers.ts", import.meta.url),
    "utf8",
  );
  assert.match(handlerSource, /@\/lib\/api\/rateLimiter/);
  assert.equal(
    [...handlerSource.matchAll(/getRateLimiter\(\)\.check\(request, Date\.now\(\)\)/g)].length,
    delegatedRoutes.length + 1,
  );

  const internalCron = readFileSync(
    new URL("../../../app/api/internal/cron/refresh/route.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(internalCron, /@\/lib\/api\/rateLimiter/);
});

test("invalid and very long address headers are not stored raw and share anonymous", async () => {
  const longHeader = "x".repeat(5_000);
  assert.equal(clientIp(requestWithIp(longHeader)), "anonymous");
  assert.equal(clientIp(requestWithIp("not-an-ip")), "anonymous");
  assert.equal(clientIp(requestWithIp("999.999.999.999")), "anonymous");

  const limiter = createRateLimiter(2, 60_000);
  const now = 1_700_000_000_000;
  assert.equal((await limiter.check(requestWithIp("garbage-one"), now)).allowed, true);
  assert.equal((await limiter.check(requestWithIp(longHeader), now)).allowed, true);
  assert.equal((await limiter.check(requestWithIp("garbage-two"), now)).allowed, false);
});

test("IPv4, IPv4-mapped IPv6, and IPv6 /64 prefix grouping normalize keys", async () => {
  assert.equal(clientIp(requestWithIp("198.51.100.1")), "198.51.100.1");
  assert.equal(clientIp(requestWithIp("::ffff:198.51.100.1")), "198.51.100.1");
  assert.equal(
    clientIp(requestWithIp("2001:db8:abcd:0012::1")),
    clientIp(requestWithIp("2001:db8:abcd:12:ffff::99")),
  );
  assert.notEqual(
    clientIp(requestWithIp("2001:db8:abcd:0012::1")),
    clientIp(requestWithIp("2001:db8:abcd:0013::1")),
  );

  const limiter = createRateLimiter(1, 60_000);
  const now = 1_700_000_000_000;
  assert.equal((await limiter.check(requestWithIp("2001:db8:abcd:12::1"), now)).allowed, true);
  assert.equal((await limiter.check(requestWithIp("2001:db8:abcd:12::2"), now)).allowed, false);
  assert.equal((await limiter.check(requestWithIp("2001:db8:abcd:13::1"), now)).allowed, true);
});

test("maxEntries bounds memory, keeps limiter active via overflow bucket, and resets next minute", async () => {
  assert.equal(MAX_RATE_LIMIT_ENTRIES, 10_000);
  const limiter = createRateLimiter(1, 60_000, 3);
  const now = 1_700_000_000_000;

  // Dedicated buckets (maxEntries - 1 = 2)
  assert.equal((await limiter.check(requestWithIp("198.51.100.1"), now)).allowed, true);
  assert.equal((await limiter.check(requestWithIp("198.51.100.2"), now)).allowed, true);

  // Unseen IPs share the single overflow bucket and stay rate limited
  assert.equal((await limiter.check(requestWithIp("198.51.100.3"), now)).allowed, true);
  assert.equal((await limiter.check(requestWithIp("198.51.100.4"), now)).allowed, false);

  // Next minute clears all buckets including overflow
  const nextWindow = now + 60_000;
  assert.equal((await limiter.check(requestWithIp("198.51.100.4"), nextWindow)).allowed, true);
});

test("429 responses include Retry-After whole seconds from 1 to 60 across the window", async () => {
  const windowMs = 60_000;
  const windowStart = Math.floor(1_700_000_000_000 / windowMs) * windowMs;
  const limiter = createRateLimiter(1, windowMs);

  // Consume the single allowed request at the start of the window
  assert.equal((await limiter.check(requestWithIp("198.51.100.42"), windowStart)).allowed, true);

  // Start of window -> 60
  const atStart = await limiter.check(requestWithIp("198.51.100.42"), windowStart);
  assert.equal(atStart.allowed, false);
  if (atStart.allowed) return assert.fail("expected 429");
  assert.equal(atStart.response.headers.get("retry-after"), "60");

  // Middle of window -> 30
  const atMiddle = await limiter.check(requestWithIp("198.51.100.42"), windowStart + 30_000);
  assert.equal(atMiddle.allowed, false);
  if (atMiddle.allowed) return assert.fail("expected 429");
  assert.equal(atMiddle.response.headers.get("retry-after"), "30");

  // Fractional middle -> rounds up to whole second (30)
  const atMiddleFrac = await limiter.check(requestWithIp("198.51.100.42"), windowStart + 30_500);
  assert.equal(atMiddleFrac.allowed, false);
  if (atMiddleFrac.allowed) return assert.fail("expected 429");
  assert.equal(atMiddleFrac.response.headers.get("retry-after"), "30");

  // Last moment of window -> 1
  const atEnd = await limiter.check(requestWithIp("198.51.100.42"), windowStart + 59_999);
  assert.equal(atEnd.allowed, false);
  if (atEnd.allowed) return assert.fail("expected 429");
  assert.equal(atEnd.response.headers.get("retry-after"), "1");

  // New window -> allowed again
  assert.equal((await limiter.check(requestWithIp("198.51.100.42"), windowStart + windowMs)).allowed, true);
});
