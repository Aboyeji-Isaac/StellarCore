import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  formatRecentChecksSummary,
  RecentAnchorChecksSection,
} from "@/components/anchors/RecentAnchorChecksSection";
import type { AnchorCheckRecord } from "@/types/anchorCheck";

const anchorPageSource = readFileSync(
  new URL("../../../app/anchors/[slug]/page.tsx", import.meta.url),
  "utf8",
);

function visibleText(html: string): string {
  return html.replace(/<[^>]+>/g, " ");
}

function makeCheck(
  index: number,
  overrides: Partial<AnchorCheckRecord> = {},
): AnchorCheckRecord {
  const checkedAt = new Date(
    Date.UTC(2026, 11, 18, 1, 0, 0) - index * 86_400_000,
  ).toISOString();
  return Object.freeze({
    id: `check-${index}`,
    anchorSlug: "moneygram",
    checkedAt,
    outcome: "SUCCEEDED",
    failureCode: null,
    durationMs: 120 + index,
    ...overrides,
  });
}

test("no history renders an explicit empty state with stellar.toml wording and no percentages", () => {
  const html = renderToStaticMarkup(
    React.createElement(RecentAnchorChecksSection, {
      result: { status: "ok", checks: [] },
    }),
  );

  assert.match(html, /Recent checks/);
  assert.match(html, /No checks have been recorded for this anchor yet\./);
  assert.match(
    html,
    /These are checks of the public[\s\S]*stellar\.toml[\s\S]*file, not proof of uptime or successful payments\./,
  );
  assert.doesNotMatch(visibleText(html), /0%|100%|%/);
});

test("fewer than 30 results renders exact plain count, newest first, with failure codes and durations", () => {
  const checks: AnchorCheckRecord[] = [
    makeCheck(0, { outcome: "SUCCEEDED", durationMs: 95 }),
    makeCheck(1, { outcome: "FAILED", failureCode: "TIMEOUT", durationMs: 10002 }),
    makeCheck(2, { outcome: "SUCCEEDED", durationMs: 110 }),
    makeCheck(3, { outcome: "FAILED", failureCode: "HTTP_FAILURE", durationMs: 240 }),
    makeCheck(4, { outcome: "SUCCEEDED", durationMs: 105 }),
  ];

  const html = renderToStaticMarkup(
    React.createElement(RecentAnchorChecksSection, {
      result: { status: "ok", checks },
    }),
  );

  assert.match(html, /3 of the last 5 checks succeeded/);
  assert.match(html, /Showing the last 5 results, newest first\./);
  assert.match(html, /TIMEOUT/);
  assert.match(html, /HTTP_FAILURE/);
  assert.match(html, /95 ms/);
  assert.match(html, /10002 ms/);
  assert.doesNotMatch(visibleText(html), /%/);

  // Newest timestamp appears before oldest timestamp.
  const newestIndex = html.indexOf("2026-12-18 01:00:00 UTC");
  const oldestIndex = html.indexOf("2026-12-14 01:00:00 UTC");
  assert.ok(newestIndex > -1 && oldestIndex > newestIndex);

  // Single-check grammar stays natural.
  assert.equal(
    formatRecentChecksSummary([makeCheck(0)]),
    "1 of the last 1 check succeeded",
  );
});

test("30 results renders the plain count format like '28 of the last 30 checks succeeded'", () => {
  const checks: AnchorCheckRecord[] = Array.from({ length: 30 }, (_, index) =>
    index === 2
      ? makeCheck(index, { outcome: "FAILED", failureCode: "INVALID_TOML", durationMs: 180 })
      : index === 7
        ? makeCheck(index, { outcome: "FAILED", failureCode: "NETWORK_FAILURE", durationMs: 310 })
        : makeCheck(index, { outcome: "SUCCEEDED", durationMs: 100 + index }),
  );

  const html = renderToStaticMarkup(
    React.createElement(RecentAnchorChecksSection, {
      result: { status: "ok", checks },
    }),
  );

  assert.match(html, /28 of the last 30 checks succeeded/);
  assert.match(html, /Showing the last 30 results, newest first\./);
  assert.match(html, /INVALID_TOML/);
  assert.match(html, /NETWORK_FAILURE/);
  assert.doesNotMatch(visibleText(html), /%/);
});

test("policy-blocked checks are shown as Not attempted rather than anchor failures", () => {
  const checks: AnchorCheckRecord[] = [
    makeCheck(0, {
      outcome: "NOT_ATTEMPTED",
      failureCode: "EGRESS_POLICY",
      durationMs: 2,
    }),
    makeCheck(1, { outcome: "SUCCEEDED", durationMs: 112 }),
  ];

  const html = renderToStaticMarkup(
    React.createElement(RecentAnchorChecksSection, {
      result: { status: "ok", checks },
    }),
  );

  assert.match(
    html,
    /1 of the last 2 checks succeeded \(1 not attempted due to network policy\)/,
  );
  assert.match(html, /Not attempted/);
  assert.match(html, /Blocked by network policy/);
  assert.match(html, /EGRESS_POLICY/);
  assert.doesNotMatch(html, />Failed</);
  assert.doesNotMatch(visibleText(html), /%/);
});

test("read error renders a safe fallback state without role=alert", () => {
  const html = renderToStaticMarkup(
    React.createElement(RecentAnchorChecksSection, {
      result: { status: "error" },
    }),
  );

  assert.match(html, /data-recent-checks-state="error"/);
  assert.match(html, /Unable to load recent checks\./);
  assert.doesNotMatch(html, /role="alert"/);
});

test("anchor detail page loads and renders RecentAnchorChecksSection", () => {
  assert.match(
    anchorPageSource,
    /import \{ getRecentAnchorChecks \} from "@\/lib\/stellar\/anchorCheckRepository"/,
  );
  assert.match(
    anchorPageSource,
    /import \{ RecentAnchorChecksSection \} from "@\/components\/anchors\/RecentAnchorChecksSection"/,
  );
  assert.match(
    anchorPageSource,
    /const recentChecksResult = await getRecentAnchorChecks\(slug\);/,
  );
  assert.match(
    anchorPageSource,
    /<RecentAnchorChecksSection result=\{recentChecksResult\} \/>/,
  );
});
