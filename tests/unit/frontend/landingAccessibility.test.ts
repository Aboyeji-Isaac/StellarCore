import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import { LandingPage } from "@/components/landing/LandingPage";
import { exposeReactForClassicJsx, withTestAppRouter } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const landingSource = readFileSync(
  new URL("../../../components/landing/LandingPage.tsx", import.meta.url),
  "utf8",
);
const landingAnimationSource = readFileSync(
  new URL("../../../components/landing/landing-animation.ts", import.meta.url),
  "utf8",
);
const landingGateSource = readFileSync(
  new URL("../../../components/landing/LandingAnimationGate.tsx", import.meta.url),
  "utf8",
);
const globalStyles = readFileSync(
  new URL("../../../app/globals.css", import.meta.url),
  "utf8",
);

test("landing content uses opacity animations without hiding text from assistive technology", () => {
  const html = renderToStaticMarkup(
    withTestAppRouter(createElement(LandingPage, { reviewedCorridors: [] })),
  );

  assert.match(html, /Infrastructure,<\/span><br\/><em>made legible\./);
  assert.match(html, /Evidence has<\/span><br\/><span>boundaries/);
  assert.match(html, /From reviewed network metadata to stored observations/);
  assert.match(landingSource, /<h2><span>Infrastructure,/);
  assert.match(landingSource, /<h2><span>Evidence has<\/span>/);
  assert.doesNotMatch(landingAnimationSource, /autoAlpha|visibility/);
  assert.match(landingAnimationSource, /opacity: 0/);
});

test("focused landing links and printed content are made visible", () => {
  assert.match(globalStyles, /\.landing-page :focus-visible,[\s\S]*?\.landing-page :has\(:focus-visible\)[\s\S]*?opacity:\s*1 !important/);
  assert.match(globalStyles, /@media print\s*\{[\s\S]*?\.landing-page \*[\s\S]*?opacity:\s*1 !important/);
  assert.match(globalStyles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(landingGateSource, /prefers-reduced-motion: reduce/);
  assert.match(landingGateSource, /if \(window\.matchMedia\([\s\S]*?\.matches\) return;/);
});

test("landing page has no script-dependent custom pointer decoration", () => {
  assert.doesNotMatch(landingAnimationSource, /Cursor|quickTo|pointermove|landing-animations-ready/);
  assert.doesNotMatch(globalStyles, /cursor:\s*none|\.cursor\b/);
});
