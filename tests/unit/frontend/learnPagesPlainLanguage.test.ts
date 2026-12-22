import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { MIN_FRESH_SOURCES, RATE_FRESHNESS_THRESHOLD_MS } from "@/constants/rates";
import {
  MIN_REPUTATION_OUTCOMES,
  REPUTATION_BANDS,
  REPUTATION_METRICS_WINDOW_DAYS,
  REPUTATION_OUTCOME_WINDOW_DAYS,
  REPUTATION_WEIGHTS,
} from "@/constants/reputation";

const EVIDENCE_STATES_PATH = path.resolve(
  process.cwd(),
  "app/learn/evidence-states/page.tsx",
);
const REPUTATION_METHODOLOGY_PATH = path.resolve(
  process.cwd(),
  "app/learn/reputation-methodology/page.tsx",
);

test("learn pages do not rely on null in visible copy", () => {
  const evidenceSource = readFileSync(EVIDENCE_STATES_PATH, "utf8");
  const reputationSource = readFileSync(REPUTATION_METHODOLOGY_PATH, "utf8");

  assert.equal(/\bnull\b/i.test(evidenceSource), false);
  assert.equal(/\bnull\b/i.test(reputationSource), false);
});

test("evidence-states page uses rate threshold constants", () => {
  const source = readFileSync(EVIDENCE_STATES_PATH, "utf8");

  assert.match(source, /MIN_FRESH_SOURCES/);
  assert.match(source, /RATE_FRESHNESS_THRESHOLD_MS/);
  assert.equal(typeof MIN_FRESH_SOURCES, "number");
  assert.equal(typeof RATE_FRESHNESS_THRESHOLD_MS, "number");
});

test("reputation-methodology page uses reputation threshold constants", () => {
  const source = readFileSync(REPUTATION_METHODOLOGY_PATH, "utf8");

  assert.match(source, /MIN_REPUTATION_OUTCOMES/);
  assert.match(source, /REPUTATION_OUTCOME_WINDOW_DAYS/);
  assert.match(source, /REPUTATION_METRICS_WINDOW_DAYS/);
  assert.match(source, /REPUTATION_BANDS/);
  assert.match(source, /REPUTATION_WEIGHTS/);
  assert.equal(typeof MIN_REPUTATION_OUTCOMES, "number");
  assert.equal(typeof REPUTATION_OUTCOME_WINDOW_DAYS, "number");
  assert.equal(typeof REPUTATION_METRICS_WINDOW_DAYS, "number");
  assert.equal(typeof REPUTATION_BANDS.greenMinimum, "number");
  assert.equal(typeof REPUTATION_BANDS.amberMinimum, "number");
  assert.equal(typeof REPUTATION_WEIGHTS.availability, "number");
});
