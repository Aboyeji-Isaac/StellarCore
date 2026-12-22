import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CorridorRateHistoryChart } from "@/components/corridors/CorridorRateHistoryChart";
import {
  RATE_HISTORY_RESPONSE_BYTE_BUDGET,
  getRateHistoryApiResult,
  serializeBoundedRateHistory,
  serializeRateHistory,
} from "@/lib/api/rateHistory";
import { MAX_STALE_EVIDENCE_BYTES, type StaleEvidenceStore } from "@/lib/api/staleEvidence";
import {
  MAX_RATE_HISTORY_POINTS,
  selectEvenlySpacedSnapshots,
} from "@/lib/rates/rateHistorySampling";
import type { CorridorRateHistory, CorridorRateHistoryPoint } from "@/types/rateHistory";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const NOW = new Date("2026-12-21T12:00:00.000Z");
const FIVE_MINUTES = 5 * 60_000;
const DAY = 86_400_000;

function snapshot(time: number, anchors = 1): CorridorRateHistoryPoint {
  const capturedAt = new Date(time).toISOString();
  const rate = (5 + (time % 997) / 10_000).toFixed(7);
  return Object.freeze({
    timestamp: capturedAt,
    medianRate: anchors >= 3 ? rate : null,
    state: anchors >= 3 ? "healthy" : "insufficient_fresh_sources",
    sourceCount: anchors,
    freshSourceCount: anchors,
    observations: Object.freeze(
      Array.from({ length: anchors }, (_, index) =>
        Object.freeze({
          anchorSlug: `anchor-${index}`,
          anchorName: `Anchor ${index}`,
          rate,
          sourceAmount: "100",
          destinationAmount: "524.0000000",
          fee: "0.5000000",
          capturedAt: new Date(time - index * 1_000).toISOString(),
        }),
      ),
    ),
  });
}

function everyFiveMinutes(days: number, anchors = 1): CorridorRateHistoryPoint[] {
  const start = NOW.getTime() - days * DAY;
  const points: CorridorRateHistoryPoint[] = [];
  for (let time = start + FIVE_MINUTES; time <= NOW.getTime(); time += FIVE_MINUTES) {
    points.push(snapshot(time, anchors));
  }
  return points;
}

function historyOf(points: readonly CorridorRateHistoryPoint[], windowDays = 30): CorridorRateHistory {
  return Object.freeze({
    ok: true,
    corridor: Object.freeze({
      slug: "usdc-us-brl-br",
      sourceAsset: "USDC",
      sourceCountry: "US",
      destinationAsset: "BRL",
      destinationCountry: "BR",
    }),
    evaluatedAt: NOW.toISOString(),
    windowDays,
    points: Object.freeze(points),
  });
}

const timeOf = (point: CorridorRateHistoryPoint) => Date.parse(point.timestamp);

test("fewer snapshots than the limit are returned unchanged", () => {
  const points = everyFiveMinutes(1).slice(0, 10);
  const body = serializeRateHistory(historyOf(points));
  assert.equal(body.points.length, 10);
  assert.equal(body.snapshotCount, 10);
  assert.equal(body.thinned, false);
  assert.equal(body.maxPoints, MAX_RATE_HISTORY_POINTS);
  assert.deepEqual(body.points.map((point) => point.timestamp), points.map((point) => point.timestamp));
});

test("exactly the limit is returned unchanged", () => {
  const points = everyFiveMinutes(30).slice(0, MAX_RATE_HISTORY_POINTS);
  const selection = selectEvenlySpacedSnapshots(points, MAX_RATE_HISTORY_POINTS, timeOf);
  assert.equal(selection.thinned, false);
  assert.equal(selection.items, points);
});

test("many times the limit keeps first and last real snapshots at even intervals", () => {
  const points = everyFiveMinutes(140);
  assert.ok(points.length > MAX_RATE_HISTORY_POINTS * 30);
  const selection = selectEvenlySpacedSnapshots(points, MAX_RATE_HISTORY_POINTS, timeOf);

  assert.equal(selection.thinned, true);
  assert.equal(selection.items.length, MAX_RATE_HISTORY_POINTS);
  assert.equal(selection.items[0], points[0]);
  assert.equal(selection.items.at(-1), points.at(-1));
  // Every item is an original stored snapshot object, in order, never invented.
  const originals = new Set(points);
  let previous = Number.NEGATIVE_INFINITY;
  for (const item of selection.items) {
    assert.ok(originals.has(item));
    assert.ok(timeOf(item) > previous);
    previous = timeOf(item);
  }
  // Spacing stays within one capture interval of the ideal step.
  const ideal = (timeOf(points.at(-1)!) - timeOf(points[0]!)) / (MAX_RATE_HISTORY_POINTS - 1);
  for (let index = 1; index < selection.items.length; index++) {
    const step = timeOf(selection.items[index]!) - timeOf(selection.items[index - 1]!);
    assert.ok(Math.abs(step - ideal) <= FIVE_MINUTES, `step ${step} vs ${ideal}`);
  }
});

test("gaps produce fewer points instead of invented ones", () => {
  const all = everyFiveMinutes(60);
  const cutoff = NOW.getTime() - 50 * DAY;
  const resume = NOW.getTime() - 10 * DAY;
  const gapped = all.filter((point) => timeOf(point) < cutoff || timeOf(point) >= resume);
  const selection = selectEvenlySpacedSnapshots(gapped, MAX_RATE_HISTORY_POINTS, timeOf);

  assert.equal(selection.thinned, true);
  assert.ok(selection.items.length < MAX_RATE_HISTORY_POINTS);
  assert.ok(selection.items.length > MAX_RATE_HISTORY_POINTS / 4);
  assert.equal(selection.items[0], gapped[0]);
  assert.equal(selection.items.at(-1), gapped.at(-1));
  assert.equal(
    selection.items.some((point) => timeOf(point) >= cutoff && timeOf(point) < resume),
    false,
  );
  assert.equal(new Set(selection.items).size, selection.items.length);
});

test("a single snapshot is returned as-is", () => {
  const only = [snapshot(NOW.getTime())];
  const body = serializeRateHistory(historyOf(only));
  assert.equal(body.points.length, 1);
  assert.equal(body.snapshotCount, 1);
  assert.equal(body.thinned, false);
});

test("zero snapshots report an empty, unthinned window", () => {
  const body = serializeRateHistory(historyOf([]));
  assert.equal(body.snapshotCount, 0);
  assert.equal(body.thinned, false);
  assert.deepEqual(body.points, []);
});

test("every allowed window stays within the fallback budget at five-minute capture", () => {
  for (const days of [1, 7, 30, 90, 365]) {
    for (const anchors of [1, 6]) {
      const points = everyFiveMinutes(days, anchors);
      const { body, sourceTimes } = serializeBoundedRateHistory(historyOf(points, days));
      const bytes = Buffer.byteLength(JSON.stringify(body), "utf8");
      assert.ok(bytes <= RATE_HISTORY_RESPONSE_BYTE_BUDGET, `${days}d/${anchors}: ${bytes} bytes`);
      assert.ok(bytes < MAX_STALE_EVIDENCE_BYTES);
      assert.ok(sourceTimes.length <= 2_048);
      assert.ok(body.points.length <= MAX_RATE_HISTORY_POINTS);
      assert.equal(body.snapshotCount, points.length);
      assert.equal(body.thinned, points.length > body.points.length);
      if (points.length > 0) {
        assert.equal(body.points[0]!.timestamp, points[0]!.timestamp);
        assert.equal(body.points.at(-1)!.timestamp, points.at(-1)!.timestamp);
      }
    }
  }
});

test("a 365-day five-minute history is saved as a fallback copy", async () => {
  const writes: Array<{ bytes: number; times: number }> = [];
  const store: StaleEvidenceStore = {
    async read() {
      return null;
    },
    async write(_key, payload, sourceTimes) {
      writes.push({ bytes: Buffer.byteLength(JSON.stringify(payload), "utf8"), times: sourceTimes.length });
    },
  };
  const points = everyFiveMinutes(365, 3);
  const result = await getRateHistoryApiResult("usdc-us-brl-br", "365", {
    now: () => NOW,
    staleEvidenceStore: store,
    readHistory: async () => historyOf(points, 365),
  });

  assert.equal(result.status, 200);
  if (result.status !== 200) return;
  assert.equal(result.body.thinned, true);
  assert.equal(result.body.snapshotCount, points.length);
  assert.equal(writes.length, 1);
  assert.ok(writes[0]!.bytes < MAX_STALE_EVIDENCE_BYTES);
  assert.ok(writes[0]!.times <= 2_048);
});

test("the chart says when it shows a selection and how many snapshots exist", () => {
  const points = everyFiveMinutes(30, 3);
  const { body } = serializeBoundedRateHistory(historyOf(points));
  const markup = renderToStaticMarkup(
    createElement(CorridorRateHistoryChart, { corridorSlug: "usdc-us-brl-br", initialHistory: body }),
  );

  assert.match(markup, /data-testid="rate-history-selection-note"/);
  assert.match(
    markup,
    new RegExp(`Showing a selection: ${body.points.length} of\\s*(<!-- -->)?\\s*${points.length} stored snapshots`),
  );
  assert.match(markup, /nothing is averaged/);
  // Keyboard users pass through at most the returned points.
  const tabStops = markup.match(/tabindex="0"/g)?.length ?? 0;
  assert.ok(tabStops <= MAX_RATE_HISTORY_POINTS, `${tabStops} tab stops`);
});

test("the chart shows no selection note when the full history is returned", () => {
  const body = serializeRateHistory(historyOf(everyFiveMinutes(1, 3).slice(0, 20)));
  const markup = renderToStaticMarkup(
    createElement(CorridorRateHistoryChart, { corridorSlug: "usdc-us-brl-br", initialHistory: body }),
  );
  assert.doesNotMatch(markup, /rate-history-selection-note/);

  const legacy = { ...body, snapshotCount: undefined, thinned: undefined, maxPoints: undefined };
  const legacyMarkup = renderToStaticMarkup(
    createElement(CorridorRateHistoryChart, { corridorSlug: "usdc-us-brl-br", initialHistory: legacy }),
  );
  assert.doesNotMatch(legacyMarkup, /rate-history-selection-note/);
});
