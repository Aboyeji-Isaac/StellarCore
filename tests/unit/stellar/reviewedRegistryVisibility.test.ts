import assert from "node:assert/strict";
import test from "node:test";

import {
  getAnchorApiResult,
} from "@/lib/api/anchors";
import {
  PRISMA_ANCHOR_DIRECTORY_REPOSITORY,
  type AnchorDirectoryRepository,
} from "@/lib/api/anchorRepository";
import {
  getCorridorApiResult,
} from "@/lib/api/corridors";
import {
  PRISMA_CORRIDOR_DIRECTORY_REPOSITORY,
  type CorridorDetailRepository,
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

test("the anchor repository treats a slug outside the reviewed registry as not found", async () => {
  // Returns before any database access, so no database is needed here.
  assert.equal(await PRISMA_ANCHOR_DIRECTORY_REPOSITORY.findBySlug("retired-anchor"), null);
});

test("the corridor repository treats a slug outside the reviewed registry as not found", async () => {
  assert.equal(await PRISMA_CORRIDOR_DIRECTORY_REPOSITORY.findBySlug("retired-corridor"), null);
});

test("an anchor the repository treats as not found is a 404 from the public API", async () => {
  const repository: AnchorDirectoryRepository = Object.freeze({
    findAll: async () => [],
    findBySlug: async () => null,
  });
  const result = await getAnchorApiResult("retired-anchor", { repository });
  assert.equal(result.status, 404);
});

test("a corridor the repository treats as not found is a 404 from the public API", async () => {
  const repository: CorridorDetailRepository = Object.freeze({
    findBySlug: async () => null,
  });
  const result = await getCorridorApiResult("retired-corridor", { repository });
  assert.equal(result.status, 404);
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
