import assert from "node:assert/strict";
import test from "node:test";
import { parseStrictCaptureTimestamp, formatCaptureTimeUTC } from "@/lib/rates/captureOffsets";
import { formatHistoricalAmount, formatHistoricalFee } from "@/lib/rates/historicalFeeRecords";
import { formatSourceCount, formatSourceCountLabel } from "@/lib/rates/medianExtrema";

test("historical amounts and fees reject malformed values", () => {
  assert.equal(formatHistoricalFee("-5"), "Unavailable");
  assert.equal(formatHistoricalFee("0"), "0");
  assert.equal(formatHistoricalFee("1.25"), "1.25");
  assert.equal(formatHistoricalAmount("-5"), "Unavailable");
  assert.equal(formatHistoricalAmount("0"), "Unavailable");
  assert.equal(formatHistoricalAmount("100.25"), "100.25");
});

test("source counts distinguish valid zero from missing or invalid counts", () => {
  assert.equal(formatSourceCount(0), "0");
  assert.equal(formatSourceCount(null), null);
  assert.equal(formatSourceCount(-1), null);
  assert.equal(formatSourceCount(1.5), null);
  assert.equal(formatSourceCountLabel(0, 2), "0 of 2 sources fresh");
  assert.equal(formatSourceCountLabel(null, 2), "Source count unavailable");
});

test("capture timestamps reject impossible dates and accept leap days", () => {
  assert.equal(formatCaptureTimeUTC("2026-02-30T00:00:00Z"), "Unavailable");
  assert.equal(formatCaptureTimeUTC("2023-02-29T00:00:00Z"), "Unavailable");
  assert.equal(formatCaptureTimeUTC("2024-02-29T12:30:45Z"), "2024-02-29T12:30:45Z");
});

test("capture timestamps apply timezone offsets correctly", () => {
  assert.equal(formatCaptureTimeUTC("2024-02-29T12:30:45+05:30"), "2024-02-29T07:00:45Z");
  assert.equal(formatCaptureTimeUTC("2024-02-29T01:30:45-04:00"), "2024-02-29T05:30:45Z");
  assert.notEqual(parseStrictCaptureTimestamp("2024-02-29T12:30:45Z"), null);
});

test("a published median is still shown when its source counts are unavailable", async () => {
  const { summarizeMedianExtrema } = await import("@/lib/rates/medianExtrema");
  const summary = summarizeMedianExtrema([
    {
      timestamp: "2026-12-20T10:00:00.000Z",
      medianRate: "5.2500000",
      state: "healthy",
      sourceCount: "not-a-number" as unknown as number,
      freshSourceCount: -1,
      observations: [],
    },
  ]);
  assert.equal(summary.included, 1);
  assert.equal(summary.extrema?.earliest.snapshot.medianRate, "5.2500000");
  assert.equal(summary.extrema?.earliest.snapshot.sourceCount, null);
  assert.equal(summary.extrema?.earliest.snapshot.freshSourceCount, null);
});
