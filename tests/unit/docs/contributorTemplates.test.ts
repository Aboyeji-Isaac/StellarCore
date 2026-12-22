import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(path, "utf8");

test("the pull request template covers the issue, changes, tests, screenshots and checklist", () => {
  const template = read(".github/pull_request_template.md");
  for (const heading of ["## Issue", "## What changed", "## How it was tested", "## Screenshots", "## Checklist"]) {
    assert.ok(template.includes(heading), heading);
  }
  assert.match(template, /Closes #/);
  assert.match(template, /targets `contributions`/);
  assert.match(template, /read-only: no payments, wallets, signing, keys, firm quotes or advice/);
  assert.match(template, /no secrets/);
  assert.match(template, /only what the issue asks/);
  assert.ok(template.split("\n").length <= 40, "short enough to fill in quickly");
});

test("the bug report form asks for steps, results, location and browser, and no personal details", () => {
  const source = read(".github/ISSUE_TEMPLATE/bug-report.yml");
  assert.match(source, /^name: Report a bug$/m);
  const ids = [...source.matchAll(/^    id: (\S+)$/gm)].map((match) => match[1]);
  assert.deepEqual(ids, ["location", "steps", "expected", "actual", "browser"]);
  const text = read(".github/ISSUE_TEMPLATE/bug-report.yml").toLowerCase();
  for (const field of ["email", "phone", "address", "wallet address", "account"]) {
    assert.ok(!ids.some((id) => id?.includes(field)), `no ${field} field`);
  }
  assert.match(text, /do not open a public issue/);
});

test("vulnerabilities go to private reporting and existing templates remain", () => {
  const config = read(".github/ISSUE_TEMPLATE/config.yml");
  assert.deepEqual(
    [...config.matchAll(/^    url: (\S+)$/gm)].map((match) => match[1]),
    ["https://github.com/Aboyeji-Isaac/StellarCore/security/advisories/new"],
  );
  for (const file of ["add-anchor.md", "add-corridor.md", "report-incorrect-data.md"]) {
    assert.ok(existsSync(`.github/ISSUE_TEMPLATE/${file}`), file);
  }
  assert.match(read("docs/CONTRIBUTING.md"), /\.github\/pull_request_template\.md/);
});
