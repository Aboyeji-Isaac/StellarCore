import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkFromFiles, checkPrTarget, readMaintainers } from "../../../scripts/ci/check-pr-target.mjs";

const CONFIG = ".github/pr-participant-guard.json";
const dryRun = (name: string) => checkFromFiles({ eventPath: `tests/fixtures/pr-target/${name}.json`, configPath: CONFIG });

test("dry runs with saved event data: contributors must target contributions", () => {
  assert.equal(dryRun("contributor-to-contributions").ok, true);
  for (const name of ["contributor-to-development", "contributor-to-main"]) {
    const result = dryRun(name);
    assert.equal(result.ok, false, name);
    assert.match(result.message, /contributor pull requests must target `contributions`/);
    assert.match(result.message, /select Edit next to the title/);
    assert.match(result.message, /choose `contributions`/);
  }
});

test("dry runs with saved event data: maintainer promotions pass", () => {
  assert.equal(dryRun("maintainer-promotion-to-development").ok, true);
  assert.equal(dryRun("maintainer-promotion-to-main").ok, true);
});

test("maintainers come from pr-participant-guard.json, case-insensitively", () => {
  const maintainers = readMaintainers(readFileSync(CONFIG, "utf8"));
  assert.ok(maintainers.includes("aboyeji-isaac"));
  assert.equal(checkPrTarget({ baseRef: "development", author: "ABOYEJI-ISAAC", maintainers }).ok, true);
  assert.equal(checkPrTarget({ baseRef: "development", author: "someone-else", maintainers }).ok, false);
  assert.throws(() => readMaintainers('{"maintainers": [""]}'));
  assert.throws(() => readMaintainers("{}"));
});

test("an event that is not a pull request is reported, not passed", () => {
  assert.throws(() => checkFromFiles({ eventPath: CONFIG, configPath: CONFIG }), /does not describe a pull request/);
});

test("the workflow only reads, never runs pull request code, and uses a new job name", () => {
  const workflow = readFileSync(".github/workflows/pr-target-branch.yml", "utf8");
  assert.match(workflow, /^on:\n  pull_request:\n/m);
  assert.doesNotMatch(workflow, /pull_request_target:/);
  assert.match(workflow, /^permissions:\n  contents: read\n\n/m);
  assert.match(workflow, /ref: \$\{\{ github\.event\.pull_request\.base\.sha \}\}/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /actions\/checkout@[0-9a-f]{40}/);
  assert.doesNotMatch(workflow, /secrets\.|GITHUB_TOKEN|gh pr|issues: write|pull-requests: write/);
  assert.match(workflow, /name: Check pull request target branch/);
  for (const required of ["Lint, typecheck, test, build", "Scan untrusted PR changes"]) {
    assert.doesNotMatch(workflow, new RegExp(`name: ${required}`));
  }
});
