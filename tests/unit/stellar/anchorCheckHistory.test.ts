import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { AnchorStatus } from "@/app/generated/prisma/enums";
import {
  ANCHOR_CHECK_HISTORY_LIMIT,
  getRecentAnchorChecks,
} from "@/lib/stellar/anchorCheckRepository";
import {
  syncAnchorRegistry,
  type AnchorSyncDependencies,
  type PersistedAnchor,
} from "@/lib/stellar/anchorSync";
import { Sep1DiscoveryError, type Sep1ErrorCode } from "@/lib/stellar/sep1";
import type { AnchorRegistryEntry, DiscoveredAnchor } from "@/types/anchor";
import type { AnchorCheckRecord, AnchorCheckWriteInput } from "@/types/anchorCheck";

const MONEYGRAM = Object.freeze({
  slug: "moneygram",
  name: "MoneyGram",
  homeDomain: "mgxanchor.moneygram.com",
}) satisfies AnchorRegistryEntry;

const COWRIE = Object.freeze({
  slug: "cowrie",
  name: "Cowrie",
  homeDomain: "cowrie.exchange",
}) satisfies AnchorRegistryEntry;

const FAILURE_CODES: readonly Exclude<Sep1ErrorCode, "EGRESS_POLICY">[] = [
  "INVALID_HOME_DOMAIN",
  "TIMEOUT",
  "NETWORK_FAILURE",
  "HTTP_FAILURE",
  "RESPONSE_TOO_LARGE",
  "INVALID_TOML",
  "INVALID_DATA",
  "MISSING_REQUIRED_DATA",
];

test("a successful sync appends one SUCCEEDED check row with timing and null failureCode", async () => {
  const recorded: AnchorCheckWriteInput[] = [];
  let discoverCalls = 0;
  const fixedTime = new Date("2026-12-18T01:00:00.000Z");
  const clockValues = [100.2, 245.8];
  let clockIndex = 0;

  const result = await syncAnchorRegistry(
    [MONEYGRAM],
    createDependencies({
      discover: async (entry) => {
        discoverCalls += 1;
        return makeDiscovered(entry);
      },
      recordCheck: async (input) => {
        recorded.push(input);
      },
      now: () => fixedTime,
      nowMs: () => clockValues[clockIndex++] ?? 245.8,
    }),
  );

  assert.equal(discoverCalls, 1);
  assert.equal(result.succeeded, 1);
  assert.equal(result.failed, 0);
  assert.deepEqual(recorded, [
    {
      anchorSlug: "moneygram",
      checkedAt: fixedTime,
      outcome: "SUCCEEDED",
      failureCode: null,
      durationMs: 146,
    },
  ]);
});

test("repeated runs append new rows without editing or deleting earlier rows", async () => {
  const history: AnchorCheckWriteInput[] = [];
  let runIndex = 0;
  const timestamps = [
    new Date("2026-12-17T01:00:00.000Z"),
    new Date("2026-12-18T01:00:00.000Z"),
  ];

  const dependencies = createDependencies({
    discover: async (entry) => {
      if (runIndex === 1 && entry.slug === "moneygram") {
        throw new Sep1DiscoveryError(
          "TIMEOUT",
          "timed out",
          "https://mgxanchor.moneygram.com/.well-known/stellar.toml",
        );
      }
      return makeDiscovered(entry);
    },
    recordCheck: async (input) => {
      history.push(input);
    },
    now: () => timestamps[runIndex]!,
    nowMs: () => 10,
  });

  await syncAnchorRegistry([MONEYGRAM, COWRIE], dependencies);
  runIndex = 1;
  await syncAnchorRegistry([MONEYGRAM, COWRIE], dependencies);

  assert.equal(history.length, 4);
  assert.deepEqual(
    history.map((row) => ({
      slug: row.anchorSlug,
      at: row.checkedAt.toISOString(),
      outcome: row.outcome,
      code: row.failureCode,
    })),
    [
      { slug: "moneygram", at: "2026-12-17T01:00:00.000Z", outcome: "SUCCEEDED", code: null },
      { slug: "cowrie", at: "2026-12-17T01:00:00.000Z", outcome: "SUCCEEDED", code: null },
      { slug: "moneygram", at: "2026-12-18T01:00:00.000Z", outcome: "FAILED", code: "TIMEOUT" },
      { slug: "cowrie", at: "2026-12-18T01:00:00.000Z", outcome: "SUCCEEDED", code: null },
    ],
  );
});

test("every SEP-1 failure type and unexpected errors record a FAILED check row with its failure code", async () => {
  for (const code of FAILURE_CODES) {
    const recorded: AnchorCheckWriteInput[] = [];
    const fixedTime = new Date("2026-12-18T01:00:00.000Z");
    const clock = [50, 125];
    let idx = 0;

    const result = await syncAnchorRegistry(
      [MONEYGRAM],
      createDependencies({
        discover: async () => {
          throw new Sep1DiscoveryError(
            code,
            `failure ${code}`,
            "https://mgxanchor.moneygram.com/.well-known/stellar.toml",
          );
        },
        markDown: async () => "MARKED_DOWN",
        recordCheck: async (input) => {
          recorded.push(input);
        },
        now: () => fixedTime,
        nowMs: () => clock[idx++] ?? 125,
      }),
    );

    assert.equal(result.failed, 1, `expected failure for ${code}`);
    assert.equal(result.failures[0]?.code, code);
    assert.equal(result.failures[0]?.statusUpdate, "MARKED_DOWN");
    assert.deepEqual(recorded, [
      {
        anchorSlug: "moneygram",
        checkedAt: fixedTime,
        outcome: "FAILED",
        failureCode: code,
        durationMs: 75,
      },
    ]);
  }

  // Unexpected non-Sep1 error
  const recordedUnexpected: AnchorCheckWriteInput[] = [];
  const fixedTime = new Date("2026-12-18T01:00:00.000Z");
  const unexpectedResult = await syncAnchorRegistry(
    [MONEYGRAM],
    createDependencies({
      discover: async () => {
        throw new Error("internal socket exploded");
      },
      recordCheck: async (input) => {
        recordedUnexpected.push(input);
      },
      now: () => fixedTime,
      nowMs: () => 0,
    }),
  );

  assert.equal(unexpectedResult.failures[0]?.code, "UNEXPECTED_ERROR");
  assert.deepEqual(recordedUnexpected, [
    {
      anchorSlug: "moneygram",
      checkedAt: fixedTime,
      outcome: "FAILED",
      failureCode: "UNEXPECTED_ERROR",
      durationMs: 0,
    },
  ]);
});

test("a request blocked by outbound network policy is recorded as NOT_ATTEMPTED, not FAILED", async () => {
  const recorded: AnchorCheckWriteInput[] = [];
  let markDownCalls = 0;
  const fixedTime = new Date("2026-12-18T01:00:00.000Z");
  const clock = [20, 23];
  let idx = 0;

  const result = await syncAnchorRegistry(
    [MONEYGRAM],
    createDependencies({
      discover: async () => {
        throw new Sep1DiscoveryError(
          "EGRESS_POLICY",
          "SEP-1 request blocked by outbound network policy",
          "https://mgxanchor.moneygram.com/.well-known/stellar.toml",
        );
      },
      markDown: async () => {
        markDownCalls += 1;
        return "MARKED_DOWN";
      },
      recordCheck: async (input) => {
        recorded.push(input);
      },
      now: () => fixedTime,
      nowMs: () => clock[idx++] ?? 23,
    }),
  );

  assert.equal(markDownCalls, 0);
  assert.equal(result.failures[0]?.code, "EGRESS_POLICY");
  assert.equal(result.failures[0]?.statusUpdate, "NOT_ATTEMPTED");
  assert.deepEqual(recorded, [
    {
      anchorSlug: "moneygram",
      checkedAt: fixedTime,
      outcome: "NOT_ATTEMPTED",
      failureCode: "EGRESS_POLICY",
      durationMs: 3,
    },
  ]);
});

test("failing to save a history row never stops the sync or changes its result", async () => {
  const persistedSlugs: string[] = [];
  let markDownCalls = 0;
  let recordAttempts = 0;

  const baseDeps = {
    discover: async (entry: AnchorRegistryEntry) => {
      if (entry.slug === "moneygram") {
        throw new Sep1DiscoveryError(
          "HTTP_FAILURE",
          "HTTP 503",
          "https://mgxanchor.moneygram.com/.well-known/stellar.toml",
          { status: 503 },
        );
      }
      return makeDiscovered(entry);
    },
    persist: async (anchor: DiscoveredAnchor) => {
      persistedSlugs.push(anchor.slug);
      return toPersisted(anchor);
    },
    markDown: async () => {
      markDownCalls += 1;
      return "MARKED_DOWN" as const;
    },
  };

  const withoutHistoryFailure = await syncAnchorRegistry(
    [MONEYGRAM, COWRIE],
    createDependencies({
      ...baseDeps,
      recordCheck: async () => {},
    }),
  );

  persistedSlugs.length = 0;
  markDownCalls = 0;

  const withHistoryFailure = await syncAnchorRegistry(
    [MONEYGRAM, COWRIE],
    createDependencies({
      ...baseDeps,
      recordCheck: async () => {
        recordAttempts += 1;
        throw new Error("anchor_checks table unavailable");
      },
    }),
  );

  assert.equal(recordAttempts, 2);
  assert.equal(markDownCalls, 1);
  assert.deepEqual(persistedSlugs, ["cowrie"]);
  assert.deepEqual(withHistoryFailure, withoutHistoryFailure);
});

test("getRecentAnchorChecks caps results at 30 and isolates repository errors safely", async () => {
  const checks: AnchorCheckRecord[] = Array.from({ length: 35 }, (_, i) => ({
    id: `check-${i}`,
    anchorSlug: "moneygram",
    checkedAt: new Date(Date.UTC(2026, 11, 18, 1, 0, 0) - i * 86_400_000).toISOString(),
    outcome: "SUCCEEDED",
    failureCode: null,
    durationMs: 100 + i,
  }));

  let requestedLimit = 0;
  const ok = await getRecentAnchorChecks("moneygram", {
    repository: {
      findRecentBySlug: async (_slug, limit) => {
        requestedLimit = limit;
        return checks.slice(0, limit);
      },
    },
  });

  assert.equal(requestedLimit, ANCHOR_CHECK_HISTORY_LIMIT);
  assert.equal(ok.status, "ok");
  if (ok.status === "ok") {
    assert.equal(ok.checks.length, 30);
    assert.equal(ok.checks[0]?.id, "check-0");
  }

  const failed = await getRecentAnchorChecks("moneygram", {
    repository: {
      findRecentBySlug: async () => {
        throw new Error("postgresql://secret@db.internal/core");
      },
    },
  });
  assert.deepEqual(failed, { status: "error" });
});

test("anchor_checks migration is strictly additive and does not modify existing tables", () => {
  const migrationSql = readFileSync(
    new URL(
      "../../../prisma/migrations/20261218120000_add_anchor_checks/migration.sql",
      import.meta.url,
    ),
    "utf8",
  );

  assert.match(migrationSql, /CREATE TYPE "anchor_check_outcome"/);
  assert.match(migrationSql, /CREATE TABLE "anchor_checks"/);
  assert.match(migrationSql, /CREATE INDEX "anchor_checks_anchor_slug_checked_at_id_idx"/);
  assert.doesNotMatch(migrationSql, /\b(DROP|TRUNCATE|DELETE|UPDATE)\b/i);
  assert.doesNotMatch(migrationSql, /ALTER TABLE\s+"(?!anchor_checks)/i);
});

function createDependencies(
  overrides: Partial<AnchorSyncDependencies> = {},
): AnchorSyncDependencies {
  return {
    allocateOrder: async () => BigInt(1),
    discover: async (entry) => makeDiscovered(entry),
    persist: async (anchor) => toPersisted(anchor),
    markDown: async () => "NOT_FOUND",
    ...overrides,
  };
}

function makeDiscovered(entry: AnchorRegistryEntry): DiscoveredAnchor {
  return Object.freeze({
    ...entry,
    tomlUrl: `https://${entry.homeDomain}/.well-known/stellar.toml`,
    organizationName: entry.name,
    networkPassphrase: "Public Global Stellar Network ; September 2015",
    seps: Object.freeze([1, 10, 24] as const),
    isTransferCapable: true,
    endpoints: Object.freeze({}),
    assets: Object.freeze([]),
  });
}

function toPersisted(anchor: DiscoveredAnchor): PersistedAnchor {
  return Object.freeze({
    slug: anchor.slug,
    name: anchor.name,
    homeDomain: anchor.homeDomain,
    tomlUrl: anchor.tomlUrl,
    seps: Object.freeze([...anchor.seps]),
    isTransferCapable: anchor.isTransferCapable,
    status: AnchorStatus.LIVE,
  });
}
