import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";
import CompareAnchorsPage from "@/app/compare/anchors/page";
import CompareCorridorsPage from "@/app/compare/corridors/page";
import {
  buildCompareUrl,
  classifyComparison,
  comparisonFromQuery,
  copyCompareLink,
  parseCompareQuery,
} from "@/lib/compare/compareQuery";

exposeReactForClassicJsx();

const loaded = { loading: false, failed: false, slugs: ["anchor-one", "anchor-two"] };

test("a valid link selects both items and compares them", () => {
  const query = parseCompareQuery("?a=anchor-one&b=anchor-two");
  assert.deepEqual(query, { a: "anchor-one", b: "anchor-two" });
  assert.deepEqual(classifyComparison(comparisonFromQuery(query), loaded), { kind: "ready" });
});

test("one missing value keeps the choice but shows no comparison", () => {
  const query = parseCompareQuery("?a=anchor-one");
  assert.deepEqual(query, { a: "anchor-one", b: "" });
  assert.equal(comparisonFromQuery(query), null);
  assert.deepEqual(classifyComparison(null, loaded), { kind: "none" });
});

test("an unknown item is reported and never treated as reviewed", () => {
  const comparison = comparisonFromQuery(parseCompareQuery("?a=anchor-one&b=not-reviewed"));
  assert.deepEqual(classifyComparison(comparison, loaded), { kind: "unknown", slugs: ["not-reviewed"] });
});

test("the same item twice is explained and not compared", () => {
  const comparison = comparisonFromQuery(parseCompareQuery("?a=anchor-one&b=anchor-one"));
  assert.deepEqual(classifyComparison(comparison, loaded), { kind: "same_item" });
});

test("a failed or loading list is never described as an unknown item", () => {
  const comparison = comparisonFromQuery(parseCompareQuery("?a=anchor-one&b=anchor-two"));
  assert.deepEqual(classifyComparison(comparison, { loading: false, failed: true, slugs: [] }), { kind: "list_failed" });
  assert.deepEqual(classifyComparison(comparison, { loading: true, failed: false, slugs: [] }), { kind: "loading" });
});

test("addresses round-trip for refresh, Back and Forward", () => {
  const url = buildCompareUrl("/compare/anchors", "anchor-one", "anchor-two");
  assert.equal(url, "/compare/anchors?a=anchor-one&b=anchor-two");
  assert.deepEqual(parseCompareQuery(url.slice(url.indexOf("?"))), { a: "anchor-one", b: "anchor-two" });
  assert.equal(buildCompareUrl("/compare/anchors", "", ""), "/compare/anchors");
  assert.equal(buildCompareUrl("/compare/corridors", "a&b", "c d"), "/compare/corridors?a=a%26b&b=c+d");
  for (const file of ["app/compare/anchors/page.tsx", "app/compare/corridors/page.tsx"]) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /window\.addEventListener\("popstate", onPopState\)/);
    assert.match(source, /window\.history\.pushState\(/);
  }
});

test("copying reports success, and failure when the clipboard is missing or blocked", async () => {
  const copied: string[] = [];
  assert.equal(await copyCompareLink("https://x.test/compare?a=1&b=2", { writeText: async (text) => { copied.push(text); } }), "success");
  assert.deepEqual(copied, ["https://x.test/compare?a=1&b=2"]);
  assert.equal(await copyCompareLink("https://x.test/c", { writeText: async () => { throw new Error("denied"); } }), "error");
  assert.equal(await copyCompareLink("https://x.test/c", undefined), "error");
  assert.equal(await copyCompareLink("", { writeText: async () => undefined }), "error");
});

test("pages render on the server without reading the address, so hydration matches", () => {
  for (const Page of [CompareAnchorsPage, CompareCorridorsPage]) {
    const markup = renderToStaticMarkup(<Page />);
    assert.match(markup, /<main id="main-content"/);
    assert.doesNotMatch(markup, /value="http/);
  }
  for (const file of ["app/compare/anchors/page.tsx", "app/compare/corridors/page.tsx"]) {
    const source = readFileSync(file, "utf8");
    const render = source.slice(source.indexOf("return (\n    <main"));
    assert.doesNotMatch(render, /window\./, `${file} reads window while rendering`);
  }
});
