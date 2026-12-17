import { fileURLToPath } from "node:url";

import { checkBackup } from "@/lib/backup/checkBackup";
import { formatBackupCheckReport } from "@/lib/backup/report";

/**
 * Operator entry point: `npm run backup:check -- <file>`. It loads no .env file
 * and never reads DATABASE_URL, so it cannot pick up an application database.
 *
 * Exit codes:
 *   0  the backup restored and passed every check
 *   1  a check failed, could not run, or the temporary database was left behind
 */
async function main(): Promise<void> {
  const [file, ...extra] = process.argv.slice(2);
  if (!file || extra.length > 0) {
    console.error("Usage: npm run backup:check -- <file>");
    process.exitCode = 1;
    return;
  }

  // The first signal stops the check but still removes the temporary database.
  const controller = new AbortController();
  for (const name of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(name, () => controller.abort());
  }

  const report = await checkBackup(file, {
    serverUrl: process.env.BACKUP_CHECK_SERVER_URL,
    migrationsDirectory: fileURLToPath(new URL("../prisma/migrations", import.meta.url)),
    signal: controller.signal,
  });
  console.log(formatBackupCheckReport(report));
  if (!report.ok) process.exitCode = 1;
}

main().catch(() => {
  console.error("Backup check: FAIL\n  - The check stopped unexpectedly.");
  process.exitCode = 1;
});
