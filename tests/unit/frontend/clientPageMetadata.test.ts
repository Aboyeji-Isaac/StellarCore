import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Metadata } from "next";
import { metadata as compareAnchors } from "@/app/compare/anchors/layout";
import { metadata as compareCorridors } from "@/app/compare/corridors/layout";
import { metadata as contracts } from "@/app/developers/contracts/layout";
import { metadata as directoryExport } from "@/app/exports/directory/layout";
import { metadata as watchlist } from "@/app/watchlist/layout";

const pages: ReadonlyArray<readonly [string, Metadata]> = [
  ["app/compare/anchors", compareAnchors],
  ["app/compare/corridors", compareCorridors],
  ["app/developers/contracts", contracts],
  ["app/exports/directory", directoryExport],
  ["app/watchlist", watchlist],
];

const rootLayout = readFileSync("app/layout.tsx", "utf8");
const rootTitle = rootLayout.match(/title: "([^"]+)"/)?.[1];
const rootDescription = rootLayout.match(/description:\s*"([^"]+)"/)?.[1];

test("each client page gets its own title and description from a layout", () => {
  assert.ok(rootTitle && rootDescription, "root metadata found");
  const titles = new Set<string>();
  const descriptions = new Set<string>();
  for (const [dir, metadata] of pages) {
    assert.match(readFileSync(`${dir}/page.tsx`, "utf8"), /^"use client";/, `${dir} is a client page`);
    assert.equal(typeof metadata.title, "string", `${dir} has a title`);
    assert.equal(typeof metadata.description, "string", `${dir} has a description`);
    const title = metadata.title as string;
    const description = metadata.description as string;
    assert.match(title, / — StellarCore$/);
    assert.notEqual(title, rootTitle);
    assert.notEqual(description, rootDescription);
    titles.add(title);
    descriptions.add(description);
  }
  assert.equal(titles.size, pages.length, "titles are unique");
  assert.equal(descriptions.size, pages.length, "descriptions are unique");
});
