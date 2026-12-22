import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { runRateEngine } from "@/lib/rates/rateEngine";
import { snapshotReviewedLiveRates } from "@/lib/rates/snapshotRun";
import { runScheduledRefresh } from "@/lib/scheduled/refresh";
import {
  createTimeBudget,
  MIN_TIME_TO_START_SOURCE_MS,
  RATE_CAPTURE_BUDGET_MS,
  REFRESH_MAX_DURATION_SECONDS,
  TIME_BUDGET_EXHAUSTED,
} from "@/lib/scheduled/timeBudget";
import type { SafeLiveRateRunSummary } from "@/types/liveRateSource";
import type { RateCandidate, RateSnapshotRepository } from "@/types/rates";
import type { Sep38IndicativePrice } from "@/types/sep38";

const USDC = "stellar:USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN" as const;
const USD = "iso4217:USD" as const;

/** A fake clock that only moves when a test advances it. */
function fakeClock(start = 1_700_000_000_000) {
  let time = start;
  return { now: () => time, advance: (ms: number) => { time += ms; } };
}

function candidate(anchorSlug: string): RateCandidate {
  return Object.freeze({
    anchorSlug,
    corridor: Object.freeze({ slug: "usdc-us-usd-us", assetCodeFrom: "USDC", countryFrom: "US", assetCodeTo: "USD", countryTo: "US" }),
    request: Object.freeze({ sellAsset: USDC, buyAsset: USD, sellAmount: "100", context: "sep31" }),
    configurationDigest: "b".repeat(64),
  });
}

const QUOTE: Sep38IndicativePrice = Object.freeze({
  sellAsset: USDC, buyAsset: USD, totalPrice: "1", price: "1", sellAmount: "100", buyAmount: "100",
  fee: Object.freeze({ total: "0", asset: USD, details: Object.freeze([]) }),
});

function repository(): RateSnapshotRepository {
  let count = 0;
  return {
    findAnchorBySlug: async (slug) => ({ id: slug }),
    findCorridorBySlug: async (slug) => ({ id: slug }),
    hasAssociation: async () => true,
    createSnapshot: async (input) => { count += 1; return { id: `snapshot-${count}`, provenanceId: `p-${count}`, ...input }; },
  };
}

async function runWithQuoteDurations(durationsMs: readonly number[]) {
  const clock = fakeClock();
  const budget = createTimeBudget({ now: clock.now });
  const slugs = durationsMs.map((_, index) => `anchor-${index + 1}`);
  const quoted: string[] = [];
  const result = await runRateEngine(slugs.map(candidate), {
    quote: async (source) => {
      quoted.push(source.anchorSlug);
      clock.advance(durationsMs[slugs.indexOf(source.anchorSlug)]!);
      return QUOTE;
    },
    repository: repository(),
    now: () => new Date(clock.now()),
    captureRunId: "run-1",
    canStartSource: budget.canStartSource,
  });
  return { result, quoted };
}

test("fast sources all run within the budget", async () => {
  const { result, quoted } = await runWithQuoteDurations([1_000, 1_000, 1_000, 1_000]);
  assert.equal(quoted.length, 4);
  assert.equal(result.succeeded, 4);
  assert.equal(result.skipped, 0);
});

test("slow sources that pass the budget stop new sources from starting", async () => {
  // Each source takes 12 s: after two, 11 s remain, so a third starts; after
  // three, -1 s remain, so the fourth and fifth are skipped for time.
  const { result, quoted } = await runWithQuoteDurations([12_000, 12_000, 12_000, 12_000, 12_000]);
  assert.deepEqual(quoted, ["anchor-1", "anchor-2", "anchor-3"]);
  assert.equal(result.totalAttempted, 3);
  assert.equal(result.succeeded, 3);
  assert.equal(result.failed, 0);
  assert.deepEqual(result.skippedSources, [
    { anchorSlug: "anchor-4", corridorSlug: "usdc-us-usd-us", reason: TIME_BUDGET_EXHAUSTED },
    { anchorSlug: "anchor-5", corridorSlug: "usdc-us-usd-us", reason: TIME_BUDGET_EXHAUSTED },
  ]);
});

test("a run that only just fits still starts its last source", async () => {
  // 25 s used leaves exactly MIN_TIME_TO_START_SOURCE_MS, which is enough to start.
  const used = RATE_CAPTURE_BUDGET_MS - MIN_TIME_TO_START_SOURCE_MS;
  const { result, quoted } = await runWithQuoteDurations([used, 5_000]);
  assert.deepEqual(quoted, ["anchor-1", "anchor-2"]);
  assert.equal(result.skipped, 0);
  // One millisecond later it would not start.
  const late = await runWithQuoteDurations([used + 1, 5_000]);
  assert.deepEqual(late.quoted, ["anchor-1"]);
  assert.equal(late.result.skippedSources[0]?.reason, TIME_BUDGET_EXHAUSTED);
});

test("a request already in progress is never cut off", async () => {
  // A single source far longer than the whole budget still completes and is saved.
  const { result } = await runWithQuoteDurations([RATE_CAPTURE_BUDGET_MS * 2]);
  assert.equal(result.succeeded, 1);
  assert.equal(result.snapshots.length, 1);
});

test("sources skipped before preparation are counted as skipped, not failed", async () => {
  const clock = fakeClock();
  let created = 0;
  const summary = await snapshotReviewedLiveRates({
    assertConfiguration: () => {},
    createBudget: () => { created += 1; return createTimeBudget({ now: clock.now }); },
    buildCandidates: async (sources, budget) => {
      assert.ok(budget, "preparation receives the shared budget");
      clock.advance(RATE_CAPTURE_BUDGET_MS);
      assert.equal(budget.canStartSource(), false);
      return {
        candidates: [],
        failures: [],
        skippedSources: (sources ?? []).map((source) => ({
          anchorSlug: source.anchorSlug, corridorSlug: source.corridorSlug, reason: TIME_BUDGET_EXHAUSTED,
        })),
      };
    },
    executeCandidates: async (_candidates, budget) => {
      assert.ok(budget, "quoting receives the same budget");
      return emptySummary();
    },
  });
  assert.equal(created, 1, "one budget per run");
  assert.ok(summary.skipped >= 1);
  assert.equal(summary.failed, 0);
  assert.ok(summary.skippedSources.every((source) => source.reason === TIME_BUDGET_EXHAUSTED));
});

test("with sources skipped for time the refresh still evaluates reputation, lists them, and does not suppress them", async () => {
  let evaluated = false;
  const recorded: string[] = [];
  const result = await runScheduledRefresh({
    snapshotRates: async () => ({
      ...emptySummary(),
      totalCandidates: 3,
      skipped: 2,
      skippedSources: [
        { anchorSlug: "zeam", corridorSlug: "usdc-us-brl-br", reason: TIME_BUDGET_EXHAUSTED },
        { anchorSlug: "moneygram", corridorSlug: "usdc-us-usd-us", reason: TIME_BUDGET_EXHAUSTED },
      ],
    }),
    evaluateReputation: async () => { evaluated = true; return { attempted: 1, succeeded: 1, failed: 0, failures: [] } as never; },
    suppressions: {
      listSuppressed: async () => [],
      recordDeterministicFailure: async (input: { anchorSlug: string }) => { recorded.push(input.anchorSlug); },
      recordSuccess: async () => {},
      reactivate: async () => null,
    } as never,
    now: () => new Date("2026-12-22T01:00:00.000Z"),
  });
  assert.equal(evaluated, true);
  assert.deepEqual(result.rates.skippedForTime, [
    { anchorSlug: "zeam", corridorSlug: "usdc-us-brl-br", code: TIME_BUDGET_EXHAUSTED },
    { anchorSlug: "moneygram", corridorSlug: "usdc-us-usd-us", code: TIME_BUDGET_EXHAUSTED },
  ]);
  assert.equal(result.rates.skipped, 2);
  assert.deepEqual(recorded, [], "time skips never count toward suppression");
});

test("the time values are defined in one place and the route uses them", () => {
  const route = readFileSync("app/api/internal/cron/refresh/route.ts", "utf8");
  assert.match(route, new RegExp(`export const maxDuration = ${REFRESH_MAX_DURATION_SECONDS};`));
  assert.ok(RATE_CAPTURE_BUDGET_MS < REFRESH_MAX_DURATION_SECONDS * 1_000, "capture leaves time for reputation");
  assert.match(readFileSync("docs/DEPLOYMENT.md", "utf8"), /RATE_CAPTURE_BUDGET_MS/);
});

function emptySummary(): SafeLiveRateRunSummary {
  return Object.freeze({
    totalCandidates: 0, totalAttempted: 0, succeeded: 0, failed: 0, skipped: 0,
    snapshotsPersisted: 0, snapshots: [], failures: [], skippedSources: [],
  });
}

test("preparation makes no request for a source once time has run out", async () => {
  const { buildReviewedLiveRateCandidates } = await import("@/lib/rates/liveRateSource");
  const { REVIEWED_LIVE_RATE_SOURCES } = await import("@/constants/liveRateSources");
  let calls = 0;
  const prepared = await buildReviewedLiveRateCandidates(REVIEWED_LIVE_RATE_SOURCES, {
    discover: (async () => { calls += 1; throw new Error("not expected"); }) as never,
    prices: (async () => { calls += 1; throw new Error("not expected"); }) as never,
    canStartSource: () => false,
  });
  assert.equal(calls, 0);
  assert.equal(prepared.candidates.length, 0);
  assert.equal(prepared.failures.length, 0);
  assert.equal(prepared.skippedSources?.length, REVIEWED_LIVE_RATE_SOURCES.length);
  assert.ok(prepared.skippedSources?.every((source) => source.reason === TIME_BUDGET_EXHAUSTED));
});
