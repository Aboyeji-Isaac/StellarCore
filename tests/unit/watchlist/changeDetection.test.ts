import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectAnchorChanges, detectCorridorChanges } from "@/lib/watchlist/changeDetection";
import type { AnchorSnapshot, CorridorSnapshot } from "@/lib/watchlist/types";
import type { PublicAnchorDetail } from "@/types/api/anchors";

describe("detectAnchorChanges", () => {
  it("detects status change", () => {
    const previous: AnchorSnapshot = Object.freeze({
      slug: "zeam",
      status: "LIVE",
      seps: Object.freeze([1, 24, 38]),
      reviewedAt: "2026-01-15T10:00:00.000Z",
    });

    const current: PublicAnchorDetail = Object.freeze({
      slug: "zeam",
      name: "Zeam",
      homeDomain: "zeam.money",
      status: "DEGRADED",
      seps: Object.freeze([1, 24, 38]),
      isTransferCapable: true,
      lastSyncedAt: "2026-01-15T14:00:00.000Z",
      corridors: Object.freeze([]),
    });

    const changes = detectAnchorChanges(previous, current);
    
    assert.strictEqual(changes.length, 1);
    assert.strictEqual(changes[0].type, "status");
    assert.strictEqual(changes[0].previous, "LIVE");
    assert.strictEqual(changes[0].current, "DEGRADED");
  });

  it("detects added SEPs", () => {
    const previous: AnchorSnapshot = Object.freeze({
      slug: "zeam",
      status: "LIVE",
      seps: Object.freeze([1, 24]),
      reviewedAt: "2026-01-15T10:00:00.000Z",
    });

    const current: PublicAnchorDetail = Object.freeze({
      slug: "zeam",
      name: "Zeam",
      homeDomain: "zeam.money",
      status: "LIVE",
      seps: Object.freeze([1, 24, 38]),
      isTransferCapable: true,
      lastSyncedAt: "2026-01-15T14:00:00.000Z",
      corridors: Object.freeze([]),
    });

    const changes = detectAnchorChanges(previous, current);
    
    assert.strictEqual(changes.length, 1);
    assert.strictEqual(changes[0].type, "seps_added");
    assert.ok(changes[0].description.includes("38"));
  });

  it("detects removed SEPs", () => {
    const previous: AnchorSnapshot = Object.freeze({
      slug: "zeam",
      status: "LIVE",
      seps: Object.freeze([1, 24, 38]),
      reviewedAt: "2026-01-15T10:00:00.000Z",
    });

    const current: PublicAnchorDetail = Object.freeze({
      slug: "zeam",
      name: "Zeam",
      homeDomain: "zeam.money",
      status: "LIVE",
      seps: Object.freeze([1, 24]),
      isTransferCapable: true,
      lastSyncedAt: "2026-01-15T14:00:00.000Z",
      corridors: Object.freeze([]),
    });

    const changes = detectAnchorChanges(previous, current);
    
    assert.strictEqual(changes.length, 1);
    assert.strictEqual(changes[0].type, "seps_removed");
    assert.ok(changes[0].description.includes("38"));
  });

  it("returns no changes when nothing changed", () => {
    const previous: AnchorSnapshot = Object.freeze({
      slug: "zeam",
      status: "LIVE",
      seps: Object.freeze([1, 24, 38]),
      reviewedAt: "2026-01-15T10:00:00.000Z",
    });

    const current: PublicAnchorDetail = Object.freeze({
      slug: "zeam",
      name: "Zeam",
      homeDomain: "zeam.money",
      status: "LIVE",
      seps: Object.freeze([1, 24, 38]),
      isTransferCapable: true,
      lastSyncedAt: "2026-01-15T14:00:00.000Z",
      corridors: Object.freeze([]),
    });

    const changes = detectAnchorChanges(previous, current);
    
    assert.strictEqual(changes.length, 0);
  });
});

describe("detectCorridorChanges", () => {
  it("detects new rate observation", () => {
    const previous: CorridorSnapshot = Object.freeze({
      slug: "usdc-us-brl-br",
      latestRate: null,
      latestCapturedAt: null,
      medianAvailable: false,
      reviewedAt: "2026-01-15T10:00:00.000Z",
    });

    const changes = detectCorridorChanges(
      previous,
      "0.100000000000000001",
      "2026-01-15T14:00:00.000Z",
      false,
    );

    assert.strictEqual(changes.length, 1);
    assert.strictEqual(changes[0].type, "new_rate");
    assert.ok(changes[0].description.includes("new rate observation"));
  });

  it("detects rate change", () => {
    const previous: CorridorSnapshot = Object.freeze({
      slug: "usdc-us-brl-br",
      latestRate: "0.100000000000000001",
      latestCapturedAt: "2026-01-15T10:00:00.000Z",
      medianAvailable: false,
      reviewedAt: "2026-01-15T10:00:00.000Z",
    });

    const changes = detectCorridorChanges(
      previous,
      "0.100000000000000002",
      "2026-01-15T14:00:00.000Z",
      false,
    );

    assert.strictEqual(changes.length, 1);
    assert.strictEqual(changes[0].type, "rate_changed");
  });

  it("detects median availability change", () => {
    const previous: CorridorSnapshot = Object.freeze({
      slug: "usdc-us-brl-br",
      latestRate: "0.100000000000000001",
      latestCapturedAt: "2026-01-15T10:00:00.000Z",
      medianAvailable: false,
      reviewedAt: "2026-01-15T10:00:00.000Z",
    });

    const changes = detectCorridorChanges(
      previous,
      "0.100000000000000001",
      "2026-01-15T10:00:00.000Z",
      true,
    );

    assert.strictEqual(changes.length, 1);
    assert.strictEqual(changes[0].type, "median_availability");
    assert.ok(changes[0].description.includes("became available"));
  });

  it("returns no changes when nothing changed", () => {
    const previous: CorridorSnapshot = Object.freeze({
      slug: "usdc-us-brl-br",
      latestRate: "0.100000000000000001",
      latestCapturedAt: "2026-01-15T10:00:00.000Z",
      medianAvailable: true,
      reviewedAt: "2026-01-15T10:00:00.000Z",
    });

    const changes = detectCorridorChanges(
      previous,
      "0.100000000000000001",
      "2026-01-15T10:00:00.000Z",
      true,
    );

    assert.strictEqual(changes.length, 0);
  });
});
