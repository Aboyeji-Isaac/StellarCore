import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";
import AboutPage, { metadata } from "@/app/about/page";
import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";

exposeReactForClassicJsx();

test("about page renders the shared header, skip target and registry counts", () => {
  const markup = renderToStaticMarkup(<AboutPage />);
  assert.match(markup, /class="product-header/);
  assert.match(markup, /href="#main-content"/);
  assert.match(markup, /<main id="main-content"/);
  assert.match(markup, /<h1[^>]*>About StellarCore<\/h1>/);
  assert.ok(
    markup.includes(
      `reviewed registry of ${ANCHOR_REGISTRY.length} anchors and ${CORRIDOR_REGISTRY.length} corridors`,
    ),
  );
  assert.match(markup, /never sends, receives, holds, or exchanges money/);
});

test("about page links to the report-incorrect-data template that exists", () => {
  const markup = renderToStaticMarkup(<AboutPage />);
  assert.match(markup, /issues\/new\?template=report-incorrect-data\.md">Report incorrect data</);
  const template = readFileSync(".github/ISSUE_TEMPLATE/report-incorrect-data.md", "utf8");
  assert.match(template, /^---\nname: /);
});

test("about page has its own title and description", () => {
  assert.equal(metadata.title, "About — StellarCore");
  assert.ok(typeof metadata.description === "string" && metadata.description.length > 20);
});
