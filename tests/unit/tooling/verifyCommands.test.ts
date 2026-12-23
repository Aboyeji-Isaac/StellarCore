import assert from "node:assert/strict";
import test from "node:test";

import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import type { LogLevel } from "@/lib/scheduled/structuredLog";
import { runVerifyLatestRatesCommand, runVerifyReputationCommand } from "@/lib/verify/commands";
import { CommandArgumentError, selectReviewedSlugs } from "@/lib/verify/reviewedSelection";

const ANCHORS = ANCHOR_REGISTRY.map(({ slug }) => slug);
const CORRIDORS = CORRIDOR_REGISTRY.map(({ slug }) => slug);

test("every reviewed item is covered by default", () => {
  assert.deepEqual(selectReviewedSlugs([], "anchor", ANCHORS), ANCHORS);
  assert.deepEqual(selectReviewedSlugs([], "corridor", CORRIDORS), CORRIDORS);
});

test("one item can be selected", () => {
  assert.deepEqual(selectReviewedSlugs(["--anchor", "zeam"], "anchor", ANCHORS), ["zeam"]);
  assert.deepEqual(
    selectReviewedSlugs(["--corridor=usdc-us-brl-br"], "corridor", CORRIDORS),
    ["usdc-us-brl-br"],
  );
});

test("unknown names, missing values and unknown options are refused", () => {
  assert.throws(
    () => selectReviewedSlugs(["--anchor", "nope"], "anchor", ANCHORS),
    (error: unknown) =>
      error instanceof CommandArgumentError &&
      error.message.includes('Unknown anchor "nope"') &&
      ANCHORS.every((slug) => error.message.includes(slug)),
  );
  for (const args of [["--anchor", ""], ["--anchor"], ["--corridor", "zeam"], ["zeam"]]) {
    assert.throws(() => selectReviewedSlugs(args, "anchor", ANCHORS), CommandArgumentError);
  }
});

test("both commands refuse an unknown name before connecting to a database", async () => {
  for (const [run, option] of [
    [runVerifyReputationCommand, "--anchor"],
    [runVerifyLatestRatesCommand, "--corridor"],
  ] as const) {
    const lines: [LogLevel, string][] = [];
    const exitCode = await run([option, "nope"], { write: (level, line) => lines.push([level, line]) });
    assert.equal(exitCode, 1);
    assert.equal(lines.length, 1);
    assert.equal(lines[0][0], "error");
    assert.equal(JSON.parse(lines[0][1]).code, "INVALID_ARGUMENTS");
  }
});
