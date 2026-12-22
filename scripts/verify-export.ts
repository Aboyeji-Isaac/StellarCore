import { resolve } from "node:path";
import { parseArgs } from "node:util";

import {
  formatVerificationResult,
  verifyExportPackage,
} from "@/lib/export";

const USAGE = "Usage: npm run verify:export -- --package <DIR> [--json]\n";

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    options: {
      package: { type: "string" },
      json: { type: "boolean" },
    },
    allowPositionals: true,
  });

  const packageDir = values.package ?? positionals[0];
  if (!packageDir) {
    process.stderr.write(USAGE);
    process.exitCode = 1;
    return;
  }

  const result = await verifyExportPackage(resolve(packageDir));
  process.stdout.write(
    values.json
      ? JSON.stringify(result) + "\n"
      : formatVerificationResult(result) + "\n",
  );
  if (!result.ok) process.exitCode = 1;
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : "Export verification failed"}\n`,
  );
  process.exitCode = 1;
});
