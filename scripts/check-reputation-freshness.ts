import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

import {
  checkReputationFreshness,
  STELLARCORE_SITE_URL,
  type ReputationFreshnessCheckOptions,
  type ReputationFreshnessCheckResult,
} from "@/lib/monitoring/reputationFreshness";

export type FreshnessCliOptions = Readonly<{
  argv?: readonly string[];
  env?: Readonly<Record<string, string | undefined>>;
  checkOptions?: ReputationFreshnessCheckOptions;
  writeStdout?: (text: string) => void;
  writeOutputFile?: (path: string, content: string) => Promise<void>;
}>;

export function parseFreshnessCliArgs(argv: readonly string[]): Readonly<{
  outputPath?: string;
  siteUrl?: string;
}> {
  let outputPath: string | undefined;
  let siteUrl: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--output") {
      outputPath = argv[index + 1];
      index += 1;
    } else if (arg === "--site-url") {
      siteUrl = argv[index + 1];
      index += 1;
    }
  }

  return Object.freeze({
    ...(outputPath ? { outputPath } : {}),
    ...(siteUrl ? { siteUrl } : {}),
  });
}

export async function runReputationFreshnessCli(
  options: FreshnessCliOptions = {},
): Promise<ReputationFreshnessCheckResult> {
  const parsedArgs = parseFreshnessCliArgs(options.argv ?? process.argv.slice(2));
  const env = options.env ?? process.env;
  const configuredSiteUrl =
    parsedArgs.siteUrl?.trim() ||
    env.STELLARCORE_SITE_URL?.trim() ||
    STELLARCORE_SITE_URL;

  const result = await checkReputationFreshness({
    ...options.checkOptions,
    siteUrl: configuredSiteUrl,
  });

  const serialized = `${JSON.stringify(result, null, 2)}\n`;
  const writeStdout =
    options.writeStdout ?? ((text: string) => process.stdout.write(text));
  writeStdout(serialized);

  if (parsedArgs.outputPath) {
    const persist =
      options.writeOutputFile ??
      ((path: string, content: string) => writeFile(path, content, "utf8"));
    await persist(parsedArgs.outputPath, serialized);
  }

  return result;
}

const entrypoint = process.argv[1];
if (entrypoint && import.meta.url === pathToFileURL(entrypoint).href) {
  void runReputationFreshnessCli().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Reputation freshness check failed: ${message}\n`);
    process.exitCode = 1;
  });
}
