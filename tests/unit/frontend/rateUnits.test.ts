import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CorridorRateEvidence } from "@/components/corridors/CorridorRateEvidence";
import { CorridorRateHistoryChart } from "@/components/corridors/CorridorRateHistoryChart";
import { RatePanelView } from "@/components/dashboard/RatePanelView";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import {
  addDecimals,
  compareDecimals,
  multiplyDecimals,
  parseDatabaseDecimal,
} from "@/lib/rates/decimal";
import { rateUnit, rateWithUnit } from "@/lib/rates/rateUnit";
import type { PublicRateHistoryResponse } from "@/types/api/rateHistory";
import type { PublicRatesResponse, RatesApiResult } from "@/types/api/rates";
import {
  exposeReactForClassicJsx,
  fixtureAsApiResult,
  withTestAppRouter,
} from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const UNIT = "USDC per 1 BRL";

function ratesBody(fixture: string): PublicRatesResponse {
  const result = fixtureAsApiResult<RatesApiResult>(fixture);
  assert.equal(result.status, 200);
  return result.body as PublicRatesResponse;
}

const HEALTHY = ratesBody("rates.healthy.success");
const INSUFFICIENT = ratesBody("rates.insufficient.success");

/** Rendered text as a reader meets it: tags removed, spacing collapsed. */
function text(markup: string): string {
  return markup.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "|").replace(/\s+/g, " ");
}

function withoutTags(markup: string): string {
  return markup.replace(/<!-- -->/g, "").replace(/<\/?span[^>]*>/g, "");
}

const VIEWS = {
  dashboard: (body: PublicRatesResponse) =>
    renderToStaticMarkup(
      withTestAppRouter(createElement(RatePanelView, { result: { status: 200, body } })),
    ),
  corridor: (body: PublicRatesResponse) =>
    renderToStaticMarkup(createElement(CorridorRateEvidence, { rates: body })),
};

function renderChart(medianRate: string | null): string {
  const history: PublicRateHistoryResponse = {
    corridor: HEALTHY.corridor,
    evaluatedAt: HEALTHY.evaluatedAt,
    windowDays: 30,
    points: [
      {
        timestamp: "2026-08-28T11:00:00.000Z",
        medianRate,
        state: medianRate === null ? "insufficient_fresh_sources" : "healthy",
        sourceCount: 2,
        freshSourceCount: medianRate === null ? 1 : 2,
        observations: HEALTHY.observations.map(
          ({ anchor, rate, sourceAmount, destinationAmount, fee, capturedAt }) => ({
            anchor, rate, sourceAmount, destinationAmount, fee, capturedAt,
          }),
        ),
      },
    ],
  };
  return renderToStaticMarkup(
    createElement(CorridorRateHistoryChart, {
      corridorSlug: history.corridor.slug,
      initialHistory: history,
    }),
  ).replace(/<!-- -->/g, "");
}

test("every registered corridor is labelled as source asset per one destination asset", () => {
  const labels = Object.fromEntries(
    CORRIDOR_REGISTRY.map((corridor) => [
      corridor.slug,
      rateUnit({ sourceAsset: corridor.assetCodeFrom, destinationAsset: corridor.assetCodeTo }),
    ]),
  );
  assert.deepEqual(labels, {
    "usdc-us-usd-us": "USDC per 1 USD",
    "ngnt-ng-ngn-ng": "NGNT per 1 NGN",
    "usdc-us-brl-br": "USDC per 1 BRL",
    "ngnc-ng-ngn-ng": "NGNC per 1 NGN",
    "dzt-dz-dzd-dz": "DZT per 1 DZD",
  });
});

test("the recorded digits are kept exactly as stored", () => {
  assert.equal(
    rateWithUnit("0.180000000000000000", HEALTHY.corridor),
    "0.180000000000000000 USDC per 1 BRL",
  );
});

for (const [view, render] of Object.entries(VIEWS)) {
  test(`${view}: the median and every observed rate carry the unit in the same element`, () => {
    const markup = withoutTags(render(HEALTHY));
    assert.match(markup, new RegExp(`<dd[^>]*>${HEALTHY.medianRate} ${UNIT}</dd>`));
    for (const { rate } of HEALTHY.observations) {
      assert.match(markup, new RegExp(`<td[^>]*>${rate} ${UNIT}</td>`));
    }
  });

  test(`${view}: a missing median is unavailable, without a unit`, () => {
    const markup = withoutTags(render(INSUFFICIENT));
    assert.match(markup, /<dd[^>]*>Median unavailable<\/dd>/);
    for (const { rate } of INSUFFICIENT.observations) {
      assert.match(markup, new RegExp(`${rate} ${UNIT}`));
    }
  });
}

test("chart: the axis, the image name and each point state the unit", () => {
  const markup = renderChart("0.18");
  assert.match(text(markup), new RegExp(`Vertical axis: median rate in ${UNIT}`));
  assert.match(markup, new RegExp(`<svg aria-label="[^"]*, in ${UNIT}"`));
  assert.match(markup, new RegExp(`<circle[^>]*aria-label="Snapshot on [^"]*: median rate 0\\.18 ${UNIT}"`));
});

test("chart: a missing median stays unpublished and its observed rates carry the unit", () => {
  const markup = renderChart(null);
  assert.match(markup, /Median: Not published/);
  assert.doesNotMatch(markup, /<svg/);
  for (const { anchor, rate } of HEALTHY.observations) {
    assert.ok(markup.includes(`${anchor.name} (${rate} ${UNIT})`));
  }
});

test("sample rates in the contract fixtures follow the SEP-38 direction", () => {
  for (const { rate, sourceAmount, destinationAmount, fee } of [
    ...HEALTHY.observations,
    ...INSUFFICIENT.observations,
  ]) {
    // sell_amount = price * (buy_amount + fee), with the fee in the bought asset.
    const expected = multiplyDecimals(
      parseDatabaseDecimal(rate),
      addDecimals(parseDatabaseDecimal(destinationAmount), parseDatabaseDecimal(fee)),
    );
    assert.equal(compareDecimals(parseDatabaseDecimal(sourceAmount), expected), 0);
  }
});
