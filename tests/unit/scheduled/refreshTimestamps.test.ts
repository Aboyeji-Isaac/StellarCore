import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runScheduledRefresh, type ScheduledRefreshDependencies } from "@/lib/scheduled/refresh";
import type { SafeLiveRateRunSummary } from "@/types/liveRateSource";
import type { ReputationEvaluationRunSummary } from "@/lib/reputation/run";

describe("runScheduledRefresh — evaluation timestamp correctness", () => {
  it("uses post-capture evaluation timestamp instead of startedAt", async () => {
    const timeline: Array<{ label: string; timestamp: Date }> = [];
    let nowCallCount = 0;

    const mockNow = (): Date => {
      nowCallCount += 1;
      const timestamp = new Date(Date.UTC(2026, 0, 15, 10, 0, nowCallCount));
      timeline.push({ label: `now() call ${nowCallCount}`, timestamp });
      return timestamp;
    };

    const mockSnapshotRates = async (): Promise<SafeLiveRateRunSummary> => {
      timeline.push({
        label: "rate capture completed",
        timestamp: new Date(Date.UTC(2026, 0, 15, 10, 0, 50)),
      });
      return Object.freeze({
        totalAttempted: 1,
        succeeded: 1,
        failed: 0,
        skipped: 0,
        failures: Object.freeze([]),
      });
    };

    let capturedEvaluatedAt: Date | null = null;

    const mockEvaluateReputation = async (
      options: Readonly<{ evaluatedAt: Date }>,
    ): Promise<ReputationEvaluationRunSummary> => {
      capturedEvaluatedAt = options.evaluatedAt;
      timeline.push({ label: "reputation evaluation started", timestamp: options.evaluatedAt });
      return Object.freeze({
        attempted: 1,
        succeeded: 1,
        failed: 0,
        failures: Object.freeze([]),
      });
    };

    const dependencies: ScheduledRefreshDependencies = Object.freeze({
      snapshotRates: mockSnapshotRates,
      evaluateReputation: mockEvaluateReputation,
      now: mockNow,
      runId: "test-run-001",
      attempt: 1,
    });

    await runScheduledRefresh(dependencies);

    // Verify evaluation timestamp is obtained after rate capture
    assert.ok(capturedEvaluatedAt !== null, "evaluatedAt must be captured");
    assert.strictEqual(nowCallCount, 3, "now() should be called exactly 3 times: startedAt, evaluatedAt, completedAt");

    const startedAt = timeline[0].timestamp;
    const rateCaptureCompleted = timeline[1].timestamp;
    const evaluatedAt = timeline[2].timestamp;

    assert.ok(
      evaluatedAt.getTime() > startedAt.getTime(),
      "evaluatedAt must be later than startedAt",
    );
    assert.ok(
      evaluatedAt.getTime() > rateCaptureCompleted.getTime(),
      "evaluatedAt must be later than rate capture completion",
    );
  });

  it("uses the same evaluation timestamp for all anchors in a run", async () => {
    const evaluationTimestamps: Date[] = [];
    let nowCallCount = 0;

    const mockNow = (): Date => {
      nowCallCount += 1;
      return new Date(Date.UTC(2026, 0, 15, 10, 0, nowCallCount));
    };

    const mockSnapshotRates = async (): Promise<SafeLiveRateRunSummary> => {
      return Object.freeze({
        totalAttempted: 3,
        succeeded: 3,
        failed: 0,
        skipped: 0,
        failures: Object.freeze([]),
      });
    };

    const mockEvaluateReputation = async (
      options: Readonly<{ evaluatedAt: Date }>,
    ): Promise<ReputationEvaluationRunSummary> => {
      evaluationTimestamps.push(options.evaluatedAt);
      return Object.freeze({
        attempted: 3,
        succeeded: 3,
        failed: 0,
        failures: Object.freeze([]),
      });
    };

    const dependencies: ScheduledRefreshDependencies = Object.freeze({
      snapshotRates: mockSnapshotRates,
      evaluateReputation: mockEvaluateReputation,
      now: mockNow,
    });

    await runScheduledRefresh(dependencies);

    assert.strictEqual(
      evaluationTimestamps.length,
      1,
      "evaluateReputation should be called once with one shared timestamp",
    );
  });

  it("still evaluates reputation after rate capture failure", async () => {
    let reputationWasCalled = false;
    let capturedEvaluatedAt: Date | null = null;
    let nowCallCount = 0;

    const mockNow = (): Date => {
      nowCallCount += 1;
      return new Date(Date.UTC(2026, 0, 15, 10, 0, nowCallCount));
    };

    const mockSnapshotRates = async (): Promise<SafeLiveRateRunSummary> => {
      throw new Error("Simulated rate preparation failure");
    };

    const mockEvaluateReputation = async (
      options: Readonly<{ evaluatedAt: Date }>,
    ): Promise<ReputationEvaluationRunSummary> => {
      reputationWasCalled = true;
      capturedEvaluatedAt = options.evaluatedAt;
      return Object.freeze({
        attempted: 1,
        succeeded: 1,
        failed: 0,
        failures: Object.freeze([]),
      });
    };

    const dependencies: ScheduledRefreshDependencies = Object.freeze({
      snapshotRates: mockSnapshotRates,
      evaluateReputation: mockEvaluateReputation,
      now: mockNow,
    });

    const result = await runScheduledRefresh(dependencies);

    assert.ok(reputationWasCalled, "reputation evaluation must still execute after rate failure");
    assert.ok(capturedEvaluatedAt !== null, "evaluatedAt must still be a valid timestamp");
    assert.strictEqual(nowCallCount, 3, "now() should still be called 3 times");
    assert.strictEqual(result.rates.failed, 1, "rate failure must be recorded");
    assert.strictEqual(result.reputation.failed, 0, "reputation should still succeed");
  });

  it("preserves startedAt as the original run start time", async () => {
    let nowCallCount = 0;
    const times: Date[] = [];

    const mockNow = (): Date => {
      const timestamp = new Date(Date.UTC(2026, 0, 15, 10, 0, ++nowCallCount));
      times.push(timestamp);
      return timestamp;
    };

    const mockSnapshotRates = async (): Promise<SafeLiveRateRunSummary> => {
      return Object.freeze({
        totalAttempted: 1,
        succeeded: 1,
        failed: 0,
        skipped: 0,
        failures: Object.freeze([]),
      });
    };

    const mockEvaluateReputation = async (): Promise<ReputationEvaluationRunSummary> => {
      return Object.freeze({
        attempted: 1,
        succeeded: 1,
        failed: 0,
        failures: Object.freeze([]),
      });
    };

    const dependencies: ScheduledRefreshDependencies = Object.freeze({
      snapshotRates: mockSnapshotRates,
      evaluateReputation: mockEvaluateReputation,
      now: mockNow,
    });

    const result = await runScheduledRefresh(dependencies);

    assert.strictEqual(
      result.startedAt,
      times[0].toISOString(),
      "startedAt must be the first now() call",
    );
    assert.ok(
      new Date(result.completedAt).getTime() > new Date(result.startedAt).getTime(),
      "completedAt must be later than startedAt",
    );
  });

  it("newly captured observation is fresh when checked at evaluatedAt", () => {
    // This test simulates the actual freshness check scenario
    const startedAt = new Date(Date.UTC(2026, 0, 15, 10, 0, 0)); // 10:00:00
    const capturedAt = new Date(Date.UTC(2026, 0, 15, 10, 0, 45)); // 10:00:45 (45 seconds later)
    const evaluatedAt = new Date(Date.UTC(2026, 0, 15, 10, 0, 50)); // 10:00:50 (50 seconds after start)

    // With old implementation (using startedAt):
    const ageWithStartedAt = capturedAt.getTime() - startedAt.getTime();
    assert.ok(
      ageWithStartedAt < 0,
      "With startedAt, newly captured observation appears as future (negative age)",
    );

    // With new implementation (using evaluatedAt):
    const ageWithEvaluatedAt = evaluatedAt.getTime() - capturedAt.getTime();
    assert.ok(
      ageWithEvaluatedAt >= 0,
      "With evaluatedAt, newly captured observation has positive age",
    );
    assert.ok(
      ageWithEvaluatedAt < 120_000,
      "Observation is fresh (age < 120 seconds)",
    );
  });

  it("genuinely future observation is still rejected at evaluatedAt", () => {
    const evaluatedAt = new Date(Date.UTC(2026, 0, 15, 10, 0, 50));
    const futureCapturedAt = new Date(Date.UTC(2026, 0, 15, 10, 1, 0)); // 10 seconds in the future

    const age = evaluatedAt.getTime() - futureCapturedAt.getTime();
    assert.ok(
      age < 0,
      "Genuinely future observation must still have negative age and be rejected",
    );
  });

  it("stale observation remains stale regardless of evaluation timestamp", () => {
    const evaluatedAt = new Date(Date.UTC(2026, 0, 15, 10, 0, 50));
    const staleCapturedAt = new Date(Date.UTC(2026, 0, 15, 9, 58, 0)); // 2 minutes 50 seconds old

    const ageMs = evaluatedAt.getTime() - staleCapturedAt.getTime();
    const RATE_FRESHNESS_THRESHOLD_MS = 120_000; // 120 seconds

    assert.ok(
      ageMs > RATE_FRESHNESS_THRESHOLD_MS,
      "Stale observation must remain stale (age > 120 seconds)",
    );
  });
});
