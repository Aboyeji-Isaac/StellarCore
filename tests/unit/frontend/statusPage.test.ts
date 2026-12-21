import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { PublicCorridor, CorridorsApiResult } from "@/types/api/corridors";
import type { RatesApiResult } from "@/types/api/rates";
import type { ReputationApiListResult } from "@/types/api/reputation";
import type { StaleEvidenceMetadata } from "@/types/api/staleEvidence";
import type {
  AnchorSyncStatusResult,
  DataStatusReport,
} from "@/lib/status/dataStatus";
import { formatStatusAge, loadDataStatus } from "@/lib/status/dataStatus";
import { StatusView } from "@/app/status/StatusView";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const NOW = new Date("2026-12-20T12:00:00.000Z");

const CORRIDOR: PublicCorridor = {
  slug: "usdc-us-brl-br",
  sourceAsset: "USDC",
  sourceCountry: "US",
  destinationAsset: "BRL",
  destinationCountry: "BR",
  anchorCount: 1,
};

function corridorsResult(): CorridorsApiResult {
  return { status: 200, body: { corridors: [CORRIDOR], count: 1 } };
}

function ratesResult(
  capturedAt: string | null,
  degraded?: StaleEvidenceMetadata,
): RatesApiResult {
  return {
    status: 200,
    ...(degraded ? { degraded } : {}),
    body: {
      ...(degraded ? { degraded } : {}),
      corridor: {
        slug: CORRIDOR.slug,
        sourceAsset: CORRIDOR.sourceAsset,
        sourceCountry: CORRIDOR.sourceCountry,
        destinationAsset: CORRIDOR.destinationAsset,
        destinationCountry: CORRIDOR.destinationCountry,
      },
      evaluatedAt: NOW.toISOString(),
      state: capturedAt ? "healthy" : "insufficient_fresh_sources",
      medianRate: capturedAt ? "5" : null,
      sourceCount: capturedAt ? 1 : 0,
      freshSourceCount: capturedAt ? 1 : 0,
      reviewedCandidateConfiguration: { candidateCount: 1, uniqueAnchorCount: 1 },
      medianRequirement: { minimumFreshIndependentSources: 2 },
      observations: capturedAt
        ? [
            {
              anchor: { slug: "anchor-a", name: "Anchor A" },
              rate: "5",
              sourceAmount: "1",
              destinationAmount: "5",
              fee: "0",
              capturedAt,
              freshness: { state: "fresh", ageMs: 0 },
              eligibleForMedian: true,
            },
          ]
        : [],
    },
  };
}

function reputationResult(computedAt: string | null): ReputationApiListResult {
  return {
    status: 200,
    body: {
      count: 1,
      reputation: [
        {
          anchor: { slug: "anchor-a", name: "Anchor A" },
          state: computedAt ? "established" : "not_evaluated",
          score: computedAt ? 90 : null,
          scoreBand: computedAt ? "amber" : null,
          evidence: computedAt ? { outcomeCount: 30 } : null,
          metrics: null,
          computedAt,
        },
      ],
    },
  };
}

function anchorsResult(updatedAt: string | null): AnchorSyncStatusResult {
  return { status: 200, body: { updatedAt } };
}

function baseDeps(overrides: Partial<Parameters<typeof loadDataStatus>[0]> = {}) {
  return {
    now: () => NOW,
    getCorridors: async () => corridorsResult(),
    getRates: async () => ratesResult("2026-12-20T11:00:00.000Z"),
    getReputation: async () => reputationResult("2026-12-20T10:00:00.000Z"),
    getAnchorSync: async () => anchorsResult("2026-12-15T12:00:00.000Z"),
    ...overrides,
  };
}

function render(report: DataStatusReport): string {
  return renderToStaticMarkup(createElement(StatusView, { report })).replaceAll("<!-- -->", "");
}

function section(report: DataStatusReport, key: "rates" | "reputation" | "anchors") {
  const found = report.sections.find((item) => item.key === key);
  assert.ok(found, `missing section ${key}`);
  return found;
}

test("current data shows exact UTC times, ages and schedule explanations", async () => {
  const report = await loadDataStatus(baseDeps());
  const rates = section(report, "rates");
  assert.equal(rates.loadFailed, false);
  assert.equal(rates.entries[0]?.recordedAt, "2026-12-20T11:00:00.000Z");
  assert.equal(rates.entries[0]?.ageMs, 60 * 60 * 1_000);
  assert.equal(rates.entries[0]?.overdue, false);
  assert.match(rates.schedule, /daily at 00:00 UTC/);
  const anchors = section(report, "anchors");
  assert.equal(anchors.entries[0]?.overdue, false, "manual anchor syncs have no expected time");
  assert.match(anchors.schedule, /started by hand/);
  assert.match(anchors.schedule, /No update schedule/);
  const html = render(report);
  assert.match(html, /This page describes StellarCore&#x27;s own recorded data, not whether an anchor is working/);
  assert.match(html, /2026-12-20 11:00:00 UTC/);
  assert.match(html, /1 hour old/);
  assert.match(html, /Within schedule/);
  assert.match(html, /No schedule/);
});

test("overdue data is marked with text as well as styling", async () => {
  const report = await loadDataStatus(
    baseDeps({
      getRates: async () => ratesResult("2026-12-18T12:00:00.000Z"),
      getReputation: async () => reputationResult("2026-12-19T11:00:00.000Z"),
    }),
  );
  const ratesEntry = section(report, "rates").entries[0]!;
  const reputationEntry = section(report, "reputation").entries[0]!;
  assert.equal(ratesEntry.overdue, true);
  assert.equal(reputationEntry.overdue, true);
  assert.equal(formatStatusAge(ratesEntry.ageMs), "2 days old");
  assert.equal(formatStatusAge(reputationEntry.ageMs), "1 day 1 hour old");
  const html = render(report);
  assert.match(html, /Overdue/);
  assert.match(html, /older than the expected update interval/);
});

test("never-recorded data says so instead of showing zero or up to date", async () => {
  const report = await loadDataStatus(
    baseDeps({
      getRates: async () => ratesResult(null),
      getReputation: async () => reputationResult(null),
      getAnchorSync: async () => anchorsResult(null),
    }),
  );
  for (const item of report.sections) {
    assert.equal(item.entries[0]?.recordedAt, null);
    assert.equal(item.entries[0]?.loadFailed, false);
    assert.equal(item.entries[0]?.ageMs, null);
  }
  const html = render(report);
  assert.match(html, /Never recorded/);
  assert.match(html, /not shown as zero or as up to date/);
  assert.doesNotMatch(html, /0 seconds old|Within schedule/);
});

test("one failed type still shows the other types and hides internal messages", async () => {
  const report = await loadDataStatus(
    baseDeps({
      getReputation: async () => ({
        status: 500,
        body: { error: { code: "internal_error", message: "secret internal detail" } },
      }),
    }),
  );
  assert.equal(section(report, "reputation").loadFailed, true);
  assert.equal(section(report, "rates").loadFailed, false);
  assert.equal(section(report, "anchors").loadFailed, false);
  const html = render(report);
  assert.match(html, /data-testid="status-reputation-load-failed"/);
  assert.match(html, /data-testid="status-entry-usdc-us-brl-br"/);
  assert.match(html, /data-testid="status-entry-anchors"/);
  assert.doesNotMatch(html, /secret internal detail/);
});

test("all failed types each show a bounded read-failure state", async () => {
  const report = await loadDataStatus({
    now: () => NOW,
    getCorridors: async () => {
      throw new Error("database connection string leaked");
    },
    getReputation: async () => {
      throw new Error("database connection string leaked");
    },
    getAnchorSync: async () => {
      throw new Error("database connection string leaked");
    },
  });
  assert.equal(report.sections.every((item) => item.loadFailed), true);
  const html = render(report);
  assert.equal(html.match(/data-testid="status-(rates|reputation|anchors)-load-failed"/g)?.length, 3);
  assert.doesNotMatch(html, /database connection string leaked/);
  assert.doesNotMatch(html, /Never recorded/);
});

test("a saved older copy is shown clearly with stale-fallback metadata", async () => {
  const stale: StaleEvidenceMetadata = {
    state: "stale",
    generatedAt: "2026-12-20T11:30:00.000Z",
    expiresAt: "2026-12-20T11:35:00.000Z",
    sourceTimes: ["2026-12-20T11:00:00.000Z"],
    snapshotAgeMs: 120_000,
  };
  const report = await loadDataStatus(
    baseDeps({ getRates: async () => ratesResult("2026-12-20T11:00:00.000Z", stale) }),
  );
  assert.deepEqual(section(report, "rates").entries[0]?.stale, stale);
  const html = render(report);
  assert.match(html, /data-testid="stale-evidence-notice"/);
  assert.match(html, /Stale fallback/);
  assert.match(html, /last-known-good snapshot/);
});

test("status page reads only stored data and makes no request to any anchor", () => {
  const page = readFileSync(new URL("../../../app/status/page.tsx", import.meta.url), "utf8");
  const view = readFileSync(new URL("../../../app/status/StatusView.tsx", import.meta.url), "utf8");
  const loader = readFileSync(
    new URL("../../../lib/status/dataStatus.ts", import.meta.url),
    "utf8",
  );
  assert.match(page, /loadDataStatus\(\)/);
  assert.match(page, /StatusView/);
  for (const source of [page, view, loader]) {
    assert.doesNotMatch(source, /\bfetch\(|stellar\.toml|axios|https?:\/\//);
  }
});
