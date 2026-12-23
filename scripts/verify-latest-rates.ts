import "dotenv/config";

import { closeVerifyDatabase, runVerifyLatestRatesCommand } from "@/lib/verify/commands";

async function main(): Promise<void> {
  try {
    process.exitCode = await runVerifyLatestRatesCommand(process.argv.slice(2), {
      write: (level, text) => (level === "error" ? console.error(text) : console.log(text)),
    });
  } finally {
    await closeVerifyDatabase();
  }
}

main().catch(() => {
  process.exitCode = 1;
});
