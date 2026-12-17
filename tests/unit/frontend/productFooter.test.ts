import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FOOTER_LINKS,
  FOOTER_READ_ONLY_STATEMENT,
  getFooterYear,
  ProductFooter,
  STELLARCORE_API_REFERENCE_URL,
  STELLARCORE_GITHUB_URL,
} from "@/components/ui/ProductFooter";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

function read(relativePath: string): string {
  return readFileSync(new URL(`../../../${relativePath}`, import.meta.url), "utf8");
}

const layoutSource = read("app/layout.tsx");
const footerSource = read("components/ui/ProductFooter.tsx");
const landingSource = read("components/landing/LandingPage.tsx");
const globalStyles = read("app/globals.css");

const PUBLIC_PAGE_SOURCES: readonly Readonly<{ page: string; path: string; source: string }>[] = [
  { page: "home", path: "app/page.tsx", source: landingSource },
  { page: "dashboard", path: "app/dashboard/page.tsx", source: read("app/dashboard/page.tsx") },
  { page: "dashboard loading", path: "app/dashboard/loading.tsx", source: read("app/dashboard/loading.tsx") },
  { page: "anchor detail", path: "app/anchors/[slug]/page.tsx", source: read("app/anchors/[slug]/page.tsx") },
  { page: "corridor detail", path: "app/corridors/[slug]/CorridorDetailView.tsx", source: read("app/corridors/[slug]/CorridorDetailView.tsx") },
];

test("root layout renders the shared footer once after page content with dynamic server rendering", () => {
  assert.match(layoutSource, /import \{ ProductFooter \} from "@\/components\/ui\/ProductFooter"/);
  assert.match(layoutSource, /await headers\(\);/);
  assert.match(layoutSource, /<body>\s*\{children\}\s*<ProductFooter \/>\s*<\/body>/);
  assert.equal(layoutSource.match(/<ProductFooter/g)?.length ?? 0, 1);

  assert.doesNotMatch(
    footerSource,
    /^\s*["']use client["']/,
    "ProductFooter must stay a Server Component so server and browser always render the same year",
  );
  assert.doesNotMatch(footerSource, /\b2026\b/, "ProductFooter must not hardcode a calendar year");
});

test("every public page renders main content and delegates its single footer to the root layout", () => {
  for (const { page, source } of PUBLIC_PAGE_SOURCES) {
    assert.match(source, /id="main-content"/, `${page} must render the main landmark before the footer`);
    assert.doesNotMatch(source, /<footer\b/, `${page} must not render an extra footer`);
    assert.doesNotMatch(source, /<ProductFooter\b/, `${page} must rely on RootLayout's single ProductFooter`);
  }
});

test("footer year rolls over automatically at UTC New Year and matches server output", () => {
  const beforeMidnight = new Date("2026-12-31T23:59:59.999Z");
  const atNewYear = new Date("2027-01-01T00:00:00.000Z");

  assert.equal(getFooterYear(beforeMidnight), 2026);
  assert.equal(getFooterYear(atNewYear), 2027);

  const html2026 = renderToStaticMarkup(createElement(ProductFooter, { year: getFooterYear(beforeMidnight) }));
  const html2027 = renderToStaticMarkup(createElement(ProductFooter, { year: getFooterYear(atNewYear) }));

  assert.match(html2026, /© 2026 StellarCore/);
  assert.doesNotMatch(html2026, /2027/);
  assert.match(html2027, /© 2027 StellarCore/);
  assert.doesNotMatch(html2027, /2026/);
});

test("footer includes the read-only disclaimer and required destinations", () => {
  const html = renderToStaticMarkup(createElement(ProductFooter, { year: 2026 }));

  assert.ok(html.startsWith("<footer"), "root element must be a footer landmark");
  assert.match(html, /aria-label="Footer navigation"/);
  assert.ok(html.includes(FOOTER_READ_ONLY_STATEMENT));
  assert.match(html, /does not move money, give advice, or guarantee rates/i);

  assert.match(html, /href="\/"[^>]*>Home</);
  assert.match(html, /href="\/dashboard"[^>]*>Dashboard</);
  assert.ok(html.includes(`href="${STELLARCORE_API_REFERENCE_URL}"`));
  assert.ok(html.includes(`href="${STELLARCORE_GITHUB_URL}"`));
});

test("footer links are valid and external links open safely with screen-reader announcements", () => {
  assert.equal(existsSync(new URL("../../../app/page.tsx", import.meta.url)), true);
  assert.equal(existsSync(new URL("../../../app/dashboard/page.tsx", import.meta.url)), true);
  assert.equal(existsSync(new URL("../../../docs/api-reference.md", import.meta.url)), true);

  for (const link of FOOTER_LINKS) {
    if (link.external) {
      const parsed = new URL(link.href);
      assert.equal(parsed.protocol, "https:", `${link.label} must use https`);
      assert.equal(parsed.hostname, "github.com", `${link.label} must point to GitHub`);
    } else {
      assert.ok(link.href.startsWith("/"), `${link.label} must be an internal route`);
    }
  }

  const html = renderToStaticMarkup(createElement(ProductFooter, { year: 2026 }));
  const anchorTags = html.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? [];
  const externalTags = anchorTags.filter((tag) => tag.includes("https://"));
  const internalTags = anchorTags.filter((tag) => !tag.includes("https://"));

  assert.equal(externalTags.length, 2, "expected API reference and GitHub repository external links");
  for (const tag of externalTags) {
    assert.match(tag, /target="_blank"/);
    assert.match(tag, /rel="noopener noreferrer"/);
    assert.match(tag, /class="sr-only">[^<]*(external site|new tab)/i);
  }

  assert.ok(internalTags.length >= 2);
  for (const tag of internalTags) {
    assert.doesNotMatch(tag, /target="_blank"/);
  }
});

test("footer supports 320px responsive wrapping and keyboard focus without trapping or overriding styles", () => {
  const html = renderToStaticMarkup(createElement(ProductFooter, { year: 2026 }));

  assert.match(html, /px-4/);
  assert.match(html, /min-w-0/);
  assert.match(html, /flex-wrap/);
  assert.doesNotMatch(footerSource, /onKeyDown|onKeyUp|onKeyPress|tabIndex=\{-1\}|outline-none|outline:\s*none/);
  assert.match(
    globalStyles,
    /:where\(a, button, input, select, textarea, \[tabindex\]\):focus-visible \{ outline: 2px solid var\(--accent\);/,
  );
  assert.doesNotMatch(
    globalStyles,
    /^\s*footer\s*\{[^}]*grid-template-columns/m,
    "legacy unlayered footer grid rules must not override shared footer wrapping on 320px screens",
  );
});
