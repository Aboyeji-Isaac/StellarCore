import assert from "node:assert/strict";
import test from "node:test";

import {
  runScheduledRefresh,
  type ScheduledRefreshDependencies,
} from "@/lib/scheduled/refresh";
import type { SafeLiveRateRunSummary } from "@/types/liveRateSource";

const STARTED_AT = new Date("2026-08-31T16:00:00.000Z");
const COMPLETED_AT = new Date("2026-08-31T16:00:01.000Z");

test("scheduled refresh ingests rates before evaluating reputation and returns a bounded success result", async () => {
  const order: string[] = [];
  const result = await runScheduledRefresh(dependencies({
    snapshotRates: async () => {
      order.push("rates");
      return rateSummary();
    },
    evaluateReputation: async ({ evaluatedAt }) => {
      order.push(`reputation:${evaluatedAt.toISOString()}`);
      return reputationSummary();
    },
  }));

  // Reputation is evaluated at a time taken after capture, not the run start (#759).
  assert.deepEqual(order, ["rates", "reputation:2026-08-31T16:00:01.000Z"]);
  assert.equal(result.ok, true);
  assert.equal(result.startedAt, STARTED_AT.toISOString());
  assert.equal(result.completedAt, COMPLETED_AT.toISOString());
  assert.equal(result.attempt, 1);
  assert.ok(typeof result.runId === "string" && result.runId.length > 0);
  assert.deepEqual(result.rates, { attempted: 1, succeeded: 1, failed: 0, skipped: 0, failures: [] });
  assert.deepEqual(result.reputation, { attempted: 3, succeeded: 3, failed: 0, failures: [] });
  assert.equal(Object.isFrozen(result), true);
  assert.doesNotThrow(() => JSON.stringify(result));
});

test("a rate source partial failure is reported while reputation still evaluates persisted evidence", async () => {
  let evaluated = false;
  const result = await runScheduledRefresh(dependencies({
    snapshotRates: async () => rateSummary({
      succeeded: 0,
      failed: 1,
      snapshotsPersisted: 0,
      failures: [{ anchorSlug: "zeam", corridorSlug: "usdc-us-brl-br", phase: "QUOTE", code: "QUOTE_FAILURE" }],
    }),
    evaluateReputation: async () => {
      evaluated = true;
      return reputationSummary();
    },
  }));

  assert.equal(evaluated, true);
  assert.equal(result.ok, false);
  assert.deepEqual(result.rates.failures, [{
    anchorSlug: "zeam",
    corridorSlug: "usdc-us-brl-br",
    phase: "QUOTE",
    code: "QUOTE_FAILURE",
  }]);
});

test("failure tracking errors preserve captured rate results and still run reputation evaluation", async () => {
  let evaluated = false;
  const result = await runScheduledRefresh(dependencies({
    snapshotRates: async () => rateSummary({
      totalAttempted: 2,
      succeeded: 1,
      failed: 1,
      snapshotsPersisted: 1,
      failures: [{
        anchorSlug: "zeam",
        corridorSlug: "usdc-us-brl-br",
        phase: "NORMALIZATION",
        code: "ASSET_MISMATCH",
      }],
    }),
    suppressions: {
      listSuppressed: async () => [],
      recordDeterministicFailure: async () => {
        throw new Error("DATABASE_URL=must-not-appear");
      },
      recordSuccess: async () => undefined,
      reactivate: async () => null,
    },
    evaluateReputation: async () => {
      evaluated = true;
      return reputationSummary();
    },
  }));

  assert.equal(evaluated, true);
  assert.equal(result.ok, false);
  assert.equal(result.rates.attempted, 2);
  assert.equal(result.rates.succeeded, 1);
  assert.equal(result.rates.failed, 1);
  assert.deepEqual(result.rates.failures, [
    {
      anchorSlug: "zeam",
      corridorSlug: "usdc-us-brl-br",
      phase: "NORMALIZATION",
      code: "ASSET_MISMATCH",
    },
    { phase: "FAILURE_TRACKING", code: "FAILURE_TRACKING_FAILURE" },
  ]);
  assert.equal(JSON.stringify(result).includes("must-not-appear"), false);
});

test("a rate preparation failure is safely serialized and does not prevent reputation evaluation", async () => {
  let evaluated = false;
  const result = await runScheduledRefresh(dependencies({
    snapshotRates: async () => {
      throw new Error("DATABASE_URL=should-not-leak");
    },
    evaluateReputation: async () => {
      evaluated = true;
      return reputationSummary({
        attempted: 3,
        succeeded: 2,
        failed: 1,
        failures: [{ anchorSlug: "moneygram", code: "EVIDENCE_READ_FAILURE" }],
      });
    },
  }));

  assert.equal(evaluated, true);
  assert.equal(result.ok, false);
  assert.deepEqual(result.rates, {
    attempted: 0,
    succeeded: 0,
    failed: 1,
    skipped: 0,
    failures: [{ phase: "PREPARATION", code: "LIVE_RATE_PREPARATION_FAILURE" }],
  });
  assert.equal(JSON.stringify(result).includes("should-not-leak"), false);
});

test("a fatal reputation orchestration failure reaches the HTTP boundary rather than being misreported", async () => {
  await assert.rejects(
    runScheduledRefresh(dependencies({
      snapshotRates: async () => rateSummary(),
      evaluateReputation: async () => {
        throw new Error("database unavailable");
      },
    })),
  );
});

test("sequential duplicate invocations remain independent without duplicate work inside either run", async () => {
  let rateRuns = 0;
  let reputationRuns = 0;
  const deps = dependencies({
    snapshotRates: async () => {
      rateRuns += 1;
      return rateSummary();
    },
    evaluateReputation: async () => {
      reputationRuns += 1;
      return reputationSummary();
    },
  });

  await runScheduledRefresh(deps);
  await runScheduledRefresh(deps);
  assert.equal(rateRuns, 2);
  assert.equal(reputationRuns, 2);
});

function dependencies(overrides: Partial<ScheduledRefreshDependencies>): ScheduledRefreshDependencies {
  let clockCalls = 0;
  return Object.freeze({
    snapshotRates: async () => rateSummary(),
    evaluateReputation: async () => reputationSummary(),
    // Three reads per run: start, post-capture evaluation (#759), completion.
    now: () => (clockCalls++ % 3 === 0 ? STARTED_AT : COMPLETED_AT),
    ...overrides,
  });
}

function rateSummary(overrides: Partial<SafeLiveRateRunSummary> = {}): SafeLiveRateRunSummary {
  return Object.freeze({
    totalCandidates: 1,
    totalAttempted: 1,
    succeeded: 1,
    failed: 0,
    skipped: 0,
    snapshotsPersisted: 1,
    snapshots: [],
    failures: [],
    skippedSources: [],
    ...overrides,
  });
}

function reputationSummary(overrides: Record<string, unknown> = {}) {
  return Object.freeze({
    attempted: 3,
    succeeded: 3,
    failed: 0,
    failures: [],
    ...overrides,
  }) as Awaited<ReturnType<ScheduledRefreshDependencies["evaluateReputation"]>>;
}


test("deterministic normalization failures are recorded but transient failures are not", async () => {
  const recorded: unknown[] = [];
  const suppressions = {
    listSuppressed: async () => [],
    recordDeterministicFailure: async (input: unknown) => {
      recorded.push(input);
      return {} as never;
    },
    recordSuccess: async () => undefined,
    reactivate: async () => null,
  };

  await runScheduledRefresh(dependencies({
    suppressions,
    snapshotRates: async () => rateSummary({
      succeeded: 0,
      failed: 2,
      snapshotsPersisted: 0,
      failures: [
        {
          anchorSlug: "anchor-a",
          corridorSlug: "usdc-us-brl-br",
          phase: "NORMALIZATION",
          code: "ASSET_MISMATCH",
        },
        {
          anchorSlug: "anchor-b",
          corridorSlug: "usdc-us-brl-br",
          phase: "QUOTE",
          code: "QUOTE_FAILURE",
        },
        {
          anchorSlug: "anchor-c",
          corridorSlug: "usdc-us-brl-br",
          phase: "NORMALIZATION",
          code: "ASSET_MISMATCH",
        },
      ],
    }),
  }));

  assert.equal(recorded.length, 2);
  assert.deepEqual(recorded[0], {
    anchorSlug: "anchor-a",
    corridorSlug: "usdc-us-brl-br",
    reason: "PERMANENT_PROTOCOL",
    failureCode: "ASSET_MISMATCH",
    failurePhase: "NORMALIZATION",
    observedAt: STARTED_AT,
  });
});
