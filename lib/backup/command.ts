import { checkBackup } from "@/lib/backup/checkBackup";
import { formatBackupCheckReport } from "@/lib/backup/report";

export const BACKUP_CHECK_USAGE = "Usage: npm run backup:check -- <file>";
const UNEXPECTED_STOP = "Backup check: FAIL\n  - The check stopped unexpectedly.";

export type BackupCheckCommandOptions = Readonly<{
  /** Only BACKUP_CHECK_SERVER_URL is read from it. DATABASE_URL never is. */
  env: Readonly<Record<string, string | undefined>>;
  migrationsDirectory: string;
  signal?: AbortSignal;
}>;

export type BackupCheckCommandResult = Readonly<{
  /** 0 when the backup restored and passed every check, otherwise 1. */
  exitCode: 0 | 1;
  /** Exactly what the command prints, line endings included. */
  stdout: string;
  stderr: string;
}>;

/**
 * Everything `npm run backup:check` does apart from reading the process
 * arguments and signals, so the tests can run it without starting a program.
 */
export async function runBackupCheckCommand(
  args: readonly string[],
  { env, migrationsDirectory, signal }: BackupCheckCommandOptions,
): Promise<BackupCheckCommandResult> {
  const [file, ...extra] = args;
  if (!file || extra.length > 0) {
    return { exitCode: 1, stdout: "", stderr: `${BACKUP_CHECK_USAGE}\n` };
  }
  try {
    const report = await checkBackup(file, {
      serverUrl: env.BACKUP_CHECK_SERVER_URL,
      migrationsDirectory,
      signal,
    });
    return { exitCode: report.ok ? 0 : 1, stdout: `${formatBackupCheckReport(report)}\n`, stderr: "" };
  } catch {
    return { exitCode: 1, stdout: "", stderr: `${UNEXPECTED_STOP}\n` };
  }
}
