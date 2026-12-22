import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@/app/generated/prisma/client";
import {
  isTransientSnapshotError,
  readInReputationSnapshot,
  REPUTATION_SNAPSHOT_MAX_ATTEMPTS,
} from "@/lib/reputation/snapshot";

const READ_AT = new Date("2026-12-22T09:00:00.000Z");

test("classifies raw PostgreSQL transient codes and Prisma's transaction conflict code", () => {
  for (const code of ["40001", "40P01", "55P03", "P2034"]) {
    assert.equal(isTransientSnapshotError({ code }), true, code);
  }
});

test("finds transient codes in bounded error and adapter metadata chains", () => {
  assert.equal(isTransientSnapshotError({
    code: "P2010",
    cause: { code: "40P01" },
  }), true);
  assert.equal(isTransientSnapshotError({
    code: "P2010",
    meta: { driverAdapterError: { cause: { code: "55P03", originalCode: "55P03" } } },
  }), true);
  assert.equal(isTransientSnapshotError(nestedError(7, { code: "40001" })), true);
  assert.equal(isTransientSnapshotError(nestedError(8, { code: "40001" })), false);
});

test("ignores connection, permission, and data errors and terminates cyclic chains", () => {
  for (const code of ["P1001", "42501", "22P02"]) {
    assert.equal(isTransientSnapshotError({ code }), false, code);
  }

  const cyclicError: { code: string; cause?: unknown } = { code: "P1001" };
  cyclicError.cause = cyclicError;
  assert.equal(isTransientSnapshotError(cyclicError), false);
});

test("a retry starts a fresh transaction and rereads all evidence before succeeding", async () => {
  const database = createTestDatabase();
  let evidenceReads = 0;
  const result = await readInReputationSnapshot(database.db, async (_tx, identity) => {
    evidenceReads += 1;
    if (evidenceReads < 3) {
      throw { code: evidenceReads === 1 ? "P2034" : "55P03" };
    }
    return identity.snapshotId;
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value, "snapshot-3");
    assert.equal(result.attempts, 3);
  }
  assert.equal(evidenceReads, 3);
  assert.equal(database.transactionCount(), 3);
  assert.equal(database.readOnlyStatements(), 3);
  assert.equal(database.identityReads(), 3);
});

test("three transient failures return a retryable result with the attempt count", async () => {
  const database = createTestDatabase();
  let evidenceReads = 0;
  const result = await readInReputationSnapshot(database.db, async () => {
    evidenceReads += 1;
    throw { cause: { code: "40P01" } };
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.deepEqual(result.failure, {
      code: "EVIDENCE_READ_SERIALIZATION_FAILURE",
      retryable: true,
      attempts: REPUTATION_SNAPSHOT_MAX_ATTEMPTS,
    });
  }
  assert.equal(evidenceReads, REPUTATION_SNAPSHOT_MAX_ATTEMPTS);
  assert.equal(database.transactionCount(), REPUTATION_SNAPSHOT_MAX_ATTEMPTS);
});

test("non-transient failures stop after the first complete snapshot attempt", async () => {
  const database = createTestDatabase();
  let evidenceReads = 0;
  const result = await readInReputationSnapshot(database.db, async () => {
    evidenceReads += 1;
    throw { code: "42501" };
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.deepEqual(result.failure, {
      code: "EVIDENCE_READ_FAILURE",
      retryable: false,
      attempts: 1,
    });
  }
  assert.equal(evidenceReads, 1);
  assert.equal(database.transactionCount(), 1);
});

function nestedError(depth: number, error: unknown): unknown {
  let current = error;
  for (let index = 0; index < depth; index += 1) {
    current = { cause: current };
  }
  return current;
}

function createTestDatabase() {
  let transactions = 0;
  let readOnlySets = 0;
  let snapshotReads = 0;

  return {
    transactionCount: () => transactions,
    readOnlyStatements: () => readOnlySets,
    identityReads: () => snapshotReads,
    db: {
      $transaction: async <T>(callback: (tx: Prisma.TransactionClient) => Promise<T>) => {
        transactions += 1;
        const tx = {
          $executeRawUnsafe: async () => {
            readOnlySets += 1;
            return 0;
          },
          $queryRaw: async () => {
            snapshotReads += 1;
            return [{
              snapshot_id: `snapshot-${transactions}`,
              read_at: READ_AT,
            }];
          },
        } as unknown as Prisma.TransactionClient;
        return callback(tx);
      },
    },
  };
}
