import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import {
  closeExportDatabase,
  runExportEvidenceCommand,
  runVerifyExportCommand,
} from "@/lib/export/commands";

const DATABASE_INTEGRATION_ENABLED = process.env.RUN_DATABASE_INTEGRATION === "1";

after(async () => {
  if (DATABASE_INTEGRATION_ENABLED) await closeExportDatabase();
});

test("export:evidence writes a package that verify:export accepts", {
  skip: !DATABASE_INTEGRATION_ENABLED,
}, async () => {
  const dir = await mkdtemp(join(tmpdir(), "stellarcore-export-command-"));
  try {
    const exported = await runExportEvidenceCommand([
      "--start", "2026-09-01T00:00:00Z",
      "--end", "2026-10-01T00:00:00Z",
      "--output", dir,
      "--exported-by", "database-test",
    ]);
    assert.equal(exported.exitCode, 0, exported.stderr);
    assert.equal(JSON.parse(exported.stdout).ok, true);
    assert.equal(exported.exported, true);

    const verified = await runVerifyExportCommand(["--package", dir, "--json"]);
    assert.equal(verified.exitCode, 0, verified.stderr);
    assert.equal(JSON.parse(verified.stdout).ok, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
