import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DATABASE_COMMANDS, resolvePrismaDatasource } from "@/lib/config/prismaDatasource";

const URL = "postgresql://user:pass@127.0.0.1:1/stellarcore";

test("prisma generate works without DATABASE_URL and gets no made-up address", () => {
  assert.deepEqual(resolvePrismaDatasource(undefined, "generate"), {});
  assert.deepEqual(resolvePrismaDatasource("", "generate"), {});
  assert.deepEqual(resolvePrismaDatasource("   ", "generate"), {});
  assert.deepEqual(resolvePrismaDatasource(undefined, undefined), {});
});

test("prisma generate uses DATABASE_URL when it is set", () => {
  assert.deepEqual(resolvePrismaDatasource(URL, "generate"), { datasource: { url: URL } });
});

test("database commands stop clearly without DATABASE_URL", () => {
  for (const command of DATABASE_COMMANDS) {
    assert.throws(
      () => resolvePrismaDatasource(undefined, command),
      (error: Error) =>
        error.message.startsWith(`DATABASE_URL is required for \`prisma ${command}\`.`) &&
        !error.message.includes("postgresql://"),
    );
  }
});

test("database commands use DATABASE_URL when it is set", () => {
  for (const command of DATABASE_COMMANDS) {
    assert.deepEqual(resolvePrismaDatasource(URL, command), { datasource: { url: URL } });
  }
});

test("prisma.config.ts passes the environment and the Prisma command to the helper", () => {
  const source = readFileSync("prisma.config.ts", "utf8");
  assert.match(source, /import "dotenv\/config";/);
  assert.match(source, /from "\.\/lib\/config\/prismaDatasource"/);
  assert.match(source, /\.\.\.resolvePrismaDatasource\(process\.env\.DATABASE_URL, process\.argv\[2\]\)/);
  assert.doesNotMatch(source, /env\("DATABASE_URL"\)/);
  // Prisma loads this file before path aliases exist, so the helper must not use them.
  assert.doesNotMatch(readFileSync("lib/config/prismaDatasource.ts", "utf8"), /from "@\//);
});
