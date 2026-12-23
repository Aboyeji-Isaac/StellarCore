import "dotenv/config";

import { createStructuredLogger } from "@/lib/scheduled/structuredLog";
import { closeVerifyDatabase, runVerifyReputationCommand } from "@/lib/verify/commands";

const logger = createStructuredLogger("verify-reputation");

async function main(): Promise<void> {
  try {
    process.exitCode = await runVerifyReputationCommand(process.argv.slice(2), { logger });
  } finally {
    await closeVerifyDatabase();
  }
}

main().catch(() => {
  logger.error("Reputation evaluation failed", { code: "VERIFICATION_FAILURE" });
  process.exitCode = 1;
});
