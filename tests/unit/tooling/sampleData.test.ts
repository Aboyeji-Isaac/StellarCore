import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fillSampleData, type SampleDataDependencies } from "../../../scripts/sample-data";
import { ANCHOR_REGISTRY } from "@/constants/anchors";

type Row = Record<string, unknown> & { id: string };

/** In-memory stand-in for the Prisma calls sample-data makes. Duplicate ids throw. */
function fakeDatabase(seed: Partial<Record<"rateSnapshot" | "transferOutcome" | "reputationScore", Row[]>> = {}) {
  let writes = 0;
  const bySlug = (name: string) => {
    const rows = new Map<string, Row>();
    return {
      rows,
      upsert: async ({ where, update, create }: { where: { slug: string }; update: object; create: Row }) => {
        writes += 1;
        const existing = rows.get(where.slug);
        const next = existing ? { ...existing, ...update } : { ...create, id: create.id ?? `${name}-${where.slug}` };
        rows.set(where.slug, next);
        return next;
      },
      findUnique: async ({ where }: { where: { slug: string } }) => rows.get(where.slug) ?? null,
    };
  };
  const byId = (initial: Row[] = []) => {
    const rows = new Map(initial.map((row) => [row.id, row]));
    return {
      rows,
      count: async () => rows.size,
      findMany: async () => [...rows.values()].map((row) => ({ id: row.id })),
      deleteMany: async ({ where }: { where: { id?: { in: string[] }; anchorId?: unknown } }) => {
        writes += 1;
        for (const id of where.id?.in ?? []) rows.delete(id);
        return { count: 0 };
      },
      createMany: async ({ data }: { data: Row[] }) => {
        writes += 1;
        for (const row of data) {
          if (rows.has(row.id)) throw new Error(`duplicate id ${row.id}`);
          rows.set(row.id, row);
        }
        return { count: data.length };
      },
      upsert: async ({ where, update, create }: { where: { anchorId: string }; update: Row; create: Row }) => {
        writes += 1;
        // Mirror the reputation_scores_score_band_threshold_chk database rule.
        for (const row of [create, update]) {
          const score = row.compositeScore as number | null | undefined;
          const band = row.scoreBand as string | null | undefined;
          if (score == null || band == null) continue;
          const expected = score >= 95 ? "GREEN" : score >= 80 ? "AMBER" : "RED";
          if (band !== expected) throw new Error(`score ${score} must use band ${expected}, not ${band}`);
        }
        const existing = [...rows.values()].find((row) => row.anchorId === where.anchorId);
        const next = existing ? { ...existing, ...update } : { ...create, anchorId: where.anchorId };
        rows.set(next.id, next);
        return next;
      },
    };
  };
  const links = new Set<string>();
  const database = {
    anchor: bySlug("anchor"),
    corridor: bySlug("corridor"),
    anchorCorridor: {
      upsert: async ({ where }: { where: { anchorId_corridorId: { anchorId: string; corridorId: string } } }) => {
        writes += 1;
        links.add(`${where.anchorId_corridorId.anchorId}:${where.anchorId_corridorId.corridorId}`);
      },
    },
    rateSnapshot: byId(seed.rateSnapshot),
    transferOutcome: byId(seed.transferOutcome),
    reputationScore: byId(seed.reputationScore),
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(database),
  };
  return { database, links, writes: () => writes };
}

const NOW = () => new Date("2026-12-21T12:00:00.000Z");
const LOCAL = "postgresql://stellarcore:stellarcore@localhost:5432/stellarcore";

function deps(database: unknown, overrides: Partial<SampleDataDependencies> = {}): SampleDataDependencies {
  return {
    database: database as SampleDataDependencies["database"],
    now: NOW,
    runtimeEnvironment: "development",
    databaseEnvironment: "development",
    databaseUrl: LOCAL,
    ...overrides,
  };
}

function quietly<T>(fn: () => Promise<T>): Promise<T> {
  const log = console.log;
  console.log = () => undefined;
  return fn().finally(() => { console.log = log; });
}

test("a first run fills anchors, corridors, rates and reputation", async () => {
  const fake = fakeDatabase();
  await quietly(() => fillSampleData(deps(fake.database)));
  assert.equal(fake.database.anchor.rows.size, ANCHOR_REGISTRY.length);
  assert.ok(fake.database.corridor.rows.size > 0);
  assert.ok(fake.links.size > 0);
  assert.ok(fake.database.rateSnapshot.rows.size >= 30);
  assert.ok(fake.database.transferOutcome.rows.size > 0);
  assert.equal(fake.database.reputationScore.rows.size, 2);
});

test("a second run creates no duplicates", async () => {
  const fake = fakeDatabase();
  await quietly(() => fillSampleData(deps(fake.database)));
  const counts = () => [
    fake.database.rateSnapshot.rows.size,
    fake.database.transferOutcome.rows.size,
    fake.database.reputationScore.rows.size,
    fake.database.anchor.rows.size,
    fake.links.size,
  ];
  const first = counts();
  await quietly(() => fillSampleData(deps(fake.database)));
  assert.deepEqual(counts(), first);
});

test("the data is the same on every run apart from dates", async () => {
  const strip = (rows: Map<string, Row>) =>
    [...rows.values()]
      .map((row) => JSON.stringify(row).replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/g, "<date>"))
      .sort();
  const one = fakeDatabase();
  const two = fakeDatabase();
  await quietly(() => fillSampleData(deps(one.database)));
  await quietly(() => fillSampleData(deps(two.database, { now: () => new Date("2027-03-01T00:00:00.000Z") })));
  assert.deepEqual(strip(one.database.rateSnapshot.rows), strip(two.database.rateSnapshot.rows));
  assert.deepEqual(strip(one.database.transferOutcome.rows), strip(two.database.transferOutcome.rows));
});

for (const [label, overrides] of [
  ["a production database stamp", { databaseEnvironment: "production" }],
  ["a preview database stamp", { databaseEnvironment: "preview" }],
  ["a production runtime", { runtimeEnvironment: "production" }],
  ["a remote database host", { databaseUrl: "postgresql://u:p@db.example.com:5432/stellarcore" }],
  ["a missing database address", { databaseUrl: "" }],
] as const) {
  test(`${label} is refused before any write`, async () => {
    const fake = fakeDatabase();
    await assert.rejects(() => quietly(() => fillSampleData(deps(fake.database, overrides as Partial<SampleDataDependencies>))));
    assert.equal(fake.writes(), 0);
  });
}

test("a database with data sample:data did not create is refused before any write", async () => {
  for (const seed of [
    { rateSnapshot: [{ id: "99999999-0000-4000-8000-000000000001" }] },
    { transferOutcome: [{ id: "99999999-0000-4000-8000-000000000002" }] },
    { reputationScore: [{ id: "99999999-0000-4000-8000-000000000003", anchorId: "x" }] },
  ]) {
    const fake = fakeDatabase(seed);
    await assert.rejects(() => quietly(() => fillSampleData(deps(fake.database))), /not created by sample:data/);
    assert.equal(fake.writes(), 0);
  }
});

test("the command is documented as made up and contacts no anchor", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string> };
  assert.equal(pkg.scripts["sample:data"], "tsx scripts/sample-data.ts");
  const source = readFileSync("scripts/sample-data.ts", "utf8");
  assert.match(source, /MADE UP and must never be used as evidence/);
  // Only registry values are stored; nothing is fetched and no network module is imported.
  assert.doesNotMatch(source, /fetch\(|outboundEgress|from "@\/lib\/stellar|node:https?|node:net/);
  assert.match(readFileSync("README.md", "utf8"), /sample:data/);
});
