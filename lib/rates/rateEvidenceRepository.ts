import type {
  RateEvidencePreviousRate,
  RateEvidenceRepository,
  RateEvidenceRepositoryRate,
} from "@/types/rateEvidence";

/**
 * Prisma-backed rate evidence reads (#819).
 *
 * Every query selects an explicit allowlist of columns: the rate, its
 * amounts, its capture time, the anchor's slug and name, and the recorded
 * source type, request version, configuration digest and stored time.
 * Database identifiers are selected only where ordering needs a deterministic
 * tiebreak, and they stay in server-internal records — the read model builds
 * browser DTOs field by field and never copies them across. Nothing else is
 * read, so nothing else can be sent to the browser.
 *
 * Both reads are single bounded queries: the window read is capped by the
 * caller's limit, and the previous-rate read returns at most one row per
 * anchor via `distinct`. Neither grows with the number of recorded rates.
 * Like the other evidence repositories, reads require the
 * environment-verified database boundary and perform no network fetches.
 */
export const PRISMA_RATE_EVIDENCE_REPOSITORY: RateEvidenceRepository =
  Object.freeze({
    async findRatesInWindow(corridorSlug, from, to, limit) {
      const db = await evidenceDb();
      const rows = await db.rateSnapshot.findMany({
        where: {
          corridor: { slug: corridorSlug },
          capturedAt: { gte: from, lte: to },
        },
        orderBy: [{ capturedAt: "desc" }, { id: "desc" }],
        take: limit,
        select: {
          id: true,
          rate: true,
          sourceAmount: true,
          destinationAmount: true,
          fee: true,
          capturedAt: true,
          anchor: { select: { slug: true, name: true } },
          provenance: {
            select: {
              sourceType: true,
              requestShapeVersion: true,
              configurationDigest: true,
              recordedAt: true,
            },
          },
        },
      });

      return Object.freeze(
        rows.map(
          (row): RateEvidenceRepositoryRate =>
            Object.freeze({
              id: row.id,
              anchorSlug: row.anchor.slug,
              anchorName: row.anchor.name,
              rate: row.rate.toString(),
              sourceAmount: row.sourceAmount.toString(),
              destinationAmount: row.destinationAmount.toString(),
              fee: row.fee.toString(),
              capturedAt: new Date(row.capturedAt.getTime()),
              provenance: row.provenance
                ? Object.freeze({
                    sourceType: row.provenance.sourceType,
                    requestShapeVersion: row.provenance.requestShapeVersion,
                    configurationDigest: row.provenance.configurationDigest,
                    recordedAt: new Date(row.provenance.recordedAt.getTime()),
                  })
                : null,
            }),
        ),
      );
    },

    async findPreviousRates(corridorSlug, cutoffs) {
      if (cutoffs.length === 0) return Object.freeze([]);
      const db = await evidenceDb();
      const rows = await db.rateSnapshot.findMany({
        where: {
          corridor: { slug: corridorSlug },
          OR: cutoffs.map((cutoff) => ({
            anchor: { slug: cutoff.anchorSlug },
            OR: [
              { capturedAt: { lt: cutoff.capturedAt } },
              { capturedAt: cutoff.capturedAt, id: { lt: cutoff.id } },
            ],
          })),
        },
        // `distinct` on the anchor keeps only the newest row per anchor:
        // that anchor's previous rate before its cutoff.
        orderBy: [{ anchorId: "asc" }, { capturedAt: "desc" }, { id: "desc" }],
        distinct: ["anchorId"],
        select: {
          anchor: { select: { slug: true } },
          provenance: { select: { configurationDigest: true } },
        },
      });

      return Object.freeze(
        rows.map(
          (row): RateEvidencePreviousRate =>
            Object.freeze({
              anchorSlug: row.anchor.slug,
              configurationDigest: row.provenance?.configurationDigest ?? null,
            }),
        ),
      );
    },
  });

async function evidenceDb() {
  const { db, ensureDatabaseEnvironment } = await import("@/lib/dbClient");
  await ensureDatabaseEnvironment();
  return db;
}
