import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const files = [
  "components/dashboard/CorridorsSection.tsx",
  "components/dashboard/RatePanelView.tsx",
  "components/corridors/CorridorRateEvidence.tsx",
  "app/insights/reviewed-geography/GeographyView.tsx",
  "app/watchlist/page.tsx",
] as const;

test("data tables expose distinct names and scoped column and row headings", () => {
  const names = new Set<string>();
  let count = 0;
  for (const file of files) {
    const source = readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8");
    for (const table of source.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/g)) {
      count += 1;
      const body = table[1]!;
      const name = body.match(/<caption className="sr-only">([^<]+)<\/caption>/)?.[1];
      assert.ok(name, `${file}: table needs an accessible name`);
      assert.ok(!names.has(name), `${file}: duplicate table name ${name}`);
      names.add(name);
      assert.match(body, /<th scope="col"/, `${file}: missing column headings`);
      assert.match(body, /<th scope="row"/, `${file}: missing row headings`);
      assert.doesNotMatch(body, /<th (?!scope=)/, `${file}: unscoped heading`);
    }
  }
  assert.equal(count, 7);
});
