import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RateHistoryCoverageClient } from "@/app/insights/rate-history-coverage/RateHistoryCoverageClient";
import { RateHistoryCoverageView } from "@/app/insights/rate-history-coverage/RateHistoryCoverageView";
import {
  buildRateHistoryPath,
  DEFAULT_WINDOW,
  isSafeCorridorSlug as isSafeHistorySlug,
  SUPPORTED_WINDOWS,
} from "@/app/insights/rate-history-coverage/coverage";
import { CoverageClient } from "@/app/insights/rate-source-coverage/CoverageClient";
import { CoverageView } from "@/app/insights/rate-source-coverage/CoverageView";
import {
  buildRatesPath,
  isSafeCorridorSlug as isSafeSourceSlug,
} from "@/app/insights/rate-source-coverage/coverage";
import {
  buildInsightUrl,
  parseCorridorQuerySelection,
  parseDaysQuerySelection,
  readInsightSearchParams,
  SequencedRequestController,
} from "@/lib/rates/insightCoverageUrl";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

function read(relativePath: string): string {
  return readFileSync(new URL(`../../../${relativePath}`, import.meta.url), "utf8");
}

const historyPageSource = read("app/insights/rate-history-coverage/page.tsx");
const historyClientSource = read("app/insights/rate-history-coverage/RateHistoryCoverageClient.tsx");
const sourcePageSource = read("app/insights/rate-source-coverage/page.tsx");
const sourceClientSource = read("app/insights/rate-source-coverage/CoverageClient.tsx");

test("valid links parse corridor and days query parameters and build canonical addresses", () => {
  const historyParams = readInsightSearchParams("?corridor=ngnt-ng-ngn-ng&days=7");
  assert.equal(historyParams.corridor, "ngnt-ng-ngn-ng");
  assert.equal(historyParams.days, "7");

  assert.deepEqual(
    parseCorridorQuerySelection(historyParams.corridor, isSafeHistorySlug, ["usdc-us-brl-br", "ngnt-ng-ngn-ng"]),
    { kind: "candidate", slug: "ngnt-ng-ngn-ng" },
  );
  assert.deepEqual(
    parseDaysQuerySelection(historyParams.days, SUPPORTED_WINDOWS, DEFAULT_WINDOW),
    { kind: "valid", days: 7, explicit: true },
  );

  // Absent days defaults to 30
  assert.deepEqual(
    parseDaysQuerySelection(undefined, SUPPORTED_WINDOWS, DEFAULT_WINDOW),
    { kind: "valid", days: 30, explicit: false },
  );

  assert.equal(
    buildInsightUrl("/insights/rate-history-coverage", "", { corridor: "ngnt-ng-ngn-ng", days: 7 }),
    "/insights/rate-history-coverage?corridor=ngnt-ng-ngn-ng&days=7",
  );
  assert.equal(
    buildInsightUrl("/insights/rate-source-coverage", "", { corridor: "usdc-us-brl-br" }),
    "/insights/rate-source-coverage?corridor=usdc-us-brl-br",
  );

  const historyHtml = renderToStaticMarkup(
    React.createElement(RateHistoryCoverageClient, {
      initialCorridorParam: "ngnt-ng-ngn-ng",
      initialDaysParam: "90",
    }),
  );
  assert.match(historyHtml, /aria-pressed="true"[^>]*>90 days</);
  assert.doesNotMatch(historyHtml, /Invalid selection/);

  assert.match(historyPageSource, /initialCorridorParam=\{params\.corridor\}/);
  assert.match(historyPageSource, /initialDaysParam=\{params\.days\}/);
  assert.match(sourcePageSource, /initialCorridorParam=\{params\.corridor\}/);
});

test("invalid or unknown corridor values show a clear message and are not sent to the API", () => {
  const options = [{ slug: "usdc-us-brl-br", label: "USDC (US) → BRL (BR)" }];

  for (const badCorridor of ["../secret", "BAD_SLUG", "usdc-us-brl-br&x=1", ["a", "b"]]) {
    const selection = parseCorridorQuerySelection(badCorridor, isSafeSourceSlug, ["usdc-us-brl-br"]);
    assert.equal(selection.kind, "invalid");
    if (selection.kind === "invalid") {
      assert.match(selection.message, /Invalid corridor|Multiple corridor/);
    }
    if (typeof badCorridor === "string") {
      assert.equal(buildRatesPath(badCorridor, options), null);
      assert.equal(buildRateHistoryPath(badCorridor, 30, options), null);
    }
  }

  const unknown = parseCorridorQuerySelection("unknown-corridor", isSafeSourceSlug, ["usdc-us-brl-br"]);
  assert.equal(unknown.kind, "invalid");
  if (unknown.kind === "invalid") {
    assert.match(unknown.message, /Unknown corridor "unknown-corridor"/);
  }
  assert.equal(buildRatesPath("unknown-corridor", options), null);
  assert.equal(buildRateHistoryPath("unknown-corridor", 30, options), null);

  const historyInvalidHtml = renderToStaticMarkup(
    React.createElement(RateHistoryCoverageClient, {
      initialCorridorParam: "../secret",
      initialDaysParam: "30",
    }),
  );
  assert.match(historyInvalidHtml, /data-evidence-state="invalid"/);
  assert.match(historyInvalidHtml, /role="alert"/);
  assert.match(historyInvalidHtml, /No API request was sent/);

  const sourceInvalidHtml = renderToStaticMarkup(
    React.createElement(CoverageClient, {
      initialCorridorParam: "../secret",
    }),
  );
  assert.match(sourceInvalidHtml, /data-evidence-state="invalid"/);
  assert.match(sourceInvalidHtml, /role="alert"/);
  assert.match(sourceInvalidHtml, /No API request was sent/);

  const sourceViewHtml = renderToStaticMarkup(
    React.createElement(CoverageView, {
      state: { kind: "invalid", message: 'Unknown corridor "foo-bar" in the address.' },
    }),
  );
  assert.match(sourceViewHtml, /Unknown corridor &quot;foo-bar&quot;/);
});

test("invalid days values show a clear message and never press a window button or call the API", () => {
  for (const badDays of ["0", "-7", "14", "365", "abc", "7d", "30.5", ["7", "30"]]) {
    const parsed = parseDaysQuerySelection(badDays, SUPPORTED_WINDOWS, DEFAULT_WINDOW);
    assert.equal(parsed.kind, "invalid", `expected ${String(badDays)} to be invalid`);
    if (parsed.kind === "invalid") {
      assert.match(parsed.message, /Invalid lookback window|Multiple days values/);
    }
  }

  const html = renderToStaticMarkup(
    React.createElement(RateHistoryCoverageClient, {
      initialCorridorParam: "usdc-us-brl-br",
      initialDaysParam: "14",
    }),
  );
  assert.match(html, /data-evidence-state="invalid"/);
  assert.match(html, /Invalid lookback window &quot;14&quot;/);
  assert.doesNotMatch(html, /aria-pressed="true"/);

  const viewHtml = renderToStaticMarkup(
    React.createElement(RateHistoryCoverageView, {
      state: { kind: "invalid", message: 'Invalid lookback window "14" in the address.' },
    }),
  );
  assert.match(viewHtml, /No API request was sent/);
});

test("browser history updates preserve unrelated params and wire pushState + popstate on both pages", () => {
  const step1 = buildInsightUrl("/insights/rate-history-coverage", "?debug=1", {
    corridor: "usdc-us-brl-br",
    days: 30,
  });
  assert.equal(step1, "/insights/rate-history-coverage?debug=1&corridor=usdc-us-brl-br&days=30");

  const step2 = buildInsightUrl("/insights/rate-history-coverage", "?debug=1&corridor=usdc-us-brl-br&days=30", {
    corridor: "ngnt-ng-ngn-ng",
    days: 7,
  });
  assert.equal(step2, "/insights/rate-history-coverage?debug=1&corridor=ngnt-ng-ngn-ng&days=7");

  const cleared = buildInsightUrl("/insights/rate-source-coverage", "?corridor=usdc-us-brl-br", {
    corridor: null,
  });
  assert.equal(cleared, "/insights/rate-source-coverage");

  for (const source of [historyClientSource, sourceClientSource]) {
    assert.match(source, /window\.history\.pushState/);
    assert.match(source, /window\.addEventListener\("popstate"/);
    assert.doesNotMatch(source, /setInterval|setTimeout|refreshInterval/);
  }
});

test("quick selection changes abort earlier requests and discard superseded responses", () => {
  const tracker = new SequencedRequestController();

  const first = tracker.begin();
  assert.equal(first.signal.aborted, false);
  assert.equal(tracker.isCurrent(first.requestId, first.signal), true);

  const second = tracker.begin();
  assert.equal(first.signal.aborted, true, "second request must abort the first");
  assert.equal(tracker.isCurrent(first.requestId, first.signal), false);
  assert.equal(second.signal.aborted, false);
  assert.equal(tracker.isCurrent(second.requestId, second.signal), true);

  tracker.abortAll();
  assert.equal(second.signal.aborted, true);
  assert.equal(tracker.isCurrent(second.requestId, second.signal), false);

  // Verify both clients guard state updates with sequence checks and slug checks.
  assert.match(historyClientSource, /requestTracker\.current\.isCurrent\(requestId, signal\)/);
  assert.match(historyClientSource, /history\.corridorSlug !== slug \|\|\s*history\.windowDays !== days/);
  assert.match(sourceClientSource, /requestTracker\.current\.isCurrent\(requestId, signal\)/);
  assert.match(sourceClientSource, /rates\.corridorSlug !== slug/);
});
