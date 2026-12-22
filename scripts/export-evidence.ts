import "dotenv/config";

import { resolve } from "node:path";
import { parseArgs } from "node:util";

import {
  createPrismaExportDependencies,
  exportEvidence,
} from "@/lib/export";

const USAGE =
  "Usage: npm run export:evidence -- --start <ISO> --end <ISO> --output <DIR> [--anchor <slug>] [--corridor <slug>] [--exported-by <name>]\n";

async function main(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      start: { type: "string" },
      end: { type: "string" },
      anchor: { type: "string", multiple: true },
      corridor: { type: "string", multiple: true },
      output: { type: "string" },
      "exported-by": { type: "string" },
    },
  });

  if (!values.start || !values.end || !values.output) {
    process.stderr.write(USAGE);
    process.exitCode = 1;
    return;
  }

  const result = await exportEvidence(
    createPrismaExportDependencies(),
    {
      timeRange: { start: values.start, end: values.end },
      ...(values.anchor ? { anchorSlugs: values.anchor } : {}),
      ...(values.corridor ? { corridorSlugs: values.corridor } : {}),
    },
    resolve(values.output),
    values["exported-by"] ?? process.env.USER ?? "unknown",
  );

  process.stdout.write(JSON.stringify(result) + "\n");
  if (!result.ok) {
    process.exitCode = 1;
    return;
  }

  // Only a successful export is certain to have opened the database client.
  const { db, getDatabasePool } = await import("@/lib/dbClient");
  await db.$disconnect();
  // Prisma leaves the pool open, which would keep the process alive until idle connections time out.
  await getDatabasePool().end();
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : "Evidence export failed"}\n`,
  );
  process.exitCode = 1;
});
