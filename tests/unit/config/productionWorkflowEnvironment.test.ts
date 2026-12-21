import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { validateRuntimeConfig } from "@/lib/config/runtimeConfig";

/**
 * Operator scripts load lib/dbClient.ts, which validates the whole production
 * configuration. A workflow step that omits a required setting fails only when
 * a maintainer runs it against production, so it is checked here instead.
 */
const STEPS = [
  { workflow: "deploy-production-migrations.yml", script: "stamp:environment" },
  { workflow: "bootstrap-production-registry.yml", script: "bootstrap:registry" },
] as const;

function stepEnvironment(workflow: string, script: string): Record<string, string> {
  const source = readFileSync(join(process.cwd(), ".github/workflows", workflow), "utf8");
  const steps = source.split(/^ {6}- /m).slice(1);
  const matching = steps.filter((step) => step.split("\n").some((line) => line.trim() === `run: npm run ${script}`));
  assert.equal(matching.length, 1, `${workflow} must run ${script} in exactly one step`);

  const block = matching[0]!.split(/^ {8}env:\n/m)[1] ?? "";
  const environment: Record<string, string> = {};
  for (const line of block.split("\n")) {
    const entry = /^ {10}([A-Z_]+): (.+)$/.exec(line);
    if (entry) environment[entry[1]!] = entry[2]!;
  }
  return environment;
}

for (const { workflow, script } of STEPS) {
  test(`${workflow} gives ${script} a valid production configuration`, () => {
    const environment = stepEnvironment(workflow, script);
    assert.equal(environment.DATABASE_URL, "${{ secrets.DATABASE_URL }}");

    const result = validateRuntimeConfig({
      ...environment,
      DATABASE_URL: "postgresql://user:password@db.example.com:5432/stellarcore",
    });
    assert.equal(result.ok, true, JSON.stringify(result));
    if (result.ok) assert.equal(result.config.environment, "production");
  });

  test(`${workflow} uses no secret except DATABASE_URL for ${script}`, () => {
    const secrets = Object.entries(stepEnvironment(workflow, script))
      .filter(([, value]) => value.includes("secrets."))
      .map(([name]) => name);
    assert.deepEqual(secrets, ["DATABASE_URL"]);
  });
}

test("the stamp step labels the same environment it runs as", () => {
  const environment = stepEnvironment("deploy-production-migrations.yml", "stamp:environment");
  assert.equal(environment.STELLARCORE_STAMP_ENVIRONMENT, environment.STELLARCORE_ENVIRONMENT);
});
