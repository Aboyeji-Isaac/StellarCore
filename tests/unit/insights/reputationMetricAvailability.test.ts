import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { auditReputationMetricAvailability } from "@/app/insights/reputation-metric-availability/logic";
import { MetricAvailabilityView } from "@/app/insights/reputation-metric-availability/MetricAvailabilityView";
import { serializeReputationList } from "@/lib/api/reputation";
import type { PublicReputation, PublicReputationMetrics } from "@/types/api/reputation";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const NO_VALUES: PublicReputationMetrics = {
  fillRate7d: null,
  fillRate30d: null,
  fillRate90d: null,
  settleP50Ms: null,
  settleP95Ms: null,
  slippageP50: null,
  slippageP95: null,
};

function entry(slug: string, metrics: PublicReputationMetrics | null): PublicReputation {
  return {
    anchor: { slug, name: `Anchor ${slug}` },
    state: metrics ? "insufficient_evidence" : "not_evaluated",
    score: null,
    scoreBand: null,
    evidence: metrics ? { outcomeCount: 0 } : null,
    metrics,
    computedAt: metrics ? "2026-12-01T00:00:00.000Z" : null,
  };
}

const render = (props: Parameters<typeof MetricAvailabilityView>[0]) =>
  renderToStaticMarkup(createElement(MetricAvailabilityView, props));

test("zero counts as present while null and a missing metrics object do not", () => {
  const audit = auditReputationMetricAvailability([
    entry("zero", { ...NO_VALUES, fillRate7d: 0, settleP50Ms: 1200 }),
    entry("null", NO_VALUES),
    entry("none", null),
  ]);

  assert.equal(audit.totalAnchors, 3);
  assert.equal(audit.aggregateCounts.fillRate7d, 1);
  assert.equal(audit.aggregateCounts.settleP50Ms, 1);
  assert.equal(audit.aggregateCounts.settleP95Ms, 0);
  assert.deepEqual(audit.rows[0]?.fields.fillRate7d, { presence: "PRESENT", rawValue: 0 });
  assert.equal(audit.rows[1]?.fields.fillRate7d.presence, "NULL");
  assert.equal(audit.rows[2]?.fields.fillRate7d.presence, "METRICS_OBJECT_UNAVAILABLE");
});

test("the view renders entries in the public response format", () => {
  const html = render({
    response: { reputation: [entry("a", { ...NO_VALUES, settleP95Ms: 0 }), entry("b", null)], count: 2 },
  });

  assert.match(html, /href="\/anchors\/a"/);
  assert.match(html, /Present \(0\)/);
  assert.match(html, /No value/);
  assert.match(html, /Metrics unavailable/);
  assert.match(html, /2026-12-01 00:00:00 UTC/);
  assert.doesNotMatch(html, /metric-availability-(?:stale|error|empty)/);
});

test("empty, failed and stale responses stay distinct", () => {
  const empty = render({ response: serializeReputationList([]) });
  assert.match(empty, /metric-availability-empty/);

  const failed = render({ response: null, error: "Unable to load reputation." });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /read failure/);
  assert.doesNotMatch(failed, /metric-availability-empty/);

  const stale = render({
    response: {
      reputation: [entry("a", NO_VALUES)],
      count: 1,
      degraded: {
        state: "stale",
        generatedAt: "2026-12-02T00:00:00.000Z",
        expiresAt: "2026-12-02T00:05:00.000Z",
        sourceTimes: ["2026-12-01T00:00:00.000Z"],
        snapshotAgeMs: 1_000,
      },
    },
  });
  assert.match(stale, /metric-availability-stale/);
  assert.match(stale, /2026-12-02 00:00:00 UTC/);
});
