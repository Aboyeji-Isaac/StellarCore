import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import type { AnchorDirectoryRepository } from "@/lib/api/anchorRepository";
import { createPublicApiErrorReporter, REQUEST_ID_HEADER } from "@/lib/api/errors";
import { PUBLIC_API_EXPOSED_HEADERS } from "@/lib/api/http";
import { createRateLimiter } from "@/lib/api/rateLimiter";
import { currentRequestId, runWithRequestId, withRequestId } from "@/lib/api/requestContext";
import { handleAnchorsRequest } from "@/lib/api/requestHandlers";
import { createStructuredLogger } from "@/lib/scheduled/structuredLog";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let ipCounter = 0;

function request(headers: Record<string, string> = {}): Request {
  ipCounter += 1;
  return new Request("https://stellarcore.test/api/anchors", {
    headers: { "x-forwarded-for": `198.51.100.${ipCounter}`, ...headers },
  });
}

function captureLogs() {
  const lines: string[] = [];
  const reportError = createPublicApiErrorReporter(
    createStructuredLogger("public-api", { write: (_level, line) => lines.push(line) }),
  );
  return { lines, reportError };
}

function repository(error?: Error): AnchorDirectoryRepository {
  return {
    findAll: async () => {
      if (error) throw error;
      return [];
    },
    findBySlug: async () => null,
  };
}

// The same wrapper the route files use around their GET handler.
function anchorsRoute(repo: AnchorDirectoryRepository, reportError: ReturnType<typeof captureLogs>["reportError"]) {
  // An empty saved-copy store keeps each request independent of earlier ones
  // (#945 serves a saved copy during a transient database failure).
  return withRequestId((req: Request) => handleAnchorsRequest(req, {
    repository: repo,
    reportError,
    staleEvidenceStore: { read: async () => null, write: async () => {} },
  }));
}

test("a successful request carries a generated reference", async () => {
  const { lines, reportError } = captureLogs();
  const response = await anchorsRoute(repository(), reportError)(request());
  assert.equal(response.status, 200);
  assert.match(response.headers.get(REQUEST_ID_HEADER) ?? "", UUID);
  assert.equal(lines.length, 0);
});

test("a failed request logs the same reference it returns, without connection details", async () => {
  const { lines, reportError } = captureLogs();
  const dbError = Object.assign(
    new Error("connect ECONNREFUSED db.internal.example.com:5432 postgresql://user:secret@db.internal.example.com"),
    { code: "ECONNREFUSED" },
  );
  const response = await anchorsRoute(repository(dbError), reportError)(request());
  // ECONNREFUSED is a transient database failure: with no saved copy it is a
  // 503 service_unavailable (#945), still logged with the same reference.
  assert.equal(response.status, 503);
  const header = response.headers.get(REQUEST_ID_HEADER);
  assert.match(header ?? "", UUID);

  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]!) as Record<string, unknown>;
  assert.equal(entry.requestId, header);
  assert.equal(entry.operation, "anchors.list");
  assert.equal(entry.code, "service_unavailable");
  assert.equal(entry.description, "Error (ECONNREFUSED)");
  assert.doesNotMatch(lines[0]!, /db\.internal|secret|postgresql|5432/);

  const body = await response.json() as { error: { code: string; message: string } };
  assert.deepEqual(Object.keys(body), ["error"]);
  assert.equal(body.error.code, "service_unavailable");
});

test("two requests at once each log their own reference", async () => {
  const { lines, reportError } = captureLogs();
  const route = anchorsRoute(repository(new Error("boom")), reportError);
  const responses = await Promise.all([route(request()), route(request())]);
  const headers = responses.map((response) => response.headers.get(REQUEST_ID_HEADER));
  assert.notEqual(headers[0], headers[1]);
  const logged = lines.map((line) => (JSON.parse(line) as { requestId: string }).requestId);
  assert.deepEqual([...logged].sort(), [...headers].sort());
});

test("a reference sent by the caller is never reused", async () => {
  const { lines, reportError } = captureLogs();
  const response = await anchorsRoute(repository(new Error("boom")), reportError)(
    request({ "X-Request-Id": "caller-chosen-id" }),
  );
  assert.notEqual(response.headers.get(REQUEST_ID_HEADER), "caller-chosen-id");
  assert.doesNotMatch(lines.join("\n"), /caller-chosen-id/);
});

test("rate limited responses carry the request's reference", async () => {
  const limiter = createRateLimiter(1, 60_000);
  const now = 1_700_000_000_000;
  await runWithRequestId(async () => {
    const req = new Request("https://stellarcore.test/api/anchors", { headers: { "x-forwarded-for": "203.0.113.9" } });
    assert.equal((await limiter.check(req, now)).allowed, true);
    const decision = await limiter.check(req, now);
    assert.equal(decision.allowed, false);
    if (decision.allowed) return;
    assert.equal(decision.response.headers.get(REQUEST_ID_HEADER), currentRequestId());
  });
});

test("browsers can read the reference across origins", () => {
  assert.ok((PUBLIC_API_EXPOSED_HEADERS as readonly string[]).includes("X-Request-Id"));
});

test("every public API route runs inside withRequestId", () => {
  for (const file of [
    "app/api/anchors/route.ts",
    "app/api/anchors/[slug]/route.ts",
    "app/api/corridors/route.ts",
    "app/api/corridors/[slug]/route.ts",
    "app/api/reputation/route.ts",
    "app/api/reputation/[slug]/route.ts",
    "app/api/rates/route.ts",
    "app/api/rates/history/route.ts",
    "app/api/health/route.ts",
    "app/corridors/[slug]/feed.xml/route.ts",
  ]) {
    assert.match(readFileSync(file, "utf8"), /export const GET = withRequestId\(handleGet\);/, file);
  }
});
