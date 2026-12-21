import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import * as route from "@/app/api/internal/cron/anchors/route";
import {
  getScheduledAnchorSyncResponse,
  runScheduledAnchorSync,
  type ScheduledAnchorSyncResult,
} from "@/lib/scheduled/anchorSyncHttp";
import type { AnchorSyncResult } from "@/lib/stellar/anchorSync";

const SECRET = "local-test-cron-secret";
const PREVIOUS_SECRET = "previous-test-cron-secret";
const ROTATION_UNTIL = "2026-12-31T00:00:00.000Z";

test("unauthorized scheduled anchor sync calls never run syncAnchorRegistry and return a safe 401", async () => {
  let runs = 0;
  for (const authorization of [undefined, "Basic anything", "Bearer wrong-secret", `Bearer ${SECRET} extra`]) {
    const headers = new Headers();
    if (authorization) headers.set("authorization", authorization);
    const response = await getScheduledAnchorSyncResponse(
      new Request("http://localhost/api/internal/cron/anchors", { headers }),
      {
        cronSecret: SECRET,
        run: async () => {
          runs += 1;
          return sampleResult();
        },
      },
    );
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json();
    assert.deepEqual(body, {
      error: { code: "unauthorized", message: "Unauthorized." },
    });
    assert.equal(JSON.stringify(body).includes(SECRET), false);
  }
  assert.equal(runs, 0);
});

test("authorized scheduled anchor sync returns bounded no-store JSON and supports secret rotation", async () => {
  const partialResult = sampleResult({
    ok: false,
    anchors: {
      totalAttempted: 2,
      succeeded: 1,
      failed: 1,
      successfulSlugs: ["cowrie"],
      failures: [
        {
          slug: "moneygram",
          phase: "DISCOVERY",
          code: "TIMEOUT",
          statusUpdate: "MARKED_DOWN",
        },
      ],
    },
  });

  const primaryResponse = await getScheduledAnchorSyncResponse(
    new Request("http://localhost/api/internal/cron/anchors", {
      headers: { authorization: `Bearer ${SECRET}` },
    }),
    { cronSecret: SECRET, run: async () => partialResult },
  );

  assert.equal(primaryResponse.status, 200);
  assert.equal(primaryResponse.headers.get("cache-control"), "no-store");
  const body = await primaryResponse.json();
  assert.deepEqual(body, partialResult);
  assert.equal(JSON.stringify(body).includes(SECRET), false);

  const overlapResponse = await getScheduledAnchorSyncResponse(
    new Request("http://localhost/api/internal/cron/anchors", {
      headers: { authorization: `Bearer ${PREVIOUS_SECRET}` },
    }),
    {
      cronSecret: SECRET,
      cronPreviousSecret: PREVIOUS_SECRET,
      cronRotationUntil: ROTATION_UNTIL,
      cronNow: () => Date.parse("2026-12-18T00:00:00.000Z"),
      run: async () => sampleResult(),
    },
  );
  assert.equal(overlapResponse.status, 200);

  const expiredOverlapResponse = await getScheduledAnchorSyncResponse(
    new Request("http://localhost/api/internal/cron/anchors", {
      headers: { authorization: `Bearer ${PREVIOUS_SECRET}` },
    }),
    {
      cronSecret: SECRET,
      cronPreviousSecret: PREVIOUS_SECRET,
      cronRotationUntil: ROTATION_UNTIL,
      cronNow: () => Date.parse("2027-01-01T00:00:00.000Z"),
      run: async () => sampleResult(),
    },
  );
  assert.equal(expiredOverlapResponse.status, 401);
});

test("runScheduledAnchorSync wraps syncAnchorRegistry output with timestamps and ok flag", async () => {
  const times = [
    new Date("2026-12-18T01:00:00.000Z"),
    new Date("2026-12-18T01:00:02.000Z"),
  ];
  let idx = 0;

  const anchors: AnchorSyncResult = Object.freeze({
    totalAttempted: 2,
    succeeded: 2,
    failed: 0,
    successfulSlugs: Object.freeze(["cowrie", "moneygram"]),
    failures: Object.freeze([]),
  });

  const result = await runScheduledAnchorSync({
    syncAnchors: async () => anchors,
    now: () => times[idx++]!,
    runId: "anchor-sync-run-1",
  });

  assert.deepEqual(result, {
    ok: true,
    runId: "anchor-sync-run-1",
    startedAt: "2026-12-18T01:00:00.000Z",
    completedAt: "2026-12-18T01:00:02.000Z",
    anchors,
  });
});

test("fatal errors return a safe no-store 500 and the route stays GET-only dynamic", async () => {
  const response = await getScheduledAnchorSyncResponse(
    new Request("http://localhost/api/internal/cron/anchors", {
      headers: { authorization: `Bearer ${SECRET}` },
    }),
    {
      cronSecret: SECRET,
      run: async () => {
        throw new Error("DATABASE_URL=secret-connection");
      },
    },
  );

  assert.equal(response.status, 500);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    error: {
      code: "internal_error",
      message: "Unable to run scheduled anchor sync.",
    },
  });

  assert.equal(route.dynamic, "force-dynamic");
  assert.equal(route.runtime, "nodejs");
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    assert.equal(method in route, false);
  }
  const missingAuth = await route.GET(
    new Request("http://localhost/api/internal/cron/anchors"),
  );
  assert.equal(missingAuth.status, 401);
});

test("vercel.json schedules the daily anchor sync route alongside the unchanged refresh route", () => {
  const vercelConfig = JSON.parse(
    readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8"),
  ) as { crons: Array<{ path: string; schedule: string }> };

  const refresh = vercelConfig.crons.find(
    (entry) => entry.path === "/api/internal/cron/refresh",
  );
  const anchors = vercelConfig.crons.find(
    (entry) => entry.path === "/api/internal/cron/anchors",
  );

  assert.deepEqual(refresh, {
    path: "/api/internal/cron/refresh",
    schedule: "0 0 * * *",
  });
  assert.ok(anchors, "expected daily anchor cron in vercel.json");
  assert.match(anchors.schedule, /^\d+ \d+ \* \* \*$/);
});

function sampleResult(
  overrides: Partial<ScheduledAnchorSyncResult> = {},
): ScheduledAnchorSyncResult {
  return Object.freeze({
    ok: true,
    runId: "anchor-run-id",
    startedAt: "2026-12-18T01:00:00.000Z",
    completedAt: "2026-12-18T01:00:01.000Z",
    anchors: Object.freeze({
      totalAttempted: 1,
      succeeded: 1,
      failed: 0,
      successfulSlugs: Object.freeze(["moneygram"]),
      failures: Object.freeze([]),
    }),
    ...overrides,
  });
}
