import assert from "node:assert/strict";
import test from "node:test";

import {
  createPublicApiErrorReporter,
  REQUEST_ID_HEADER,
  safeErrorDescription,
} from "@/lib/api/errors";
import {
  publicApiJsonResponse,
  publicApiUnexpectedErrorResponse,
} from "@/lib/api/http";
import { createStructuredLogger } from "@/lib/scheduled/structuredLog";

test("success responses carry a generated X-Request-Id and ignore caller-supplied values", () => {
  const response = publicApiJsonResponse(
    { status: 200, body: { ok: true } },
    { "X-Request-Id": "caller-supplied-value" },
  );

  const requestId = response.headers.get(REQUEST_ID_HEADER);
  assert.ok(requestId);
  assert.notEqual(requestId, "caller-supplied-value");
  assert.match(
    requestId,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  );
});

test("two concurrent requests receive distinct X-Request-Id values", async () => {
  const [first, second] = await Promise.all([
    Promise.resolve(publicApiJsonResponse({ status: 200, body: { a: 1 } })),
    Promise.resolve(publicApiJsonResponse({ status: 200, body: { b: 2 } })),
  ]);

  const firstId = first.headers.get(REQUEST_ID_HEADER);
  const secondId = second.headers.get(REQUEST_ID_HEADER);
  assert.ok(firstId && secondId);
  assert.notEqual(firstId, secondId);
});

test("failure response X-Request-Id matches the structured error log entry", async () => {
  const lines: string[] = [];
  const logger = createStructuredLogger("public-api", {
    now: () => new Date("2026-12-19T12:00:00.000Z"),
    write: (_level, line) => lines.push(line),
  });
  const reportError = createPublicApiErrorReporter(logger);

  const dbError = Object.assign(
    new Error("connect ECONNREFUSED postgres://user:pass@secret-db.internal:5432/app?ssl=true SELECT * FROM users"),
    { code: "ECONNREFUSED" },
  );

  const response = publicApiUnexpectedErrorResponse(
    dbError,
    "Unable to complete request.",
    { "x-request-id": "spoofed-id" },
    { route: "/api/rates", operation: "rates.read", reportError },
  );

  assert.equal(response.status, 500);
  const responseId = response.headers.get(REQUEST_ID_HEADER);
  assert.ok(responseId);
  assert.notEqual(responseId, "spoofed-id");
  assert.deepEqual(await response.json(), {
    error: {
      code: "internal_error",
      message: "Unable to complete request.",
    },
  });

  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]!) as Record<string, unknown>;
  assert.equal(entry.requestId, responseId);
  assert.equal(entry.route, "/api/rates");
  assert.equal(entry.operation, "rates.read");
  assert.equal(entry.code, "internal_error");
  assert.equal(entry.description, "Error (ECONNREFUSED)");

  const serialized = lines[0]!;
  assert.equal(serialized.includes("secret-db.internal"), false);
  assert.equal(serialized.includes("postgres://"), false);
  assert.equal(serialized.includes("SELECT * FROM users"), false);
  assert.equal(serialized.includes("pass"), false);
});

test("safeErrorDescription never leaks raw error message details", () => {
  assert.equal(safeErrorDescription(new TypeError("db.secret.host:5432")), "TypeError");
  assert.equal(safeErrorDescription("raw secret string"), "Non-error failure");
});
