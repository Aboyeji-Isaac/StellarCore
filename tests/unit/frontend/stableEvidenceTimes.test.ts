import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "generated" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

// The server renders in UTC. Formatting in the visitor's own time zone makes the
// browser's first render differ and shows evidence times without a zone.
test("pages and components never format evidence in the visitor's local time zone", () => {
  for (const path of [...sourceFiles("app"), ...sourceFiles("components")]) {
    const source = readFileSync(path, "utf8");
    assert.doesNotMatch(source, /\.toLocale(?:Time)?String\(\)/, path);
    for (const call of source.matchAll(/\.toLocaleDateString\(([^;]*?)\}\)/g)) {
      assert.match(call[1]!, /timeZone: "UTC"/, path);
    }
  }
});
