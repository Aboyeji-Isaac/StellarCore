import assert from "node:assert/strict";
import test from "node:test";

import {
  compareWithReviewed,
  describeAnchorChanges,
  describeCorridorChanges,
  formatUtc,
  nextReviewedSnapshot,
  type CurrentEvidence,
  type ReviewedSnapshot,
} from "@/lib/watchlist/changeDetection";
import { buildCurrentEvidence, loadCorridorRateEvidence } from "@/lib/watchlist/currentEvidence";
import { parseReviewedSnapshot } from "@/lib/watchlist/storage";
import type { WatchlistItem } from "@/lib/watchlist/types";

const ZEAM: WatchlistItem = { id: "anchor-zeam", type: "anchor", slug: "zeam", name: "Zeam" };
const BRL: WatchlistItem = { id: "corridor-usdc-us-brl-br", type: "corridor", slug: "usdc-us-brl-br", name: "USDC → BRL" };

const REVIEWED: ReviewedSnapshot = {
  version: 1,
  reviewedAt: "2026-12-20T09:00:00.000Z",
  anchors: { zeam: { status: "LIVE", seps: [1, 24] } },
  corridors: {
    "usdc-us-brl-br": {
      latestRate: "0.18",
      latestCapturedAt: "2026-12-20T00:01:00.000Z",
      medianAvailable: false,
      unit: "USDC per 1 BRL",
    },
  },
};

const anchorNow = (status: string, seps: number[]): CurrentEvidence => ({ kind: "anchor", evidence: { status, seps } });
const corridorNow = (rate: string | null, capturedAt: string | null, median = false): CurrentEvidence => ({
  kind: "corridor",
  evidence: { latestRate: rate, latestCapturedAt: capturedAt, medianAvailable: median, unit: "USDC per 1 BRL" },
});

test("a first visit says there is nothing to compare, not that nothing changed", () => {
  const reports = compareWithReviewed([ZEAM, BRL], null, new Map([
    [ZEAM.id, anchorNow("LIVE", [1, 24])],
    [BRL.id, corridorNow("0.18", "2026-12-20T00:01:00.000Z")],
  ]));
  assert.deepEqual(reports.map(({ status }) => status), ["nothing_to_compare", "nothing_to_compare"]);
});

test("anchor status and SEP changes are described as recorded evidence", () => {
  assert.deepEqual(describeAnchorChanges({ status: "LIVE", seps: [1, 24] }, { status: "DOWN", seps: [1, 38] }), [
    'Recorded sync status changed from "last sync successful" to "last sync failed".',
    "Now advertises SEP-38.",
    "No longer advertises SEP-24.",
  ]);
  assert.deepEqual(describeAnchorChanges({ status: "LIVE", seps: [1] }, { status: "LIVE", seps: [1] }), []);
});

test("a new corridor observation shows old and new values, exact UTC times and units", () => {
  const [change] = describeCorridorChanges(
    REVIEWED.corridors["usdc-us-brl-br"]!,
    { latestRate: "0.19", latestCapturedAt: "2026-12-22T00:01:07.000Z", medianAvailable: false, unit: "USDC per 1 BRL" },
  );
  assert.equal(
    change,
    "New rate observation: 0.19 USDC per 1 BRL, captured 2026-12-22 00:01:07 UTC. Previously 0.18 USDC per 1 BRL, captured 2026-12-20 00:01:00 UTC.",
  );
  assert.doesNotMatch(change!, /ago|should|buy|sell/i);
});

test("median availability changes are reported in both directions", () => {
  const before = REVIEWED.corridors["usdc-us-brl-br"]!;
  assert.ok(describeCorridorChanges(before, { ...before, medianAvailable: true }).includes("A median rate is now available."));
  assert.ok(describeCorridorChanges({ ...before, medianAvailable: true }, before).includes("A median rate is no longer available."));
});

test("failed checks and items no longer listed are reported, and changes are found", () => {
  const reports = compareWithReviewed([ZEAM, BRL], REVIEWED, new Map<string, CurrentEvidence>([
    [ZEAM.id, { kind: "error" }],
    [BRL.id, { kind: "missing" }],
  ]));
  assert.deepEqual(reports.map(({ status }) => status), ["could_not_check", "no_longer_listed"]);

  const changed = compareWithReviewed([ZEAM], REVIEWED, new Map([[ZEAM.id, anchorNow("DEGRADED", [1, 24])]]));
  assert.equal(changed[0]?.status, "changed");
  const unchanged = compareWithReviewed([ZEAM], REVIEWED, new Map([[ZEAM.id, anchorNow("LIVE", [24, 1])]]));
  assert.equal(unchanged[0]?.status, "unchanged");
});

test("marking as reviewed never overwrites an item that could not be checked", () => {
  const next = nextReviewedSnapshot([ZEAM, BRL], REVIEWED, new Map<string, CurrentEvidence>([
    [ZEAM.id, { kind: "error" }],
    [BRL.id, corridorNow("0.19", "2026-12-22T00:01:07.000Z", true)],
  ]), new Date("2026-12-22T12:00:00.000Z"));
  assert.deepEqual(next.anchors.zeam, REVIEWED.anchors.zeam);
  assert.equal(next.corridors["usdc-us-brl-br"]?.latestRate, "0.19");
  assert.equal(next.reviewedAt, "2026-12-22T12:00:00.000Z");

  const dropped = nextReviewedSnapshot([ZEAM], REVIEWED, new Map<string, CurrentEvidence>([[ZEAM.id, { kind: "missing" }]]), new Date());
  assert.equal(dropped.anchors.zeam, undefined);
});

test("current evidence: failed directory reads are 'could not check', absent items are 'missing'", () => {
  const evidence = buildCurrentEvidence(
    [ZEAM, BRL],
    { ok: false, message: "Unable to load reviewed anchors." },
    { ok: true, items: [] },
    new Map(),
  );
  assert.deepEqual(evidence.get(ZEAM.id), { kind: "error" });
  assert.deepEqual(evidence.get(BRL.id), { kind: "missing" });
});

test("the rate loader keeps the newest observation and treats bad responses as failed", async () => {
  const body = {
    medianRate: null,
    observations: [
      { rate: "0.18", capturedAt: "2026-12-21T00:01:00.000Z" },
      { rate: "0.19", capturedAt: "2026-12-22T00:01:07.000Z" },
    ],
  };
  const ok = await loadCorridorRateEvidence("usdc-us-brl-br", undefined, async () => new Response(JSON.stringify(body), { status: 200 }));
  assert.deepEqual(ok, { ok: true, evidence: { latestRate: "0.19", latestCapturedAt: "2026-12-22T00:01:07.000Z", medianAvailable: false } });

  const failed = await loadCorridorRateEvidence("usdc-us-brl-br", undefined, async () => new Response("{}", { status: 503 }));
  assert.deepEqual(failed, { ok: false });
  const thrown = await loadCorridorRateEvidence("usdc-us-brl-br", undefined, async () => { throw new TypeError("offline"); });
  assert.deepEqual(thrown, { ok: false });
});

test("saved copies are validated; corrupt or foreign values are ignored", () => {
  assert.deepEqual(parseReviewedSnapshot(JSON.stringify(REVIEWED)), REVIEWED);
  for (const raw of [null, "not json", "[]", JSON.stringify({ ...REVIEWED, version: 2 }), JSON.stringify({ ...REVIEWED, anchors: { "Bad Slug": { status: "LIVE", seps: [] } } })]) {
    assert.equal(parseReviewedSnapshot(raw), null);
  }
});

test("times are exact UTC, never relative", () => {
  assert.equal(formatUtc("2026-12-22T00:01:07.000Z"), "2026-12-22 00:01:07 UTC");
  assert.equal(formatUtc(null), "an unknown time");
});
