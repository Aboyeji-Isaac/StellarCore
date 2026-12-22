import assert from "node:assert/strict";
import test from "node:test";

import {
  CAPTURE_INTERVAL_MS,
  CAPTURE_LATENCY_ALLOWANCE_MS,
  GAP_THRESHOLD_MS,
} from "@/constants/rates";

test("gap threshold is capture interval plus latency allowance", () => {
  assert.equal(GAP_THRESHOLD_MS, CAPTURE_INTERVAL_MS + CAPTURE_LATENCY_ALLOWANCE_MS);
});

test("capture interval is one day (24 hours)", () => {
  assert.equal(CAPTURE_INTERVAL_MS, 24 * 60 * 60 * 1000);
});

test("latency allowance is one hour", () => {
  assert.equal(CAPTURE_LATENCY_ALLOWANCE_MS, 60 * 60 * 1000);
});

test("effective gap limit is 25 hours", () => {
  assert.equal(GAP_THRESHOLD_MS, 25 * 60 * 60 * 1000);
});

test("exactly 24 hours is not a gap (within limit)", () => {
  assert.ok(24 * 60 * 60 * 1000 <= GAP_THRESHOLD_MS);
});

test("a few seconds over 24 hours is still within the 25-hour limit", () => {
  const twentyFourHoursPlusTenSeconds = 24 * 60 * 60 * 1000 + 10_000;
  assert.ok(twentyFourHoursPlusTenSeconds <= GAP_THRESHOLD_MS);
});

test("exactly 25 hours is at the limit, not a gap", () => {
  assert.ok(25 * 60 * 60 * 1000 <= GAP_THRESHOLD_MS);
});

test("just beyond 25 hours exceeds the gap limit", () => {
  assert.ok(25 * 60 * 60 * 1000 + 1 > GAP_THRESHOLD_MS);
});

test("a missed day (48 hours) exceeds the gap limit", () => {
  assert.ok(48 * 60 * 60 * 1000 > GAP_THRESHOLD_MS);
});
