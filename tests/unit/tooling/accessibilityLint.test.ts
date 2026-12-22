import assert from "node:assert/strict";
import test from "node:test";
import { ESLint } from "eslint";

// Lints small snippets with the project's real configuration (#899).
async function ruleIds(code: string): Promise<string[]> {
  const eslint = new ESLint({ cwd: process.cwd() });
  const [result] = await eslint.lintText(code, { filePath: "components/LintFixture.tsx" });
  return result.messages.map((message) => message.ruleId ?? "");
}

test("deliberate accessibility mistakes are reported", { timeout: 120_000 }, async () => {
  const cases: [string, string][] = [
    ['export function A() { return <img src="/a.png" />; }', "jsx-a11y/alt-text"],
    ["export function A() { return <div onClick={() => {}}>Open</div>; }", "jsx-a11y/click-events-have-key-events"],
    ['export function A() { return <a href="/docs" />; }', "jsx-a11y/anchor-has-content"],
    ['export function A() { return <h2 role="button">Group</h2>; }', "jsx-a11y/no-noninteractive-element-to-interactive-role"],
    ["export function A() { return <p tabIndex={0}>Text</p>; }", "jsx-a11y/no-noninteractive-tabindex"],
    ['export function A() { return <button type="button" role="button">Save</button>; }', "jsx-a11y/no-redundant-roles"],
  ];
  for (const [code, rule] of cases) {
    assert.ok((await ruleIds(code)).includes(rule), `${rule} should report: ${code}`);
  }
});

test("the allowed patterns stay allowed", { timeout: 120_000 }, async () => {
  const allowed = [
    'export function A() { return <div role="region" aria-label="Rates table" tabIndex={0}><table><tbody><tr><td>1</td></tr></tbody></table></div>; }',
    'export function A() { return <ul role="list"><li>One</li></ul>; }',
  ];
  for (const code of allowed) {
    const ids = await ruleIds(code);
    assert.deepEqual(ids.filter((id) => id.startsWith("jsx-a11y/")), [], code);
  }
});
