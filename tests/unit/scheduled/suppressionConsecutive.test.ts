import assert from "node:assert/strict";
import test from "node:test";

import { runScheduledRefresh } from "@/lib/scheduled/refresh";
import {
  advancePermanentSuppression,
  PERMANENT_FAILURE_SUPPRESSION_THRESHOLD,
  resetConsecutiveFailures,
  type SuppressionCounterState,
} from "@/lib/scheduled/suppression";
import type { SuppressionRepository } from "@/lib/scheduled/suppressionRepository";
import type { SafeLiveRateRunSummary } from "@/types/liveRateSource";

const AT = new Date("2026-12-17T09:00:00.000Z");
const A = { anchorSlug: "zeam", corridorSlug: "usdc-us-brl-br" };
const B = { anchorSlug: "moneygram", corridorSlug: "usdc-us-brl-br" };

type Outcome = "permanent" | "success" | "transient" | "none";

/**
 * In-memory repository that applies the same counter functions as the Prisma
 * repository, so these tests exercise the real counting rules.
 */
function memoryRepository(options: { failReset?: boolean } = {}) {
  const counters = new Map<string, SuppressionCounterState>();
  const key = (identity: { anchorSlug: string; corridorSlug: string }) =>
    `${identity.anchorSlug}\0${identity.corridorSlug}`;

  const repository: SuppressionRepository = Object.freeze({
    listSuppressed: async () => [],
    recordDeterministicFailure: async (input) => {
      counters.set(key(input), advancePermanentSuppression(counters.get(key(input)) ?? null, input.observedAt));
      return {} as never;
    },
    recordSuccess: async (identity) => {
      if (options.failReset) throw new Error("DATABASE_URL=should-not-leak");
      const existing = counters.get(key(identity));
      if (existing) counters.set(key(identity), resetConsecutiveFailures(existing));
    },
    reactivate: async () => null,
  });

  return { repository, count: (id: typeof A) => counters.get(key(id)) };
}

function summaryFor(outcomes: ReadonlyArray<readonly [typeof A, Outcome]>): SafeLiveRateRunSummary {
  const snapshots = outcomes
    .filter(([, outcome]) => outcome === "success")
    .map(([id], index) => ({ id: `snap-${index}`, ...id, rate: "5.1", capturedAt: AT.toISOString() }));
  const failures = outcomes.flatMap(([id, outcome]): object[] =>
    outcome === "permanent"
      ? [{ ...id, phase: "NORMALIZATION" as const, code: "INVALID_RATE" as const }]
      : outcome === "transient"
        ? [{ ...id, phase: "QUOTE" as const, code: "QUOTE_FAILURE" as const }]
        : [],
  );
  return Object.freeze({
    totalCandidates: outcomes.length,
    totalAttempted: outcomes.length,
    succeeded: snapshots.length,
    failed: failures.length,
    skipped: 0,
    snapshotsPersisted: snapshots.length,
    snapshots,
    failures: failures as unknown as SafeLiveRateRunSummary["failures"],
    skippedSources: [],
  }) as SafeLiveRateRunSummary;
}

async function run(
  repository: SuppressionRepository,
  outcomes: ReadonlyArray<readonly [typeof A, Outcome]>,
) {
  return runScheduledRefresh({
    snapshotRates: async () => summaryFor(outcomes),
    evaluateReputation: async () => ({ attempted: 0, succeeded: 0, failed: 0, failures: [] }) as never,
    suppressions: repository,
    now: () => AT,
  });
}

test("failure, failure, success, failure leaves the source active with a count of one", async () => {
  const { repository, count } = memoryRepository();

  await run(repository, [[A, "permanent"]]);
  await run(repository, [[A, "permanent"]]);
  assert.equal(count(A)?.consecutiveFailures, 2);
  await run(repository, [[A, "success"]]);
  assert.equal(count(A)?.consecutiveFailures, 0);
  await run(repository, [[A, "permanent"]]);

  assert.equal(count(A)?.state, "ACTIVE");
  assert.equal(count(A)?.consecutiveFailures, 1);
});

test("three failures in a row still suppress the source", async () => {
  const { repository, count } = memoryRepository();

  for (let attempt = 0; attempt < PERMANENT_FAILURE_SUPPRESSION_THRESHOLD; attempt += 1) {
    await run(repository, [[A, "permanent"]]);
  }

  assert.equal(PERMANENT_FAILURE_SUPPRESSION_THRESHOLD, 3);
  assert.equal(count(A)?.state, "SUPPRESSED");
  assert.equal(count(A)?.consecutiveFailures, 3);
});

test("failures separated by successes never add up to a suppression", async () => {
  const { repository, count } = memoryRepository();

  for (let cycle = 0; cycle < 6; cycle += 1) {
    await run(repository, [[A, "permanent"]]);
    await run(repository, [[A, "success"]]);
  }

  assert.equal(count(A)?.state, "ACTIVE");
  assert.equal(count(A)?.consecutiveFailures, 0);
});

test("a success never reactivates a suppressed source by itself", async () => {
  const { repository, count } = memoryRepository();
  for (let attempt = 0; attempt < 3; attempt += 1) await run(repository, [[A, "permanent"]]);
  const suppressed = count(A);

  await run(repository, [[A, "success"]]);

  assert.equal(count(A), suppressed);
  assert.equal(count(A)?.state, "SUPPRESSED");
  assert.equal(count(A)?.consecutiveFailures, 3);
  assert.equal(resetConsecutiveFailures(suppressed!), suppressed);
});

test("a timeout or network error neither adds to the count nor resets it", async () => {
  const { repository, count } = memoryRepository();

  await run(repository, [[A, "permanent"]]);
  await run(repository, [[A, "permanent"]]);
  await run(repository, [[A, "transient"]]);
  assert.equal(count(A)?.consecutiveFailures, 2);

  await run(repository, [[A, "none"]]);
  assert.equal(count(A)?.consecutiveFailures, 2);

  await run(repository, [[A, "permanent"]]);
  assert.equal(count(A)?.state, "SUPPRESSED");
});

test("two sources keep separate counts", async () => {
  const { repository, count } = memoryRepository();

  await run(repository, [[A, "permanent"], [B, "permanent"]]);
  await run(repository, [[A, "permanent"], [B, "permanent"]]);
  await run(repository, [[A, "success"], [B, "permanent"]]);

  assert.equal(count(A)?.consecutiveFailures, 0);
  assert.equal(count(A)?.state, "ACTIVE");
  assert.equal(count(B)?.consecutiveFailures, 3);
  assert.equal(count(B)?.state, "SUPPRESSED");
});

test("a success for a source that never failed creates no suppression record", async () => {
  const { repository, count } = memoryRepository();

  await run(repository, [[A, "success"]]);

  assert.equal(count(A), undefined);
});

test("if saving the reset fails, the captured rates are still reported", async () => {
  const { repository } = memoryRepository({ failReset: true });

  const result = await run(repository, [[A, "success"]]);

  assert.equal(result.ok, true);
  assert.equal(result.rates.succeeded, 1);
  assert.equal(result.rates.failed, 0);
  assert.deepEqual(result.rates.failures, []);
  assert.equal(JSON.stringify(result).includes("should-not-leak"), false);
});

test("a source is reset once per run even if it appears twice", async () => {
  const resets: string[] = [];
  const { repository } = memoryRepository();
  const counting: SuppressionRepository = Object.freeze({
    ...repository,
    recordSuccess: async (identity) => {
      resets.push(identity.anchorSlug);
    },
  });

  await run(counting, [[A, "success"], [A, "success"], [B, "success"]]);

  assert.deepEqual(resets, ["zeam", "moneygram"]);
});
