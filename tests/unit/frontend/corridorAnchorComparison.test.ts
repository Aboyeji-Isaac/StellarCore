import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CorridorDetailView } from "@/app/corridors/[slug]/CorridorDetailView";
import { CorridorAnchorComparison } from "@/components/corridors/CorridorAnchorComparison";
import { buildAnchorComparisonRows } from "@/lib/corridors/anchorComparison";
import type { PublicCorridorAnchor, PublicCorridorDetail } from "@/types/api/corridors";
import type { PublicRateObservation, RatesApiResult } from "@/types/api/rates";
import type { RateHistoryApiResult } from "@/types/api/rateHistory";
import type { RateFreshnessState } from "@/types/rates";
import { exposeReactForClassicJsx, withTestAppRouter } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

function anchor(slug: string, name: string, overrides: Partial<PublicCorridorAnchor> = {}): PublicCorridorAnchor {
  return {
    slug,
    name,
    homeDomain: `${slug}.example`,
    status: "LIVE",
    seps: [24, 1, 10],
    isTransferCapable: true,
    ...overrides,
  };
}

const ZEBRA = anchor("zebra-pay", "Zebra Pay", { status: "DOWN", seps: [] });
const ALPHA = anchor("alpha-fx", "alpha FX", { status: "DEGRADED" });
const MIDDLE = anchor("middle-remit", "Middle Remit", { status: "UNKNOWN" });

function corridorWith(anchors: readonly PublicCorridorAnchor[]): PublicCorridorDetail {
  return {
    slug: "usdc-us-brl-br",
    sourceAsset: "USDC",
    sourceCountry: "US",
    destinationAsset: "BRL",
    destinationCountry: "BR",
    anchorCount: anchors.length,
    anchors,
  };
}

function observation(
  slug: string,
  rate: string,
  capturedAt: string,
  state: RateFreshnessState = "fresh",
): PublicRateObservation {
  return {
    anchor: { slug, name: slug },
    rate,
    sourceAmount: "100",
    destinationAmount: "500",
    fee: "1",
    capturedAt,
    freshness: { state, ageMs: 60_000 },
    eligibleForMedian: state === "fresh",
    ...(state === "fresh" ? {} : { exclusionReason: "stale" as const }),
  };
}

function ratesOk(observations: readonly PublicRateObservation[]): RatesApiResult {
  return {
    status: 200,
    body: {
      corridor: {
        slug: "usdc-us-brl-br",
        sourceAsset: "USDC",
        sourceCountry: "US",
        destinationAsset: "BRL",
        destinationCountry: "BR",
      },
      evaluatedAt: "2026-12-22T12:00:00.000Z",
      state: "insufficient_fresh_sources",
      medianRate: null,
      sourceCount: observations.length,
      freshSourceCount: observations.length,
      reviewedCandidateConfiguration: { candidateCount: 3, uniqueAnchorCount: 3 },
      medianRequirement: { minimumFreshIndependentSources: 3 },
      observations,
    },
  };
}

const RATES_FAILED: RatesApiResult = {
  status: 500,
  body: { error: { code: "internal_error", message: "Unable to read rates." } },
};

function render(corridor: PublicCorridorDetail, ratesResult: RatesApiResult): string {
  return renderToStaticMarkup(React.createElement(CorridorAnchorComparison, { corridor, ratesResult }));
}

function rowOf(html: string, slug: string): string {
  const match = html.match(new RegExp(`<tr data-anchor-slug="${slug}"[\\s\\S]*?</tr>`));
  assert.ok(match, `row for ${slug}`);
  return match[0];
}

test("all anchors with rates: alphabetical rows with rate, unit, freshness and capture time", () => {
  const corridor = corridorWith([ZEBRA, ALPHA, MIDDLE]);
  const rates = ratesOk([
    observation("zebra-pay", "5.10", "2026-12-22T11:50:00.000Z"),
    observation("alpha-fx", "5.20", "2026-12-22T11:55:00.000Z"),
    observation("middle-remit", "5.30", "2026-12-22T11:58:00.000Z"),
  ]);
  const rows = buildAnchorComparisonRows(corridor.anchors, rates);
  assert.deepEqual(rows.map((row) => row.slug), ["alpha-fx", "middle-remit", "zebra-pay"]);
  assert.ok(rows.every((row) => row.rate.kind === "observed"));

  const html = render(corridor, rates);
  assert.ok(html.indexOf("alpha FX") < html.indexOf("Middle Remit"));
  assert.ok(html.indexOf("Middle Remit") < html.indexOf("Zebra Pay"));
  const alpha = rowOf(html, "alpha-fx");
  assert.match(alpha, /href="\/anchors\/alpha-fx"/);
  assert.match(alpha, /5\.20<\/span> <span[^>]*>BRL per USDC/);
  assert.match(alpha, /Fresh/);
  assert.match(alpha, /dateTime="2026-12-22T11:55:00.000Z"/);
  assert.match(alpha, /SEP-1, SEP-10, SEP-24/);
  assert.match(alpha, /Degraded/);
  assert.doesNotMatch(html, /best rate|cheapest|rank #|recommended/i);
});

test("some anchors without rates show No evidence", () => {
  const corridor = corridorWith([ZEBRA, ALPHA, MIDDLE]);
  const html = render(corridor, ratesOk([observation("alpha-fx", "5.20", "2026-12-22T11:55:00.000Z")]));
  assert.match(rowOf(html, "alpha-fx"), /5\.20/);
  for (const slug of ["middle-remit", "zebra-pay"]) {
    const row = rowOf(html, slug);
    assert.match(row, /data-rate-kind="no_evidence"/);
    assert.match(row, /No evidence/);
    assert.doesNotMatch(row, /Unavailable/);
  }
  assert.match(rowOf(html, "zebra-pay"), /None advertised/);
  assert.match(rowOf(html, "zebra-pay"), /Down/);
});

test("no anchors with rates: every reviewed anchor still appears as No evidence", () => {
  const corridor = corridorWith([ZEBRA, ALPHA, MIDDLE]);
  const html = render(corridor, ratesOk([]));
  assert.equal(html.match(/<tr data-anchor-slug=/g)?.length, 3);
  assert.equal(html.match(/data-rate-kind="no_evidence"/g)?.length, 3);
});

test("a stale rate is labelled stale and keeps its capture time", () => {
  const corridor = corridorWith([ALPHA]);
  const html = render(corridor, ratesOk([observation("alpha-fx", "5.20", "2026-12-20T08:00:00.000Z", "stale")]));
  const row = rowOf(html, "alpha-fx");
  assert.match(row, /data-freshness="stale"/);
  assert.match(row, /Stale/);
  assert.match(row, /dateTime="2026-12-20T08:00:00.000Z"/);
});

test("the latest observation per anchor is used", () => {
  const rows = buildAnchorComparisonRows(
    [ALPHA],
    ratesOk([
      observation("alpha-fx", "5.00", "2026-12-22T10:00:00.000Z"),
      observation("alpha-fx", "5.40", "2026-12-22T11:00:00.000Z"),
      observation("unreviewed", "9.99", "2026-12-22T11:00:00.000Z"),
    ]),
  );
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0]!.rate, {
    kind: "observed",
    rate: "5.40",
    capturedAt: "2026-12-22T11:00:00.000Z",
    freshness: "fresh",
  });
});

test("a failed rates request keeps every anchor and shows Unavailable, not No evidence", () => {
  const corridor = corridorWith([ZEBRA, ALPHA, MIDDLE]);
  const html = render(corridor, RATES_FAILED);
  assert.equal(html.match(/data-rate-kind="unavailable"/g)?.length, 3);
  assert.doesNotMatch(html, /No evidence/);
  assert.match(html, /data-testid="anchor-comparison-rates-unavailable"/);
  assert.match(rowOf(html, "alpha-fx"), /href="\/anchors\/alpha-fx"/);
});

test("a corridor with no anchors shows an empty state instead of a table", () => {
  const html = render(corridorWith([]), ratesOk([]));
  assert.doesNotMatch(html, /<table/);
  assert.match(html, /No reviewed anchors are associated with this corridor/);
});

test("sync status is labelled as the last recorded result, not live uptime", () => {
  const html = render(corridorWith([ALPHA]), ratesOk([]));
  assert.match(html, /Last recorded sync status/);
  assert.match(html, /not live uptime/);
});

test("the table is a labelled, keyboard-focusable scroll region with row headers", () => {
  const html = render(corridorWith([ALPHA, ZEBRA]), ratesOk([]));
  assert.match(html, /role="region"[^>]*aria-labelledby="anchor-comparison-heading"/);
  assert.match(html, /tabindex="0"/);
  assert.match(html, /overflow-x-auto/);
  assert.equal(html.match(/<th scope="col"/g)?.length, 5);
  assert.equal(html.match(/<th scope="row"/g)?.length, 2);
});

test("the corridor page renders the comparison with one main landmark and unique ids", () => {
  const corridor = corridorWith([ZEBRA, ALPHA]);
  const history: RateHistoryApiResult = {
    status: 500,
    body: { error: { code: "internal_error", message: "Unable to read rate history." } },
  };
  for (const ratesResult of [ratesOk([]), RATES_FAILED]) {
    const html = renderToStaticMarkup(
      withTestAppRouter(React.createElement(CorridorDetailView, { corridor, ratesResult, historyResult: history })),
    );
    assert.match(html, /data-testid="corridor-anchor-comparison"/);
    assert.equal(html.match(/<main\b/g)?.length, 1);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length, `duplicate ids: ${ids.join(", ")}`);
  }
});
