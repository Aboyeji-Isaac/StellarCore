import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { getRateHistoryApiResult } from "@/lib/api/rateHistory";
import { getRatesApiResult } from "@/lib/api/rates";
import { getReputationApiResult } from "@/lib/api/reputation";
import { getAnchorApiResult, getAnchorsApiResult } from "@/lib/api/anchors";
import { getCorridorApiResult, getCorridorsApiResult } from "@/lib/api/corridors";
import { publicApiJsonResponse } from "@/lib/api/http";
import {
  createFileStaleEvidenceStore,
  staleEvidenceHeaders,
  STALE_EVIDENCE_MAX_AGE_MS,
} from "@/lib/api/staleEvidence";
import type { AnchorDetailRecord, AnchorDirectoryRecord } from "@/lib/api/anchorRepository";
import type { CorridorDetailRecord, CorridorDirectoryRecord } from "@/lib/api/corridorRepository";
import type { ReputationApiAnchorRecord } from "@/lib/api/reputationRepository";
import type { CorridorRateHistory } from "@/types/rateHistory";
import type { LatestCorridorRate } from "@/types/latestRates";

const CORRIDOR = "usdc-us-brl-br";
const INITIAL = new Date("2026-09-20T12:00:00.000Z");
const SOURCE = new Date("2026-09-20T11:59:00.000Z");
const OUTAGE = Object.assign(new Error("database offline"), { code: "P1001" });

test("read-only evidence APIs serve verified stale snapshots during outage, fail after expiry, and recover immediately", async () => {
  const directory = await mkdtemp(join(tmpdir(), "stellar-evidence-integration-"));
  const staleEvidenceStore = createFileStaleEvidenceStore(directory);
  const recoveredAt = new Date(INITIAL.getTime() + STALE_EVIDENCE_MAX_AGE_MS + 2_000);
  let ratesMode: "initial" | "outage" | "recovered" | "application-error" = "initial";
  let historyMode: "initial" | "outage" | "recovered" = "initial";
  let reputationMode: "initial" | "outage" | "recovered" = "initial";

  try {
    const rates = async (now: Date) => getRatesApiResult(CORRIDOR, {
      now: () => now,
      staleEvidenceStore,
      readLatestRate: async () => {
        if (ratesMode === "outage") throw OUTAGE;
        if (ratesMode === "application-error") throw new Error("unexpected application failure");
        return latestRate(ratesMode === "initial" ? "1.25" : "1.50", now);
      },
    });
    const history = async (now: Date) => getRateHistoryApiResult(CORRIDOR, "30", {
      now: () => now,
      staleEvidenceStore,
      readHistory: async () => {
        if (historyMode === "outage") throw OUTAGE;
        return rateHistory(historyMode === "initial" ? "1.25" : "1.50", now);
      },
    });
    const reputation = async (now: Date) => getReputationApiResult({
      now: () => now,
      staleEvidenceStore,
      repository: {
        findAll: async () => {
          if (reputationMode === "outage") throw OUTAGE;
          return [reputationRecord(reputationMode === "initial" ? 80 : 92, now)];
        },
        findBySlug: async () => null,
      },
    });

    const initialRates = await rates(INITIAL);
    const initialHistory = await history(INITIAL);
    const initialReputation = await reputation(INITIAL);
    assert.equal(initialRates.status, 200);
    assert.equal(initialHistory.status, 200);
    assert.equal(initialReputation.status, 200);
    if (initialRates.status !== 200 || initialHistory.status !== 200 || initialReputation.status !== 200) return;

    ratesMode = "application-error";
    assert.equal((await rates(new Date(INITIAL.getTime() + 500))).status, 500);
    ratesMode = "outage";
    historyMode = "outage";
    reputationMode = "outage";
    const staleAt = new Date(INITIAL.getTime() + 1_000);
    const staleRates = await rates(staleAt);
    const staleHistory = await history(staleAt);
    const staleReputation = await reputation(staleAt);

    assert.equal(staleRates.status, 200);
    assert.equal(staleHistory.status, 200);
    assert.equal(staleReputation.status, 200);
    if (staleRates.status !== 200 || staleHistory.status !== 200 || staleReputation.status !== 200) return;
    assert.equal(staleRates.degraded?.state, "stale");
    assert.equal(staleHistory.degraded?.state, "stale");
    assert.equal(staleReputation.degraded?.state, "stale");
    assert.equal(staleRates.body.medianRate, "1.25");
    assert.equal(staleRates.body.evaluatedAt, INITIAL.toISOString());
    assert.deepEqual(staleRates.degraded?.sourceTimes, [SOURCE.toISOString()]);

    const expiredAt = new Date(INITIAL.getTime() + STALE_EVIDENCE_MAX_AGE_MS);
    const expiredRates = await rates(expiredAt);
    const expiredHistory = await history(expiredAt);
    const expiredReputation = await reputation(expiredAt);
    assert.equal(expiredRates.status, 503);
    assert.equal(expiredHistory.status, 503);
    assert.equal(expiredReputation.status, 503);
    assert.equal(publicApiJsonResponse(expiredRates).headers.get("retry-after"), "5");

    ratesMode = "recovered";
    historyMode = "recovered";
    reputationMode = "recovered";
    const recoveredRates = await rates(recoveredAt);
    const recoveredHistory = await history(recoveredAt);
    const recoveredReputation = await reputation(recoveredAt);
    assert.equal(recoveredRates.status, 200);
    assert.equal(recoveredHistory.status, 200);
    assert.equal(recoveredReputation.status, 200);
    if (recoveredRates.status !== 200 || recoveredHistory.status !== 200 || recoveredReputation.status !== 200) return;
    assert.equal(recoveredRates.degraded, undefined);
    assert.equal(recoveredHistory.degraded, undefined);
    assert.equal(recoveredReputation.degraded, undefined);
    assert.equal(recoveredRates.body.medianRate, "1.50");
    assert.equal(recoveredHistory.body.points[0]?.medianRate, "1.50");
    assert.equal(recoveredReputation.body.reputation[0]?.score, 92);

    ratesMode = "outage";
    historyMode = "outage";
    reputationMode = "outage";
    const staleAgain = await rates(new Date(recoveredAt.getTime() + 1_000));
    assert.equal(staleAgain.status, 200);
    if (staleAgain.status === 200) {
      assert.equal(staleAgain.degraded?.generatedAt, recoveredAt.toISOString());
      assert.equal(staleAgain.body.medianRate, "1.50");
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("anchor and corridor directories restore recent checked copies only for temporary failures", async () => {
  const directory = await mkdtemp(join(tmpdir(), "stellar-directory-evidence-"));
  const staleEvidenceStore = createFileStaleEvidenceStore(directory);
  const initialAt = new Date("2026-09-22T12:00:00.000Z");
  const anchorRecords = [anchorDirectoryRecord()];
  const corridorRecords = [corridorDirectoryRecord()];
  const anchorDetailRecord = anchorDetail();
  const corridorDetailRecord = corridorDetail();
  let outage = false;

  const anchorRepository = {
    findAll: async () => {
      if (outage) throw OUTAGE;
      return anchorRecords;
    },
    findBySlug: async (slug: string) => {
      if (outage) throw OUTAGE;
      return slug === anchorDetailRecord.slug ? anchorDetailRecord : null;
    },
  };
  const corridorRepository = {
    findAll: async () => {
      if (outage) throw OUTAGE;
      return corridorRecords;
    },
    findBySlug: async (slug: string) => {
      if (outage) throw OUTAGE;
      return slug === corridorDetailRecord.slug ? corridorDetailRecord : null;
    },
  };

  try {
    const initial = [
      await getAnchorsApiResult({
        repository: anchorRepository,
        staleEvidenceStore,
        now: () => initialAt,
      }),
      await getAnchorApiResult("anchor-a", {
        repository: anchorRepository,
        staleEvidenceStore,
        now: () => initialAt,
      }),
      await getCorridorsApiResult({
        repository: corridorRepository,
        staleEvidenceStore,
        now: () => initialAt,
      }),
      await getCorridorApiResult("usdc-us-brl-br", {
        repository: corridorRepository,
        staleEvidenceStore,
        now: () => initialAt,
      }),
    ];
    assert.ok(initial.every((result) => result.status === 200));

    outage = true;
    const outageAt = new Date(initialAt.getTime() + 2_000);
    const restored = [
      await getAnchorsApiResult({
        repository: anchorRepository,
        staleEvidenceStore,
        now: () => outageAt,
      }),
      await getAnchorApiResult("anchor-a", {
        repository: anchorRepository,
        staleEvidenceStore,
        now: () => outageAt,
      }),
      await getCorridorsApiResult({
        repository: corridorRepository,
        staleEvidenceStore,
        now: () => outageAt,
      }),
      await getCorridorApiResult("usdc-us-brl-br", {
        repository: corridorRepository,
        staleEvidenceStore,
        now: () => outageAt,
      }),
    ];
    assert.ok(restored.every((result) => result.status === 200 && result.degraded?.state === "stale"));
    for (const result of restored) {
      if (result.status !== 200) continue;
      assert.equal(result.degraded?.generatedAt, initialAt.toISOString());
      assert.deepEqual(result.degraded?.sourceTimes, []);
      assert.equal("degraded" in result.body, true);
      const response = publicApiJsonResponse(
        result,
        staleEvidenceHeaders(result.degraded),
      );
      assert.equal(response.headers.get("x-evidence-state"), "stale");
      assert.equal(response.headers.get("x-evidence-source-time"), null);
    }

    const expiredAt = new Date(initialAt.getTime() + STALE_EVIDENCE_MAX_AGE_MS);
    const expired = await getAnchorsApiResult({
      repository: anchorRepository,
      staleEvidenceStore,
      now: () => expiredAt,
    });
    assert.equal(expired.status, 503);
    assert.equal(publicApiJsonResponse(expired).headers.get("retry-after"), "5");

    outage = false;
    const unknownAnchor = await getAnchorApiResult("unknown-anchor", {
      repository: anchorRepository,
      staleEvidenceStore,
      now: () => outageAt,
    });
    const unknownCorridor = await getCorridorApiResult("unknown-corridor", {
      repository: corridorRepository,
      staleEvidenceStore,
      now: () => outageAt,
    });
    assert.equal(unknownAnchor.status, 404);
    assert.equal(unknownCorridor.status, 404);

    outage = true;
    const withoutCopy = await getCorridorsApiResult({
      repository: corridorRepository,
      staleEvidenceStore: {
        read: async () => null,
        write: async () => {},
      },
      now: () => outageAt,
    });
    assert.equal(withoutCopy.status, 503);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("empty latest rates and history can be retained without inventing capture times", async () => {
  const directory = await mkdtemp(join(tmpdir(), "stellar-empty-evidence-"));
  const staleEvidenceStore = createFileStaleEvidenceStore(directory);
  const initialAt = new Date("2026-09-23T12:00:00.000Z");
  const emptyLatest = emptyLatestRate(initialAt);
  const emptyHistory = emptyRateHistory(initialAt);
  let outage = false;
  const latest = (now: Date) => getRatesApiResult(CORRIDOR, {
    now: () => now,
    staleEvidenceStore,
    readLatestRate: async () => {
      if (outage) throw OUTAGE;
      return emptyLatest;
    },
  });
  const history = (now: Date) => getRateHistoryApiResult(CORRIDOR, "30", {
    now: () => now,
    staleEvidenceStore,
    readHistory: async () => {
      if (outage) throw OUTAGE;
      return emptyHistory;
    },
  });

  try {
    assert.equal((await latest(initialAt)).status, 200);
    assert.equal((await history(initialAt)).status, 200);
    outage = true;

    const staleAt = new Date(initialAt.getTime() + 1_000);
    const staleLatest = await latest(staleAt);
    const staleHistory = await history(staleAt);
    assert.equal(staleLatest.status, 200);
    assert.equal(staleHistory.status, 200);
    if (staleLatest.status !== 200 || staleHistory.status !== 200) return;
    assert.equal(staleLatest.degraded?.state, "stale");
    assert.equal(staleHistory.degraded?.state, "stale");
    assert.deepEqual(staleLatest.degraded?.sourceTimes, []);
    assert.deepEqual(staleHistory.degraded?.sourceTimes, []);
    assert.equal(staleLatest.body.observations.length, 0);
    assert.equal(staleHistory.body.points.length, 0);
    assert.equal(staleLatest.body.observations.some(({ capturedAt }) => !!capturedAt), false);
    assert.equal("degraded" in staleHistory.body, true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

function anchorDirectoryRecord(): AnchorDirectoryRecord {
  return Object.freeze({
    slug: "anchor-a",
    name: "Anchor A",
    homeDomain: "anchor-a.example",
    status: "LIVE",
    seps: Object.freeze([1]),
    corridorCount: 1,
  });
}

function anchorDetail(): AnchorDetailRecord {
  return Object.freeze({
    slug: "anchor-a",
    name: "Anchor A",
    homeDomain: "anchor-a.example",
    status: "LIVE",
    seps: Object.freeze([1]),
    corridors: Object.freeze([Object.freeze({
      slug: CORRIDOR,
      assetCodeFrom: "USDC",
      countryFrom: "US",
      assetCodeTo: "BRL",
      countryTo: "BR",
    })]),
  });
}

function corridorDirectoryRecord(): CorridorDirectoryRecord {
  return Object.freeze({
    slug: CORRIDOR,
    assetCodeFrom: "USDC",
    countryFrom: "US",
    assetCodeTo: "BRL",
    countryTo: "BR",
    anchorCount: 1,
  });
}

function corridorDetail(): CorridorDetailRecord {
  return Object.freeze({
    slug: CORRIDOR,
    assetCodeFrom: "USDC",
    countryFrom: "US",
    assetCodeTo: "BRL",
    countryTo: "BR",
    anchors: Object.freeze([Object.freeze({
      slug: "anchor-a",
      name: "Anchor A",
      homeDomain: "anchor-a.example",
      status: "LIVE",
      seps: Object.freeze([1]),
    })]),
  });
}

function emptyLatestRate(evaluatedAt: Date): LatestCorridorRate {
  return Object.freeze({
    ok: true,
    corridor: Object.freeze({
      slug: CORRIDOR,
      assetCodeFrom: "USDC",
      countryFrom: "US",
      assetCodeTo: "BRL",
      countryTo: "BR",
    }),
    evaluatedAt: evaluatedAt.toISOString(),
    state: "insufficient_fresh_sources",
    median: null,
    totalIndependentSources: 0,
    freshSourceCount: 0,
    observations: Object.freeze([]),
    exclusions: Object.freeze([]),
  });
}

function emptyRateHistory(evaluatedAt: Date): CorridorRateHistory {
  return Object.freeze({
    ok: true,
    corridor: Object.freeze({
      slug: CORRIDOR,
      sourceAsset: "USDC",
      sourceCountry: "US",
      destinationAsset: "BRL",
      destinationCountry: "BR",
    }),
    evaluatedAt: evaluatedAt.toISOString(),
    windowDays: 30,
    points: Object.freeze([]),
  });
}

function latestRate(rate: string, evaluatedAt: Date): LatestCorridorRate {
  return Object.freeze({
    ok: true,
    corridor: Object.freeze({
      slug: CORRIDOR,
      assetCodeFrom: "USDC",
      countryFrom: "US",
      assetCodeTo: "BRL",
      countryTo: "BR",
    }),
    evaluatedAt: evaluatedAt.toISOString(),
    state: "healthy",
    median: rate,
    totalIndependentSources: 1,
    freshSourceCount: 1,
    observations: Object.freeze([Object.freeze({
      snapshotId: `snapshot-${rate}`,
      anchorSlug: "anchor-a",
      anchorName: "Anchor A",
      rate,
      sourceAmount: "100",
      destinationAmount: rate === "1.25" ? "125" : "150",
      fee: "0",
      capturedAt: SOURCE.toISOString(),
      freshnessState: "fresh",
      ageMs: Math.max(0, evaluatedAt.getTime() - SOURCE.getTime()),
      included: true,
    })]),
    exclusions: Object.freeze([]),
  });
}

function rateHistory(rate: string, evaluatedAt: Date): CorridorRateHistory {
  return Object.freeze({
    ok: true,
    corridor: Object.freeze({
      slug: CORRIDOR,
      sourceAsset: "USDC",
      sourceCountry: "US",
      destinationAsset: "BRL",
      destinationCountry: "BR",
    }),
    evaluatedAt: evaluatedAt.toISOString(),
    windowDays: 30,
    points: Object.freeze([Object.freeze({
      timestamp: SOURCE.toISOString(),
      medianRate: rate,
      state: "healthy",
      sourceCount: 1,
      freshSourceCount: 1,
      observations: Object.freeze([Object.freeze({
        anchorSlug: "anchor-a",
        anchorName: "Anchor A",
        rate,
        sourceAmount: "100",
        destinationAmount: rate === "1.25" ? "125" : "150",
        fee: "0",
        capturedAt: SOURCE.toISOString(),
      })]),
    })]),
  });
}

function reputationRecord(score: number, now: Date): ReputationApiAnchorRecord {
  return Object.freeze({
    slug: "anchor-a",
    name: "Anchor A",
    reputationScore: Object.freeze({
      compositeScore: score,
      scoreBand: "GREEN",
      fillRate7d: 0.95,
      fillRate30d: 0.95,
      fillRate90d: 0.95,
      settleP50Ms: 1_000,
      settleP95Ms: 2_000,
      slippageP50: 0.01,
      slippageP95: 0.02,
      sampleSize: 10,
      state: "OK",
      computedAt: now,
    }),
  });
}
