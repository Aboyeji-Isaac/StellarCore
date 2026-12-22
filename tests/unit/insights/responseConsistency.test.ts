
import assert from "node:assert/strict";
import test from "node:test";

import { inspectResponseConsistency } from "@/app/insights/response-consistency/logic";

const evaluatedAt = "2026-12-17T12:00:00.000Z";

function latest(
  overrides: Record<string, unknown> = {},
) {
  return {
    ok: true as const,
    data: {
      state: "healthy",
      medianRate: "5.250000000000000000",
      sourceCount: 3,
      freshSourceCount: 3,
      evaluatedAt,
      ...overrides,
    },
  };
}

function history(
  points: readonly Record<string, unknown>[],
) {
  return {
    ok: true as const,
    data: {
      evaluatedAt,
      points,
    },
  };
}

test("a healthy response with a published median is consistent", () => {
  const report = inspectResponseConsistency({
    corridorSlug: "usdc-us-brl-br",
    latest: latest(),
    history: history([]),
    evaluatedAt,
  });

  assert.ok(report.latestChecks.length > 0);
  assert.ok(
    report.latestChecks.every((check) => check.status !== "MISMATCH"),
  );
});

test("healthy state with a null median is reported as a mismatch", () => {
  const report = inspectResponseConsistency({
    corridorSlug: "usdc-us-brl-br",
    latest: latest({
      state: "healthy",
      medianRate: null,
    }),
    evaluatedAt,
  });

  assert.ok(
    report.latestChecks.some(
      (check) =>
        check.status === "MISMATCH" &&
        check.id.includes("healthy"),
    ),
  );
});

test("insufficient fresh sources with a published median is a mismatch", () => {
  const report = inspectResponseConsistency({
    corridorSlug: "usdc-us-brl-br",
    latest: latest({
      state: "insufficient_fresh_sources",
      medianRate: "5.250000000000000000",
    }),
    evaluatedAt,
  });

  assert.ok(
    report.latestChecks.some(
      (check) =>
        check.status === "MISMATCH" &&
        check.id.includes("insufficient"),
    ),
  );
});

test("fresh source count greater than total source count is a mismatch", () => {
  const report = inspectResponseConsistency({
    corridorSlug: "usdc-us-brl-br",
    latest: latest({
      sourceCount: 2,
      freshSourceCount: 3,
    }),
    evaluatedAt,
  });

  assert.ok(
    report.latestChecks.some(
      (check) =>
        check.status === "MISMATCH" &&
        check.id.includes("fresh"),
    ),
  );
});

test("negative source counters are reported as mismatches", () => {
  const report = inspectResponseConsistency({
    corridorSlug: "usdc-us-brl-br",
    latest: latest({
      sourceCount: -1,
      freshSourceCount: 0,
    }),
    evaluatedAt,
  });

  assert.ok(
    report.latestChecks.some(
      (check) =>
        check.status === "MISMATCH" &&
        check.id.includes("counter"),
    ),
  );
});

test("a missing latest response remains unknown", () => {
  const report = inspectResponseConsistency({
    corridorSlug: "usdc-us-brl-br",
    latest: {
      ok: false,
      error: "Unable to read rates.",
    },
    evaluatedAt,
  });

  assert.ok(report.latestChecks.length > 0);
  assert.ok(
    report.latestChecks.every((check) => check.status === "UNKNOWN"),
  );
});

test("a failed history response remains unknown", () => {
  const report = inspectResponseConsistency({
    corridorSlug: "usdc-us-brl-br",
    latest: latest(),
    history: {
      ok: false,
      error: "Unable to read rate history.",
    },
    evaluatedAt,
  });

  assert.ok(report.historyChecks.length > 0);
  assert.ok(
    report.historyChecks.every((check) => check.status === "UNKNOWN"),
  );
});

test("an empty history response does not become a passing observation", () => {
  const report = inspectResponseConsistency({
    corridorSlug: "usdc-us-brl-br",
    latest: latest(),
    history: history([]),
    evaluatedAt,
  });

  assert.equal(report.historyPointCount, 0);
  assert.ok(
    report.historyChecks.every((check) => check.status === "UNKNOWN"),
  );
});

test("historical points are inspected using their actual API fields", () => {
  const report = inspectResponseConsistency({
    corridorSlug: "usdc-us-brl-br",
    latest: latest(),
    history: history([
      {
        timestamp: evaluatedAt,
        state: "healthy",
        medianRate: null,
        sourceCount: 2,
        freshSourceCount: 2,
      },
    ]),
    evaluatedAt,
  });

  assert.equal(report.historyPointCount, 1);
  assert.ok(
    report.historyChecks.some((check) => check.status === "MISMATCH"),
  );
});

test("the report preserves the supplied evaluation timestamp", () => {
  const report = inspectResponseConsistency({
    corridorSlug: "usdc-us-brl-br",
    latest: latest(),
    history: history([]),
    evaluatedAt,
  });

  assert.equal(report.evaluatedAt, evaluatedAt);
});
