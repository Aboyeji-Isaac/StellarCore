import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import AnchorNotFound from "../../../app/anchors/[slug]/not-found";
import { DetailErrorView } from "../../../components/ui/DetailErrorView";
import { AnchorErrorState } from "../../../app/anchors/[slug]/AnchorErrorState";
import { CorridorPageError } from "../../../app/corridors/[slug]/CorridorDetailView";
import CorridorNotFound from "../../../app/corridors/[slug]/not-found";
import ErrorPage from "../../../app/error";
import GlobalError from "../../../app/global-error";
import NotFound from "../../../app/not-found";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

function render(node: ReactElement): string {
  return renderToStaticMarkup(node).replaceAll("<!-- -->", "");
}

function read(path: string): string {
  return readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
}

function assertPageBasics(html: string): void {
  assert.equal(html.match(/<h1[\s>]/g)?.length ?? 0, 1, "page must have exactly one h1");
  assert.match(html, /id="main-content"/);
  assert.match(html, /href="\/"/);
  assert.match(html, /href="\/dashboard"/);
}

test("unknown addresses show the site-wide page-not-found page with normal navigation", () => {
  const html = render(createElement(NotFound));
  assertPageBasics(html);
  assert.match(html, /Page not found/);
  assert.match(html, /Skip to content/);
  assert.match(html, /aria-label="StellarCore home"/);
});

test("unknown anchor shows a reviewed-list message, not a missing or unsafe claim", () => {
  const html = render(createElement(AnchorNotFound));
  assertPageBasics(html);
  assert.match(html, /not in StellarCore&#x27;s reviewed list/);
  assert.doesNotMatch(html, /does not exist|unsafe|dangerous/i);
  const source = read("app/anchors/[slug]/not-found.tsx");
  assert.doesNotMatch(source, /does not exist|unsafe|dangerous/i);
});

test("unknown corridor shows a reviewed-list message, not a missing or unsafe claim", () => {
  const html = render(createElement(CorridorNotFound));
  assertPageBasics(html);
  assert.match(html, /not in StellarCore&#x27;s reviewed list/);
  assert.doesNotMatch(html, /does not exist|unsafe|dangerous/i);
  const source = read("app/corridors/[slug]/not-found.tsx");
  assert.doesNotMatch(source, /does not exist|unsafe|dangerous/i);
});

test("route segments call notFound() for unknown anchors and corridors so status stays 404", () => {
  assert.match(read("app/anchors/[slug]/page.tsx"), /notFound\(\)/);
  assert.match(read("app/corridors/[slug]/page.tsx"), /notFound\(\)/);
});

test("a data read failure is never presented as a missing anchor or corridor", () => {
  const anchorHtml = render(
    createElement(AnchorErrorState, { message: "Unable to load anchors." }),
  );
  const corridorHtml = render(
    createElement(CorridorPageError, { message: "Unable to load corridor." }),
  );
  assert.match(anchorHtml, /data read failure, not a missing anchor/);
  assert.match(corridorHtml, /data read failure, not a missing corridor/);
  assert.match(anchorHtml, /role="alert"/);
  assert.match(corridorHtml, /role="alert"/);
  // A primary record failure throws so the route returns a 5xx status (#866) and
  // renders the route error boundary, which uses the same data-failure wording.
  assert.match(read("app/anchors/[slug]/page.tsx"), /resolveDetailRecord\("anchor"/);
  assert.match(read("app/corridors/[slug]/page.tsx"), /resolveDetailRecord\("corridor"/);
  assert.match(read("app/anchors/[slug]/error.tsx"), /DetailErrorBoundary resource="anchor"/);
  assert.match(read("app/corridors/[slug]/error.tsx"), /DetailErrorBoundary resource="corridor"/);
  for (const resource of ["anchor", "corridor"] as const) {
    const html = render(createElement(DetailErrorView, { resource }));
    assert.match(html, new RegExp(`data read failure, not a missing ${resource}`));
    assert.match(html, /role="alert"/);
  }
});

test("unexpected error page gives one heading and a keyboard-accessible Try again button", () => {
  const html = render(createElement(ErrorPage, { reset: () => undefined }));
  assertPageBasics(html);
  assert.match(html, /Something went wrong/);
  assert.match(html, /<button[^>]*type="button"[^>]*>Try again<\/button>/);
  assert.match(html, /data-nav/);
  const source = read("app/error.tsx");
  assert.match(source, /onClick=\{\(\) => reset\(\)\}/);
  assert.match(source, /focus-visible:outline-2/);
  assert.doesNotMatch(source, /\berror\.(message|stack)\b|\bString\(error\)/);
});

test("global error page for main-layout failures has one heading and a Try again button", () => {
  const html = render(createElement(GlobalError, { reset: () => undefined }));
  assertPageBasics(html);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /Something went wrong/);
  assert.match(html, /<button[^>]*type="button"[^>]*>Try again<\/button>/);
  const source = read("app/global-error.tsx");
  assert.match(source, /onClick=\{\(\) => reset\(\)\}/);
  assert.doesNotMatch(source, /\berror\.(message|stack)\b|\bString\(error\)/);
});

test("new error and not-found pages avoid fixed-width layouts that overflow 375px", () => {
  for (const path of [
    "app/not-found.tsx",
    "app/anchors/[slug]/not-found.tsx",
    "app/corridors/[slug]/not-found.tsx",
    "app/error.tsx",
    "app/global-error.tsx",
  ]) {
    const source = read(path);
    assert.doesNotMatch(source, /min-w-\[|w-\[\d{3,}px\]|overflow-x-scroll/);
    assert.match(source, /flex-wrap/);
  }
});
