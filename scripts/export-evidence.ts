import "dotenv/config";

import { closeExportDatabase, runExportEvidenceCommand } from "@/lib/export/commands";

async function main(): Promise<void> {
  const result = await runExportEvidenceCommand(process.argv.slice(2));
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.exitCode;
  // Only a successful export is certain to have opened the database client.
  if (result.exported) await closeExportDatabase();
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Evidence export failed"}\n`);
  process.exitCode = 1;
});
