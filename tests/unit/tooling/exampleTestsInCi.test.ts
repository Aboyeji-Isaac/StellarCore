import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("CI runs the Node.js and Python example client tests in the required job (#903)", () => {
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  const job = ci.slice(ci.indexOf("name: Lint, typecheck, test, build"));
  assert.match(job, /- name: Run Node\.js example client tests\n\s+working-directory: examples\/public-readonly-api\n\s+run: node --test\n/);
  assert.match(job, /- name: Run Python example client tests\n(?:\s+#.*\n)?\s+working-directory: examples\/python-public-api\n\s+run: python3 -m unittest -v test_client\n/);
  assert.doesNotMatch(ci, /pip install|setup-python/, "the Python examples use only the standard library");
});

test("the example tests use mocks and never a live server", () => {
  const node = readFileSync("examples/public-readonly-api/test/public-readonly-api.test.js", "utf8");
  const python = readFileSync("examples/python-public-api/test_client.py", "utf8");
  assert.match(node, /mockFetch/);
  assert.match(python, /@patch\("urllib\.request\.urlopen"\)/);
});
