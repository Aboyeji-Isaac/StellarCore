import "dotenv/config";

import { pathToFileURL } from "node:url";
import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { ANCHOR_CORRIDOR_REGISTRY, CORRIDOR_REGISTRY } from "@/constants/corridors";
import { db, ensureDatabaseEnvironment } from "@/lib/dbClient";
import { resolveRuntimeEnvironment, verifyEnvironmentPairing } from "@/lib/config/environmentGuard";

const SAMPLE_ANCHOR_IDS = [
  "10000000-0000-4000-8000-000000000001",
  "10000000-0000-4000-8000-000000000002",
  "10000000-0000-4000-8000-000000000003",
] as const;

export type SampleDataDependencies = Readonly<{
  database?: typeof db;
  now?: () => Date;
  runtimeEnvironment?: string;
  databaseEnvironment?: string | null;
  databaseUrl?: string;
}>;

export async function fillSampleData(dependencies: SampleDataDependencies = {}): Promise<void> {
  const runtimeEnvironment = dependencies.runtimeEnvironment ?? process.env.STELLARCORE_ENVIRONMENT ?? process.env.NODE_ENV;
  if (runtimeEnvironment !== "development") {
    throw new Error("Sample data is allowed only in the development runtime.");
  }
  const runtime = resolveRuntimeEnvironment({
    STELLARCORE_ENVIRONMENT: runtimeEnvironment,
    NODE_ENV: runtimeEnvironment,
  });
  if (!runtime.ok) throw new Error("Sample data requires an explicit development runtime.");

  const databaseUrl = dependencies.databaseUrl ?? process.env.DATABASE_URL;
  if (!databaseUrl || !isLocalPostgresHost(databaseUrl)) {
    throw new Error("Sample data is allowed only against a local database.");
  }

  const database = dependencies.database ?? db;
  if (dependencies.databaseEnvironment !== undefined) {
    const pairing = verifyEnvironmentPairing(runtime.environment, dependencies.databaseEnvironment);
    if (!pairing.ok) throw new Error("The database stamp must match development.");
  } else {
    await ensureDatabaseEnvironment();
  }

  const existingRates = await database.rateSnapshot.count();
  const existingOutcomes = await database.transferOutcome.count();
  const existingScores = await database.reputationScore.count();
  if (existingRates > 0 || existingOutcomes > 0 || existingScores > 0) {
    const rateIds = await database.rateSnapshot.findMany({ select: { id: true } });
    const outcomeIds = await database.transferOutcome.findMany({ select: { id: true } });
    const scoreIds = await database.reputationScore.findMany({ select: { id: true } });
    const markerRates = rateIds.filter((record) => record.id.startsWith("20000000-")).length;
    const unknownRates = rateIds.filter((record) => !record.id.startsWith("20000000-")).length;
    const unknownOutcomes = outcomeIds.filter((record) => !record.id.startsWith("21000000-")).length;
    const unknownScores = scoreIds.filter((record) => !record.id.startsWith("22000000-")).length;
    if (markerRates === 0 && existingRates > 0 && existingOutcomes === 0 && existingScores === 0) {
      throw new Error("The database already contains rate or reputation data not created by sample:data.");
    }
    if (unknownRates > 0 || unknownOutcomes > 0 || unknownScores > 0) {
      throw new Error("The database contains rate or reputation data not created by sample:data.");
    }
  }

  await database.$transaction(async (tx) => {
    await Promise.all(ANCHOR_REGISTRY.map((anchor, index) =>
      tx.anchor.upsert({
        where: { slug: anchor.slug },
        update: { name: anchor.name, homeDomain: anchor.homeDomain },
        create: {
          id: SAMPLE_ANCHOR_IDS[index],
          slug: anchor.slug,
          name: anchor.name,
          homeDomain: anchor.homeDomain,
          tomlUrl: `https://${anchor.homeDomain}/.well-known/stellar.toml`,
          seps: [1],
          status: "LIVE",
        },
      }),
    ));
    await Promise.all(CORRIDOR_REGISTRY.map((corridor) =>
      tx.corridor.upsert({
        where: { slug: corridor.slug },
        update: {},
        create: corridor,
      }),
    ));
    await Promise.all(ANCHOR_CORRIDOR_REGISTRY.map((mapping) =>
      Promise.all(mapping.corridorSlugs.map(async (corridorSlug) => {
        const anchor = await tx.anchor.findUnique({ where: { slug: mapping.anchorSlug } });
        const corridor = await tx.corridor.findUnique({ where: { slug: corridorSlug } });
        if (anchor && corridor) {
          await tx.anchorCorridor.upsert({
            where: { anchorId_corridorId: { anchorId: anchor.id, corridorId: corridor.id } },
            update: {},
            create: { anchorId: anchor.id, corridorId: corridor.id },
          });
        }
      })),
    ));

    const now = dependencies.now?.() ?? new Date();
    const markerRateIds = Array.from({ length: 30 * 2 }, (_, index) =>
      `20000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    );
    await tx.rateSnapshot.deleteMany({ where: { id: { in: markerRateIds } } });
    const zeam = await tx.anchor.findUnique({ where: { slug: "zeam" } });
    const moneygram = await tx.anchor.findUnique({ where: { slug: "moneygram" } });
    const cowrie = await tx.anchor.findUnique({ where: { slug: "cowrie" } });
    const brl = await tx.corridor.findUnique({ where: { slug: "usdc-us-brl-br" } });
    const ngn = await tx.corridor.findUnique({ where: { slug: "ngnt-ng-ngn-ng" } });
    if (zeam && moneygram && brl) {
      for (let day = 29; day >= 0; day -= 1) {
        if (day === 12) continue;
        const capturedAt = new Date(now.getTime() - day * 86_400_000);
        await tx.rateSnapshot.createMany({
          data: [
            {
              id: fixedSnapshotId(day, 0),
              anchorId: zeam.id,
              corridorId: brl.id,
              rate: day % 3 === 0 ? "5.42" : "5.40",
              sourceAmount: day % 2 === 0 ? "100" : "100.25",
              destinationAmount: day % 3 === 0 ? "542" : "540",
              fee: day % 4 === 0 ? "1.25" : "0",
              capturedAt,
            },
            ...(day % 5 === 0 ? [{
              id: fixedSnapshotId(day, 1),
              anchorId: moneygram.id,
              corridorId: brl.id,
              rate: "5.39",
              sourceAmount: "100",
              destinationAmount: "539",
              fee: "1",
              capturedAt,
            }] : []),
          ],
          skipDuplicates: true,
        });
      }
    }

    const markerOutcomeIds = [
      ...Array.from({ length: 36 }, (_, index) =>
        `21000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`),
      ...Array.from({ length: 5 }, (_, index) =>
        `21000000-0000-4000-8000-${String(index + 101).padStart(12, "0")}`),
    ];
    await tx.transferOutcome.deleteMany({ where: { id: { in: markerOutcomeIds } } });
    await tx.reputationScore.deleteMany({
      where: { id: { in: [
        "22000000-0000-4000-8000-000000000001",
        "22000000-0000-4000-8000-000000000002",
      ] } },
    });

    if (zeam && brl) {
      await tx.transferOutcome.createMany({
        data: Array.from({ length: 36 }, (_, index) => ({
          id: `21000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
          anchorId: zeam.id,
          corridorId: brl.id,
          status: index % 7 === 0 ? "PARTIAL" as const : "COMPLETED" as const,
          fillRate: index % 7 === 0 ? 0.75 : 1,
          settlementMs: 60000 + (index % 5) * 5000,
          slippage: 0.001 + (index % 3) * 0.0005,
          recordedAt: new Date(now.getTime() - index * 2 * 86_400_000),
        })),
        skipDuplicates: true,
      });
      await tx.reputationScore.upsert({
        where: { anchorId: zeam.id },
        update: {
          compositeScore: 92,
          scoreBand: "AMBER",
          fillRate7d: 0.86,
          fillRate30d: 0.9,
          fillRate90d: 0.86,
          settleP50Ms: 70000,
          settleP95Ms: 80000,
          slippageP50: 0.001,
          slippageP95: 0.002,
          sampleSize: 36,
          state: "OK",
          computedAt: now,
        },
        create: {
          id: "22000000-0000-4000-8000-000000000001",
          anchorId: zeam.id,
          compositeScore: 92,
          scoreBand: "AMBER",
          fillRate7d: 0.86,
          fillRate30d: 0.9,
          fillRate90d: 0.86,
          settleP50Ms: 70000,
          settleP95Ms: 80000,
          slippageP50: 0.001,
          slippageP95: 0.002,
          sampleSize: 36,
          state: "OK",
          computedAt: now,
        },
      });
    }

    if (cowrie && ngn) {
      await tx.transferOutcome.createMany({
        data: Array.from({ length: 5 }, (_, index) => ({
          id: `21000000-0000-4000-8000-${String(index + 101).padStart(12, "0")}`,
          anchorId: cowrie.id,
          corridorId: ngn.id,
          status: index % 2 === 0 ? "COMPLETED" as const : "ERROR" as const,
          fillRate: index % 2 === 0 ? 1 : 0,
          settlementMs: 90000 + index * 10000,
          slippage: 0.002 + index * 0.001,
          recordedAt: new Date(now.getTime() - index * 3 * 86_400_000),
        })),
        skipDuplicates: true,
      });
      await tx.reputationScore.upsert({
        where: { anchorId: cowrie.id },
        update: {
          compositeScore: null,
          scoreBand: null,
          sampleSize: 5,
          state: "INSUFFICIENT_DATA",
          computedAt: now,
        },
        create: {
          id: "22000000-0000-4000-8000-000000000002",
          anchorId: cowrie.id,
          compositeScore: null,
          scoreBand: null,
          sampleSize: 5,
          state: "INSUFFICIENT_DATA",
          computedAt: now,
        },
      });
    }
  });

  console.log("Sample data is MADE UP and must never be used as evidence.");
}

function isLocalPostgresHost(databaseUrl: string): boolean {
  try {
    const url = new URL(databaseUrl);
    const host = url.hostname.toLowerCase();
    return url.protocol.startsWith("postgres") &&
      (host === "localhost" || host === "127.0.0.1" || host === "::1" ||
        host.endsWith(".localhost") || host === "host.docker.internal");
  } catch {
    return false;
  }
}

function fixedSnapshotId(day: number, source: number): string {
  return `20000000-0000-4000-8000-${String(day * 2 + source + 1).padStart(12, "0")}`;
}

async function main(): Promise<void> {
  await fillSampleData();
}

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void main()
    .finally(async () => db.$disconnect())
    .catch((error) => {
      console.error(error instanceof Error ? error.message : "Unable to create sample data.");
      process.exitCode = 1;
    });
}
