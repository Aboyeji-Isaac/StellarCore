import assert from "node:assert/strict";
import test from "node:test";

import {
  getAnchorApiResult,
} from "@/lib/api/anchors";
import type {
  AnchorDetailRecord,
  AnchorDirectoryRepository,
} from "@/lib/api/anchorRepository";
import {
  getCorridorApiResult,
} from "@/lib/api/corridors";
import type {
  CorridorDetailRecord,
  CorridorDetailRepository,
} from "@/lib/api/corridorRepository";
import {
  evaluatePersistedAnchorReputations,
  type ReputationEvaluationRunDependencies,
} from "@/lib/reputation/run";

const EVALUATED_AT = new Date("2026-12-17T12:00:00.000Z");

const TEST_SNAPSHOT = Object.freeze({
  snapshotId: "reviewed-registry-test",
  readAt: EVALUATED_AT,
  isolationLevel: "REPEATABLE READ" as const,
});

test("a persisted anchor outside the reviewed registry is not publicly available", async () => {
  const retiredAnchor: AnchorDetailRecord = Object.freeze({
    slug: "retired-anchor",
    name: "Retired Anchor",
    homeDomain: "retired.example",
    status: "LIVE",
    seps: Object.freeze([1, 24]),
    corridors: Object.freeze([]),
  });

  const repository: AnchorDirectoryRepository = Object.freeze({
    findAll: async () => [],
    findBySlug: async () => retiredAnchor,
  });

  const result = await getAnchorApiResult("retired-anchor", { repository });

  assert.deepEqual(result, {
    status: 404,
    body: {
      error: {
        code: "anchor_not_found",
        message: "Anchor is not in the reviewed list.",
      },
    },
  });
});

test("a persisted corridor outside the reviewed registry is not publicly available", async () => {
  const retiredCorridor: CorridorDetailRecord = Object.freeze({
    slug: "retired-corridor",
    assetCodeFrom: "USDC",
    countryFrom: "US",
    assetCodeTo: "EUR",
    countryTo: "DE",
    anchors: Object.freeze([]),
  });

  const repository: CorridorDetailRepository = Object.freeze({
    findBySlug: async () => retiredCorridor,
  });

  const result = await getCorridorApiResult("retired-corridor", {
    repository,
  });

  assert.deepEqual(result, {
    status: 404,
    body: {
      error: {
        code: "corridor_not_found",
        message: "Corridor is not in the reviewed list.",
      },
    },
  });
});

test("explicit reputation evaluation skips anchors outside the reviewed registry", async () => {
  const evaluatedSlugs: string[] = [];

  const dependencies: ReputationEvaluationRunDependencies =
    Object.freeze({
      listAnchorSlugs: async () => [
        "moneygram",
        "retired-anchor",
      ],
      evaluate: async (anchorSlug) => {
        evaluatedSlugs.push(anchorSlug);

        return Object.freeze({
          ok: true as const,
          calculation: {} as never,
          persisted: null,
          snapshot: TEST_SNAPSHOT,
        });
      },
    });

  const result = await evaluatePersistedAnchorReputations({
    anchorSlugs: ["retired-anchor", "moneygram"],
    evaluatedAt: EVALUATED_AT,
    dependencies,
  });

  assert.deepEqual(evaluatedSlugs, ["moneygram"]);
  assert.deepEqual(result, {
    attempted: 1,
    succeeded: 1,
    failed: 0,
    failures: [],
  });
});

test("database-listed reputation candidates are also restricted to reviewed anchors", async () => {
  const evaluatedSlugs: string[] = [];

  const dependencies: ReputationEvaluationRunDependencies =
    Object.freeze({
      listAnchorSlugs: async () => [
        "zeam",
        "retired-anchor",
        "cowrie",
      ],
      evaluate: async (anchorSlug) => {
        evaluatedSlugs.push(anchorSlug);

        return Object.freeze({
          ok: true as const,
          calculation: {} as never,
          persisted: null,
          snapshot: TEST_SNAPSHOT,
        });
      },
    });

  const result = await evaluatePersistedAnchorReputations({
    evaluatedAt: EVALUATED_AT,
    dependencies,
  });

  assert.deepEqual(evaluatedSlugs, ["cowrie", "zeam"]);
  assert.equal(result.attempted, 2);
  assert.equal(result.succeeded, 2);
  assert.equal(result.failed, 0);
});
