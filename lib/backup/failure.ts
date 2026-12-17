import type { BackupCheckFailure, BackupCheckFailureCode } from "@/types/backup";

/** Carries only a code and reviewed names, never a driver or pg_restore message. */
export class BackupCheckError extends Error {
  readonly failure: BackupCheckFailure;

  constructor(
    code: BackupCheckFailureCode,
    details: Readonly<Omit<BackupCheckFailure, "code">> = {},
  ) {
    super(code);
    this.name = "BackupCheckError";
    this.failure = Object.freeze({ code, ...details });
  }
}
