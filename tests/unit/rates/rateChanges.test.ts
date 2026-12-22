import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { RateChangesView } from "@/app/insights/rate-changes/RateChangesView";
import { summarizeRateChanges } from "@/lib/rates/rateChanges";
import type { PublicRateHistoryObservation, PublicRateHistoryPoint, PublicRateHistoryResponse } from "@/types/api/rateHistory";
import type { PublicCorridor } from "@/types/api/corridors";
import type { StaleEvidenceMetadata } from "@/types/api/staleEvidence";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const CORRIDORS: readonly PublicCorridor[] = [
  {
    slug: "usdc-us-brl-br",
    sourceAsset: "USDC",
    sourceCountry: "US",
    destinationAsset: "BRL",
    destinationCountry: "BR",
    anchorCount: 3,
  },
];

const T1 = "2026-12-17T00:00:00.000Z";
const T2 = "2026-12-18T00:00:00.000Z";
const T3 = "2026-12-19T00:00:00.000Z";
const T4 = "2026-12-20T00:00:00.000Z";

function observation(
  anchorSlug: string,
  rate: string,
  sourceAmount: string,
  capturedAt: string,
  anchorName = `Anchor ${anchorSlug.toUpperCase()}`,
): PublicRateHistoryObservation {
  return {
    anchor: { slug: anchorSlug, name: anchorName },
    rate,
    sourceAmount,
    destinationAmount: "1",
    fee: "0",
    capturedAt,
  };
}

function point(
  timestamp: string,
  observations: readonly PublicRateHistoryObservation[],
): PublicRateHistoryPoint {
  return {
    timestamp,
    medianRate: null,
    state: "insufficient_fresh_sources",
    sourceCount: observations.length,
    freshSourceCount: 0,
    observations,
  };
}

function history(
  points: readonly PublicRateHistoryPoint[],
  degraded?: StaleEvidenceMetadata,
): PublicRateHistoryResponse {
  return {
    ...(degraded ? { degraded } : {}),
    corridor: {
      slug: "usdc-us-brl-br",
      sourceAsset: "USDC",
      sourceCountry: "US",
      destinationAsset: "BRL",
      destinationCountry: "BR",
    },
    evaluatedAt: T4,
    windowDays: 30,
    points,
  };
}

function render(
  initialHistory: PublicRateHistoryResponse | null,
  initialError: string | null = null,
): string {
  return renderToStaticMarkup(
    createElement(RateChangesView, {
      corridors: CORRIDORS,
      selectedCorridorSlug: "usdc-us-brl-br",
      initialDays: 30,
      initialHistory,
      initialError,
    }),
  ).replaceAll("<!-- -->", "");
}

test("a rise compares the same anchor's first and last recorded rate", () => {
  const summary = summarizeRateChanges([
    point(T1, [observation("a", "1", "100", T1)]),
    point(T2, [observation("a", "1.1", "100", T2)]),
  ]);
  assert.equal(summary.comparedCount, 1);
  const item = summary.anchors[0]!;
  assert.equal(item.state, "compared");
  if (item.state !== "compared") return;
  assert.equal(item.first.rate, "1");
  assert.equal(item.last.rate, "1.1");
  assert.equal(item.first.capturedAt, T1);
  assert.equal(item.last.capturedAt, T2);
  assert.equal(item.difference.direction, "higher");
  assert.equal(item.difference.amount, "+0.1");
  assert.equal(item.difference.percentage, "+10%");
  assert.equal(item.usedCount, 2);
});

test("a fall and no change use exact signed differences", () => {
  const fall = summarizeRateChanges([
    point(T1, [observation("a", "1.1", "100", T1)]),
    point(T2, [observation("a", "0.99", "100", T2)]),
  ]).anchors[0]!;
  assert.equal(fall.state, "compared");
  if (fall.state === "compared") {
    assert.equal(fall.difference.direction, "lower");
    assert.equal(fall.difference.amount, "-0.11");
    assert.equal(fall.difference.percentage, "-10%");
  }

  const flat = summarizeRateChanges([
    point(T1, [observation("a", "1.000000000000000000", "100", T1)]),
    point(T2, [observation("a", "1", "100", T2)]),
  ]).anchors[0]!;
  assert.equal(flat.state, "compared");
  if (flat.state === "compared") {
    assert.equal(flat.difference.direction, "unchanged");
    assert.equal(flat.difference.amount, "0");
    assert.equal(flat.difference.percentage, "0%");
  }
});

test("one observation is not enough evidence and never becomes zero change", () => {
  const summary = summarizeRateChanges([point(T1, [observation("a", "5", "100", T1)])]);
  const item = summary.anchors[0]!;
  assert.equal(item.state, "insufficient");
  if (item.state === "insufficient") {
    assert.equal(item.usedCount, 1);
  }
});

test("only observations with the same source amount are compared; others are counted", () => {
  const summary = summarizeRateChanges([
    point(T1, [observation("a", "5", "100", T1)]),
    point(T2, [observation("a", "6", "200", T2)]),
  ]);
  const item = summary.anchors[0]!;
  assert.equal(item.state, "insufficient");
  if (item.state === "insufficient") {
    assert.equal(item.usedCount, 1);
    assert.equal(item.excludedDifferentSourceAmount, 1);
    assert.equal(item.sourceAmount, "100");
  }
  assert.equal(summary.excludedDifferentSourceAmount, 1);

  const mixed = summarizeRateChanges([
    point(T1, [observation("a", "5", "100", T1)]),
    point(T2, [observation("a", "6", "100", T2)]),
    point(T3, [observation("a", "9", "200", T3)]),
  ]).anchors[0]!;
  assert.equal(mixed.state, "compared");
  if (mixed.state === "compared") {
    assert.equal(mixed.sourceAmount, "100");
    assert.equal(mixed.usedCount, 2);
    assert.equal(mixed.excludedDifferentSourceAmount, 1);
  }
});

test("the same observation appearing in more than one snapshot is counted once", () => {
  const repeated = observation("a", "5", "100", T1);
  const summary = summarizeRateChanges([
    point(T1, [repeated]),
    point(T2, [repeated]),
    point(T3, [observation("a", "6", "100", T3)]),
  ]);
  assert.equal(summary.duplicateObservationsIgnored, 1);
  const item = summary.anchors[0]!;
  assert.equal(item.state, "compared");
  if (item.state === "compared") {
    assert.equal(item.usedCount, 2);
    assert.equal(item.duplicatesIgnored, 1);
    assert.equal(item.last.rate, "6");
  }
});

test("several anchors are compared only with their own earlier rates", () => {
  const summary = summarizeRateChanges([
    point(T1, [observation("a", "5", "100", T1, "Anchor A"), observation("b", "9", "100", T1, "Anchor B")]),
    point(T2, [observation("a", "6", "100", T2, "Anchor A"), observation("b", "8", "100", T2, "Anchor B")]),
  ]);
  assert.equal(summary.anchors.length, 2);
  const a = summary.anchors.find((item) => item.anchor.slug === "a")!;
  const b = summary.anchors.find((item) => item.anchor.slug === "b")!;
  assert.equal(a.state, "compared");
  assert.equal(b.state, "compared");
  if (a.state === "compared" && b.state === "compared") {
    assert.equal(a.first.rate, "5");
    assert.equal(a.last.rate, "6");
    assert.equal(b.first.rate, "9");
    assert.equal(b.last.rate, "8");
  }
});

test("very small differences stay exact and never round to zero", () => {
  const summary = summarizeRateChanges([
    point(T1, [observation("a", "1.000000000000000001", "100", T1)]),
    point(T2, [observation("a", "1.000000000000000002", "100", T2)]),
  ]);
  const item = summary.anchors[0]!;
  assert.equal(item.state, "compared");
  if (item.state !== "compared") return;
  assert.equal(item.difference.direction, "higher");
  assert.equal(item.difference.amount, "+0.000000000000000001");
  assert.notEqual(item.difference.percentage, "0%");
  assert.match(item.difference.percentage, /^\+/);
});

test("empty history shows an empty result state, not zero change", () => {
  const html = render(history([]));
  assert.match(html, /data-testid="rate-changes-empty"/);
  assert.match(html, /No recorded rate observations/);
  assert.doesNotMatch(html, /No change|\(0%\)/);
});

test("failed initial read is an alert with retry, not an empty result", () => {
  const html = render(null, "Unable to read rate history.");
  assert.match(html, /data-testid="rate-changes-initial-error"/);
  assert.match(html, /role="alert"/);
  assert.match(html, /Unable to load recorded rate history/);
  assert.match(html, /Retry request/);
  assert.doesNotMatch(html, /data-testid="rate-changes-empty"/);
});

test("saved older copy is shown clearly", () => {
  const stale: StaleEvidenceMetadata = {
    state: "stale",
    generatedAt: "2026-12-20T00:02:00.000Z",
    expiresAt: "2026-12-20T00:07:00.000Z",
    sourceTimes: [T2],
    snapshotAgeMs: 15_000,
  };
  const html = render(
    history(
      [
        point(T1, [observation("a", "5", "100", T1)]),
        point(T2, [observation("a", "6", "100", T2)]),
      ],
      stale,
    ),
  );
  assert.match(html, /data-testid="rate-changes-stale"/);
  assert.match(html, /Stale fallback/);
  assert.match(html, /saved older copy/);
});

test("compared and insufficient rows render the recorded values and explanations", () => {
  const comparedHtml = render(
    history([
      point(T1, [observation("a", "5", "100", T1)]),
      point(T2, [observation("a", "6", "100", T2)]),
    ]),
  );
  assert.match(comparedHtml, /Higher/);
  assert.match(comparedHtml, /\+1 \(\+20%\)/);
  assert.match(comparedHtml, /Source amount used for comparison: 100/);
  assert.match(comparedHtml, /Observations used: 2/);

  const insufficientHtml = render(
    history([point(T1, [observation("a", "5", "100", T1)])]),
  );
  assert.match(insufficientHtml, /There is not enough evidence/);
  assert.doesNotMatch(insufficientHtml, /0%/);
});

test("page explains the rate direction and uses recorded-only wording", () => {
  const page = readFileSync(
    new URL("../../../app/insights/rate-changes/page.tsx", import.meta.url),
    "utf8",
  );
  const view = readFileSync(
    new URL("../../../app/insights/rate-changes/RateChangesView.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /The stored rate is the amount of the source asset for one unit of the/);
  assert.match(page, /For USDC to BRL, a higher number means one BRL/);
  assert.match(page, /does not predict, rate or recommend/);
  assert.match(page, /getRateHistoryApiResult/);
  assert.doesNotMatch(view, /direction === "higher"[^\n]*text-\[var\(--accent\)\]/);
});
