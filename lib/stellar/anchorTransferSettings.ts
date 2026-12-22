import type { Sep24InfoReadResult } from "@/lib/stellar/sep24Info";

/**
 * Saves the result of reading an anchor's SEP-24 `/info` file (#905).
 * A valid read replaces the saved settings and their time; any other result
 * only records the attempt, so the last saved settings and their age remain.
 */
export async function saveAnchorTransferSettings(
  slug: string,
  result: Sep24InfoReadResult,
  attemptedAt: Date,
): Promise<void> {
  const { db } = await import("@/lib/dbClient");
  await db.anchor.update({
    where: { slug },
    data: result.status === "recorded"
      ? {
          publishedTransferSettings: result.settings,
          publishedTransferSettingsRecordedAt: attemptedAt,
          publishedTransferSettingsLastStatus: "recorded",
          publishedTransferSettingsAttemptAt: attemptedAt,
        }
      : {
          publishedTransferSettingsLastStatus: result.status,
          publishedTransferSettingsAttemptAt: attemptedAt,
        },
  });
}
