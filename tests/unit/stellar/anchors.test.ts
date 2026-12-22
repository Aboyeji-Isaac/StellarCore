import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { SEPS } from "@/constants/seps";
import { anchorStatusPresentation, transferCapable } from "@/lib/stellar/anchors";
import type { PublicAnchorStatus } from "@/types/api/anchors";

test("returns false for anchors with SEP-1 only", () => {
  assert.equal(transferCapable([SEPS.SEP_1]), false);
});

test("returns true for anchors with SEP-6", () => {
  assert.equal(transferCapable([SEPS.SEP_6]), true);
});

test("returns true for anchors with SEP-24", () => {
  assert.equal(transferCapable([SEPS.SEP_24]), true);
});

test("returns true for anchors with SEP-31", () => {
  assert.equal(transferCapable([SEPS.SEP_31]), true);
});

test("returns false for anchors with no SEPs", () => {
  assert.equal(transferCapable([]), false);
});

test("returns true when multiple transfer SEPs are present", () => {
  assert.equal(
    transferCapable([SEPS.SEP_6, SEPS.SEP_24, SEPS.SEP_31]),
    true,
  );
});

describe("anchorStatusPresentation", () => {
  const statuses: PublicAnchorStatus[] = ["LIVE", "DEGRADED", "DOWN", "UNKNOWN"];

  test("LIVE maps to positive tone with 'Synced' label", () => {
    const result = anchorStatusPresentation("LIVE");
    assert.equal(result.tone, "positive");
    assert.equal(result.label, "Synced");
  });

  test("DEGRADED maps to warning tone with 'Sync degraded' label", () => {
    const result = anchorStatusPresentation("DEGRADED");
    assert.equal(result.tone, "warning");
    assert.equal(result.label, "Sync degraded");
  });

  test("DOWN maps to negative tone with 'Sync failed' label", () => {
    const result = anchorStatusPresentation("DOWN");
    assert.equal(result.tone, "negative");
    assert.equal(result.label, "Sync failed");
  });

  test("UNKNOWN maps to neutral tone with 'Sync unknown' label", () => {
    const result = anchorStatusPresentation("UNKNOWN");
    assert.equal(result.tone, "neutral");
    assert.equal(result.label, "Sync unknown");
  });

  test("all four statuses return a defined tone and label", () => {
    for (const status of statuses) {
      const result = anchorStatusPresentation(status);
      assert.ok(result.tone);
      assert.ok(result.label);
    }
  });

  test("never conveys status by color alone — every label is unique and descriptive", () => {
    const labels = new Set(statuses.map((s) => anchorStatusPresentation(s).label));
    assert.equal(labels.size, statuses.length);
  });
});