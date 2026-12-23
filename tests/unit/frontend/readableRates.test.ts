import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CorridorRateEvidence } from "@/components/corridors/CorridorRateEvidence";
import { CorridorRateHistoryChart } from "@/components/corridors/CorridorRateHistoryChart";
import { RatePanelView } from "@/components/dashboard/RatePanelView";
import { displayRate, RATE_DISPLAY_DIGITS } from "@/lib/rates/formatting";
import { shortRateWithUnit } from "@/lib/rates/rateUnit";
import type { PublicRatesResponse, RatesApiResult } from "@/types/api/rates";
import {
  exposeReactForClassicJsx,
  fixtureAsApiResult,
  withTestAppRouter,
} from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const LONG = "0.18315018315018315";
const LONG_TWIN = "0.18315018315018316";

const fixture = fixtureAsApiResult<RatesApiResult>("rates.healthy.success");
assert.equal(fixture.status, 200);
const HEALTHY = fixture.body as PublicRatesResponse;

const BODY: PublicRatesResponse = {
  ...HEALTHY,
  medianRate: LONG,
  observations: HEALTHY.observations.map((observation, index) => ({
    ...observation,
    rate: index === 0 ? LONG : LONG_TWIN,
  })),
};

const VIEWS = {
  dashboard: (body: PublicRatesResponse) =>
    renderToStaticMarkup(
      withTestAppRouter(createElement(RatePanelView, { result: { status: 200, body } })),
    ),
  corridor: (body: PublicRatesResponse) =>
    renderToStaticMarkup(createElement(CorridorRateEvidence, { rates: body })),
};

test("long decimals are rounded half up to the display digits", () => {
  assert.equal(RATE_DISPLAY_DIGITS, 6);
  assert.deepEqual(displayRate(LONG), { text: "0.18315", rounded: true });
  assert.deepEqual(displayRate("5.4321987654321"), { text: "5.4322", rounded: true });
  assert.deepEqual(displayRate("1.2345650"), { text: "1.23457", rounded: true });
  assert.deepEqual(displayRate("0.99999999"), { text: "1", rounded: true });
});

test("rates that already fit keep their stored digits", () => {
  for (const rate of ["0.18", "5.20", "123.456", "0.180000000000000000", "0", "1500"]) {
    assert.deepEqual(displayRate(rate), { text: rate, rounded: false });
  }
});

test("very small and very large rates keep meaningful digits without an exponent", () => {
  assert.deepEqual(displayRate("0.000000000000000001"), {
    text: "0.000000000000000001",
    rounded: false,
  });
  assert.equal(displayRate("0.000012345678").text, "0.0000123457");
  assert.equal(displayRate("12345678.987654").text, "12345679");
  assert.deepEqual(displayRate("99999999999999999999"), {
    text: "99999999999999999999",
    rounded: false,
  });
});

test("a value that is not a stored decimal is shown as it is", () => {
  for (const rate of ["", "not-a-rate", "1e-7"]) {
    assert.deepEqual(displayRate(rate), { text: rate, rounded: false });
  }
});

test("plain text adds the exact value only when digits were left out", () => {
  assert.equal(shortRateWithUnit("0.18", HEALTHY.corridor), "0.18 USDC per 1 BRL");
  assert.equal(
    shortRateWithUnit(LONG, HEALTHY.corridor),
    `0.18315 USDC per 1 BRL, exactly ${LONG}`,
  );
});

for (const [view, render] of Object.entries(VIEWS)) {
  test(`${view}: rates that round to the same text keep distinct exact values`, () => {
    const markup = render(BODY).replace(/<!-- -->/g, "");
    assert.ok(BODY.observations.length > 1);
    for (const rate of [LONG, LONG_TWIN]) {
      assert.ok(
        markup.includes(
          `<span title="Exact value: ${rate}"><span aria-hidden="true">≈ 0.18315</span>` +
            `<span class="sr-only">${rate}</span></span>`,
        ),
      );
    }
  });

  test(`${view}: a missing median is still unavailable`, () => {
    assert.match(render({ ...BODY, medianRate: null }), /Median unavailable/);
  });
}

test("chart: point labels and observation lists state the exact value", () => {
  const observations = BODY.observations.map(
    ({ anchor, rate, sourceAmount, destinationAmount, fee, capturedAt }) => ({
      anchor, rate, sourceAmount, destinationAmount, fee, capturedAt,
    }),
  );
  const markup = renderToStaticMarkup(
    createElement(CorridorRateHistoryChart, {
      corridorSlug: BODY.corridor.slug,
      initialHistory: {
        corridor: BODY.corridor,
        evaluatedAt: BODY.evaluatedAt,
        windowDays: 30,
        points: [
          { timestamp: "2026-08-28T11:00:00.000Z", medianRate: LONG, state: "healthy", sourceCount: 2, freshSourceCount: 2, observations },
          { timestamp: "2026-08-28T12:00:00.000Z", medianRate: null, state: "insufficient_fresh_sources", sourceCount: 2, freshSourceCount: 1, observations },
        ],
      },
    }),
  ).replace(/<!-- -->/g, "");
  assert.ok(markup.includes(`median rate 0.18315 USDC per 1 BRL, exactly ${LONG}"`));
  assert.ok(markup.includes(`(0.18315 USDC per 1 BRL, exactly ${LONG_TWIN})`));
  assert.match(markup, /Median: Not published/);
});
