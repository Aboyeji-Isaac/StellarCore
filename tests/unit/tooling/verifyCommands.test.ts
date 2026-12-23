import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import test from "node:test";

import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import {
  CommandArgumentError,
  selectReviewedSlugs,
} from "../../../scripts/reviewed-selection";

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

test("both commands refuse an unknown name before connecting to a database", () => {
  for (const [script, option] of [
    ["verify-reputation.ts", "--anchor"],
    ["verify-latest-rates.ts", "--corridor"],
  ] as const) {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [join("node_modules", "tsx", "dist", "cli.mjs"), join("scripts", script), option, "nope"],
      { encoding: "utf8", env: { ...process.env, DATABASE_URL: "" } },
    );
    assert.equal(status, 1);
    assert.equal(stdout, "");
    assert.equal(JSON.parse(stderr).code, "INVALID_ARGUMENTS");
  }
});
