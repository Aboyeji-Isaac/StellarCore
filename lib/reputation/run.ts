import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { evaluateAnchorReputation } from "@/lib/reputation/engine";
import type { ReputationEvaluationResult } from "@/types/reputation";

const REVIEWED_ANCHOR_SLUGS: ReadonlySet<string> = new Set<string>(
  ANCHOR_REGISTRY.map(({ slug }) => slug),
);

export type ReputationEvaluationRunFailure = Readonly<{
  anchorSlug: string;
  code: Exclude<ReputationEvaluationResult, { ok: true }>["code"];
}>;

export type ReputationEvaluationRunSummary = Readonly<{
  attempted: number;
  succeeded: number;
  failed: number;
  failures: readonly ReputationEvaluationRunFailure[];
}>;

export type ReputationEvaluationRunDependencies = Readonly<{
  listAnchorSlugs: () => Promise<readonly string[]>;
  evaluate: (
    anchorSlug: string,
    options: Readonly<{ evaluatedAt: Date }>,
  ) => Promise<ReputationEvaluationResult>;
}>;

export type ReputationEvaluationRunOptions = Readonly<{
  anchorSlugs?: readonly string[];
  evaluatedAt?: Date;
  dependencies?: ReputationEvaluationRunDependencies;
}>;

export async function evaluatePersistedAnchorReputations(
  options: ReputationEvaluationRunOptions = {},
): Promise<ReputationEvaluationRunSummary> {
  const dependencies = options.dependencies ?? DEFAULT_DEPENDENCIES;

  const candidateSlugs =
    options.anchorSlugs ?? await dependencies.listAnchorSlugs();

  // Explicitly supplied slugs are filtered too. This prevents callers from
  // accidentally evaluating an anchor that has since left the reviewed list.
  const anchorSlugs = normalizeReviewedSlugs(candidateSlugs);
  const evaluatedAt = options.evaluatedAt ?? new Date();

  const failures: ReputationEvaluationRunFailure[] = [];
  let succeeded = 0;

  for (const anchorSlug of anchorSlugs) {
    const result = await dependencies.evaluate(anchorSlug, { evaluatedAt });

    if (result.ok) {
      succeeded += 1;
      continue;
    }

    failures.push(
      Object.freeze({
        anchorSlug: result.anchorSlug,
        code: result.code,
      }),
    );
  }

  return Object.freeze({
    attempted: anchorSlugs.length,
    succeeded,
    failed: failures.length,
    failures: Object.freeze(failures),
  });
}

async function listPersistedAnchorSlugs(): Promise<readonly string[]> {
  const { db } = await import("@/lib/dbClient");

  const anchors = await db.anchor.findMany({
    where: {
      slug: { in: [...REVIEWED_ANCHOR_SLUGS] },
    },
    orderBy: { slug: "asc" },
    select: { slug: true },
  });

  return Object.freeze(anchors.map(({ slug }) => slug));
}

const DEFAULT_DEPENDENCIES = Object.freeze({
  listAnchorSlugs: listPersistedAnchorSlugs,
  evaluate: evaluateAnchorReputation,
}) satisfies ReputationEvaluationRunDependencies;

function normalizeReviewedSlugs(
  slugs: readonly string[],
): readonly string[] {
  return Object.freeze(
    [...new Set(slugs)]
      .filter((slug) => REVIEWED_ANCHOR_SLUGS.has(slug))
      .sort((left, right) => left.localeCompare(right)),
  );
}
