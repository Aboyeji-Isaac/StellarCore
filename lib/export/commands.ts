import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { createPrismaExportDependencies, exportEvidence } from "@/lib/export/export";
import type { ExportDependencies } from "@/lib/export/types";
import { formatVerificationResult, verifyExportPackage } from "@/lib/export/verify";

export const EXPORT_EVIDENCE_USAGE =
  "Usage: npm run export:evidence -- --start <ISO> --end <ISO> --output <DIR> [--anchor <slug>] [--corridor <slug>] [--exported-by <name>]\n";
export const VERIFY_EXPORT_USAGE = "Usage: npm run verify:export -- --package <DIR> [--json]\n";

export type CommandResult = Readonly<{
  /** 0 on success, otherwise 1. */
  exitCode: 0 | 1;
  /** Exactly what the command prints, line endings included. */
  stdout: string;
  stderr: string;
}>;

const failed = (stderr: string, stdout = ""): CommandResult => ({ exitCode: 1, stdout, stderr });
const message = (error: unknown, fallback: string) =>
  `${error instanceof Error ? error.message : fallback}\n`;

export type ExportEvidenceCommandOptions = Readonly<{
  env?: Readonly<Record<string, string | undefined>>;
  dependencies?: ExportDependencies;
}>;

/**
 * Everything `npm run export:evidence` does apart from reading the process
 * arguments and closing the database, so tests can run it in-process.
 * `exported` says whether an export succeeded, and so opened the database.
 */
export async function runExportEvidenceCommand(
  args: readonly string[],
  { env = process.env, dependencies }: ExportEvidenceCommandOptions = {},
): Promise<CommandResult & Readonly<{ exported: boolean }>> {
  try {
    const { values } = parseArgs({
      args: [...args],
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
      return { ...failed(EXPORT_EVIDENCE_USAGE), exported: false };
    }

    const result = await exportEvidence(
      dependencies ?? createPrismaExportDependencies(),
      {
        timeRange: { start: values.start, end: values.end },
        ...(values.anchor ? { anchorSlugs: values.anchor } : {}),
        ...(values.corridor ? { corridorSlugs: values.corridor } : {}),
      },
      resolve(values.output),
      values["exported-by"] ?? env.USER ?? "unknown",
    );

    const stdout = JSON.stringify(result) + "\n";
    return result.ok
      ? { exitCode: 0, stdout, stderr: "", exported: true }
      : { ...failed("", stdout), exported: false };
  } catch (error) {
    return { ...failed(message(error, "Evidence export failed")), exported: false };
  }
}

/** Closes the database client and its pool, which would otherwise keep the process alive. */
export async function closeExportDatabase(): Promise<void> {
  const { db, getDatabasePool } = await import("@/lib/dbClient");
  await db.$disconnect();
  await getDatabasePool().end();
}

/** Everything `npm run verify:export` does apart from reading the process arguments. */
export async function runVerifyExportCommand(args: readonly string[]): Promise<CommandResult> {
  try {
    const { values, positionals } = parseArgs({
      args: [...args],
      options: {
        package: { type: "string" },
        json: { type: "boolean" },
      },
      allowPositionals: true,
    });

    const packageDir = values.package ?? positionals[0];
    if (!packageDir) return failed(VERIFY_EXPORT_USAGE);

    const result = await verifyExportPackage(resolve(packageDir));
    const stdout = values.json
      ? JSON.stringify(result) + "\n"
      : formatVerificationResult(result) + "\n";
    return result.ok ? { exitCode: 0, stdout, stderr: "" } : failed("", stdout);
  } catch (error) {
    return failed(message(error, "Export verification failed"));
  }
}
