import { fileURLToPath } from "node:url";

import { runBackupCheckCommand } from "@/lib/backup/command";

/**
 * Operator entry point: `npm run backup:check -- <file>`. It loads no .env file
 * and never reads DATABASE_URL, so it cannot pick up an application database.
 *
 * Exit codes:
 *   0  the backup restored and passed every check
 *   1  a check failed, could not run, or the temporary database was left behind
 */
async function main(): Promise<void> {
  // The first signal stops the check but still removes the temporary database.
  const controller = new AbortController();
  for (const name of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(name, () => controller.abort());
  }

  const result = await runBackupCheckCommand(process.argv.slice(2), {
    env: process.env,
    migrationsDirectory: fileURLToPath(new URL("../prisma/migrations", import.meta.url)),
    signal: controller.signal,
  });
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.exitCode;
}

main().catch(() => {
  console.error("Backup check: FAIL\n  - The check stopped unexpectedly.");
  process.exitCode = 1;
});
