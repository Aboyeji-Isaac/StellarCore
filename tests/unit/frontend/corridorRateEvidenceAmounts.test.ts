import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import { CorridorRateEvidence } from "@/components/corridors/CorridorRateEvidence";
import type {
  PublicRateObservation,
  PublicRatesResponse,
} from "@/types/api/rates";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

function observation(
  slug: string,
  name: string,
  overrides: Partial<PublicRateObservation> = {},
): PublicRateObservation {
  return {
    anchor: { slug, name },
    rate: "5.25",
    sourceAmount: "100.00",
    destinationAmount: "525.00",
    fee: "1.50",
    capturedAt: "2026-11-20T12:00:00.000Z",
    freshness: { state: "fresh", ageMs: 1000 },
    eligibleForMedian: true,
    ...overrides,
  };
}

function rates(observations: readonly PublicRateObservation[]): PublicRatesResponse {
  return {
    corridor: {
      slug: "usdc-us-brl-br",
      sourceAsset: "USDC",
      sourceCountry: "US",
      destinationAsset: "BRL",
      destinationCountry: "BR",
    },
    evaluatedAt: "2026-11-20T12:00:05.000Z",
    state: "healthy",
    medianRate: "5.25",
    sourceCount: observations.length,
    freshSourceCount: observations.length,
    reviewedCandidateConfiguration: { candidateCount: 2, uniqueAnchorCount: 2 },
    medianRequirement: { minimumFreshIndependentSources: 2 },
    observations,
  };
}

function render(value: PublicRatesResponse): string {
  return renderToStaticMarkup(createElement(CorridorRateEvidence, { rates: value }));
}

const COMPARABILITY_NOTE =
  /Rates were recorded for different source amounts, so they are not directly comparable\./;

test("one rate shows its exact source amount, destination amount and fee, each with its currency", () => {
  const html = render(rates([
    observation("anchor-one", "Anchor One", {
      sourceAmount: "100.000000000000000001",
      destinationAmount: "525.123456789012345678",
      fee: "1.2300",
    }),
  ]));

  assert.match(html, /<th scope="col"[^>]*>Source amount \(USDC\)<\/th>/);
  assert.match(html, /<th scope="col"[^>]*>Destination amount \(BRL\)<\/th>/);
  assert.match(html, /<th scope="col"[^>]*>Fee \(BRL, destination currency\)<\/th>/);
  // Stored digits are kept exactly, including trailing zeros and precision
  // beyond what a float could represent.
  assert.match(html, />100\.000000000000000001 USDC<\/td>/);
  assert.match(html, />525\.123456789012345678 BRL<\/td>/);
  assert.match(html, />1\.2300 BRL<\/td>/);
  assert.doesNotMatch(html, COMPARABILITY_NOTE);
  // Nothing is derived from the recorded amounts.
  assert.doesNotMatch(html, /total cost|saving|recommend/i);
});

test("several rates recorded for the same source amount show no comparability note", () => {
  const html = render(rates([
    observation("anchor-one", "Anchor One"),
    observation("anchor-two", "Anchor Two", { destinationAmount: "526.00", fee: "2.00" }),
    observation("anchor-three", "Anchor Three", { destinationAmount: "524.00", fee: "0.75" }),
  ]));

  assert.equal(html.match(/>100\.00 USDC<\/td>/g)?.length ?? 0, 3);
  assert.match(html, />525\.00 BRL<\/td>/);
  assert.match(html, />526\.00 BRL<\/td>/);
  assert.match(html, />524\.00 BRL<\/td>/);
  assert.match(html, />1\.50 BRL<\/td>/);
  assert.match(html, />2\.00 BRL<\/td>/);
  assert.match(html, />0\.75 BRL<\/td>/);
  assert.doesNotMatch(html, COMPARABILITY_NOTE);
});

test("the same source amount recorded with different trailing zeros is still the same amount", () => {
  const html = render(rates([
    observation("anchor-one", "Anchor One", { sourceAmount: "100" }),
    observation("anchor-two", "Anchor Two", { sourceAmount: "100.00" }),
    observation("anchor-three", "Anchor Three", { sourceAmount: "100.0" }),
  ]));

  // Each recorded representation is displayed verbatim...
  assert.match(html, />100 USDC<\/td>/);
  assert.match(html, />100\.00 USDC<\/td>/);
  assert.match(html, />100\.0 USDC<\/td>/);
  // ...but they are one amount, so no comparability note is shown.
  assert.doesNotMatch(html, COMPARABILITY_NOTE);
});

test("rates recorded for different source amounts carry a not-directly-comparable note", () => {
  const html = render(rates([
    observation("anchor-one", "Anchor One", { sourceAmount: "100.00" }),
    observation("anchor-two", "Anchor Two", {
      sourceAmount: "250.00",
      destinationAmount: "1312.50",
      fee: "3.00",
    }),
  ]));

  assert.match(html, COMPARABILITY_NOTE);
  assert.match(html, />100\.00 USDC<\/td>/);
  assert.match(html, />250\.00 USDC<\/td>/);
  assert.match(html, />1312\.50 BRL<\/td>/);
  assert.match(html, />3\.00 BRL<\/td>/);
  assert.doesNotMatch(html, /total cost|saving|recommend/i);
});

test("source amounts that differ only beyond float precision still count as different", () => {
  const html = render(rates([
    observation("anchor-one", "Anchor One", { sourceAmount: "100.000000000000000001" }),
    observation("anchor-two", "Anchor Two", { sourceAmount: "100.000000000000000002" }),
  ]));

  assert.match(html, COMPARABILITY_NOTE);
  assert.match(html, />100\.000000000000000001 USDC<\/td>/);
  assert.match(html, />100\.000000000000000002 USDC<\/td>/);
});

test("a zero fee is shown as zero in the destination currency, not as missing", () => {
  const html = render(rates([
    observation("anchor-one", "Anchor One", { fee: "0" }),
    observation("anchor-two", "Anchor Two", { fee: "0.00" }),
  ]));

  assert.match(html, />0 BRL<\/td>/);
  assert.match(html, />0\.00 BRL<\/td>/);
  assert.doesNotMatch(html, /fee[^<]*(unavailable|missing|—|-)/i);
});

test("no rates keep the empty state with no table, amount columns or comparability note", () => {
  const html = render(rates([]));

  assert.match(html, /No rate observations are currently persisted for this corridor\./);
  assert.doesNotMatch(html, /<table/);
  assert.doesNotMatch(html, /Source amount|Destination amount|destination currency/);
  assert.doesNotMatch(html, COMPARABILITY_NOTE);
});

test("the wider table stays keyboard-focusable and scrolls inside its own region", () => {
  const html = render(rates([
    observation("anchor-one", "Anchor One", { sourceAmount: "100.00" }),
    observation("anchor-two", "Anchor Two", { sourceAmount: "250.00" }),
  ]));

  assert.match(html, /role="region" aria-label="Persisted rate observations"/);
  assert.match(html, /aria-describedby="rate-observations-scroll-hint"/);
  assert.match(html, /id="rate-observations-scroll-hint"/);
  assert.match(html, /tabindex="0"/);
  assert.match(html, /overflow-x-auto/);
  assert.match(html, /max-w-full/);
  assert.match(html, /min-w-\[960px\]/);
  assert.match(html, /focus-visible:outline-\[var\(--accent\)\]/);
});
