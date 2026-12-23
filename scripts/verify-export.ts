import { runVerifyExportCommand } from "@/lib/export/commands";

async function main(): Promise<void> {
  const result = await runVerifyExportCommand(process.argv.slice(2));
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.exitCode;
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Export verification failed"}\n`);
  process.exitCode = 1;
});
