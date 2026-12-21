import type {
  AnchorCheckOutcome,
  AnchorCheckRecord,
  AnchorCheckWriteInput,
  RecentAnchorChecksResult,
} from "@/types/anchorCheck";

export const ANCHOR_CHECK_HISTORY_LIMIT = 30;

export type AnchorCheckRepository = Readonly<{
  append: (input: AnchorCheckWriteInput) => Promise<void>;
  findRecentBySlug: (
    anchorSlug: string,
    limit: number,
  ) => Promise<readonly AnchorCheckRecord[]>;
}>;

export type RecentAnchorChecksDependencies = Readonly<{
  repository?: Pick<AnchorCheckRepository, "findRecentBySlug">;
  limit?: number;
}>;

export async function recordAnchorCheck(
  input: AnchorCheckWriteInput,
): Promise<void> {
  const { db } = await import("@/lib/dbClient");
  const normalizedDurationMs = normalizeDurationMs(input.durationMs);
  const failureCode = input.outcome === "SUCCEEDED" ? null : input.failureCode;

  // Append-only write: never update or delete earlier check rows.
  await db.anchorCheck.create({
    data: {
      anchorSlug: input.anchorSlug,
      checkedAt: input.checkedAt,
      outcome: input.outcome,
      failureCode,
      durationMs: normalizedDurationMs,
    },
  });
}

export async function findRecentAnchorChecks(
  anchorSlug: string,
  limit = ANCHOR_CHECK_HISTORY_LIMIT,
): Promise<readonly AnchorCheckRecord[]> {
  const { db } = await import("@/lib/dbClient");
  const boundedLimit = normalizeLimit(limit);
  const rows = await db.anchorCheck.findMany({
    where: { anchorSlug },
    orderBy: [{ checkedAt: "desc" }, { id: "desc" }],
    take: boundedLimit,
    select: {
      id: true,
      anchorSlug: true,
      checkedAt: true,
      outcome: true,
      failureCode: true,
      durationMs: true,
    },
  });

  return Object.freeze(
    rows.map((row) =>
      Object.freeze({
        id: row.id,
        anchorSlug: row.anchorSlug,
        checkedAt: row.checkedAt.toISOString(),
        outcome: row.outcome as AnchorCheckOutcome,
        failureCode: row.failureCode,
        durationMs: row.durationMs,
      }),
    ),
  );
}

export const PRISMA_ANCHOR_CHECK_REPOSITORY = Object.freeze({
  append: recordAnchorCheck,
  findRecentBySlug: findRecentAnchorChecks,
}) satisfies AnchorCheckRepository;

export async function getRecentAnchorChecks(
  anchorSlug: string,
  dependencies: RecentAnchorChecksDependencies = {},
): Promise<RecentAnchorChecksResult> {
  try {
    const repository =
      dependencies.repository ?? PRISMA_ANCHOR_CHECK_REPOSITORY;
    const limit = normalizeLimit(
      dependencies.limit ?? ANCHOR_CHECK_HISTORY_LIMIT,
    );
    const checks = await repository.findRecentBySlug(anchorSlug, limit);
    return Object.freeze({
      status: "ok" as const,
      checks: Object.freeze([...checks.slice(0, limit)]),
    });
  } catch {
    return Object.freeze({ status: "error" as const });
  }
}

function normalizeDurationMs(durationMs: number): number {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return 0;
  return Math.round(durationMs);
}

function normalizeLimit(limit: number): number {
  if (!Number.isFinite(limit) || limit < 1) return ANCHOR_CHECK_HISTORY_LIMIT;
  return Math.min(Math.floor(limit), ANCHOR_CHECK_HISTORY_LIMIT);
}
