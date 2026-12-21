import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import StellarSepsGuidePage from "@/app/learn/stellar-seps/page";
import { SEPS } from "@/constants/seps";
import { STELLAR_SEP_GUIDE_ENTRIES } from "@/lib/stellar/sepGuide";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const pageSource = readFileSync(
  new URL("../../../app/learn/stellar-seps/page.tsx", import.meta.url),
  "utf8",
);
const guideDataSource = readFileSync(
  new URL("../../../lib/stellar/sepGuide.ts", import.meta.url),
  "utf8",
);

function render(): string {
  return renderToStaticMarkup(React.createElement(StellarSepsGuidePage));
}

test("every SEP recorded in constants/seps.ts has a complete entry in the guide", () => {
  const recordedSeps = [...Object.values(SEPS)].sort((a, b) => a - b);
  const guideSeps = STELLAR_SEP_GUIDE_ENTRIES.map((entry) => entry.sep).sort(
    (a, b) => a - b,
  );

  // Fails if a SEP is added to constants/seps.ts without a guide entry or vice versa.
  assert.deepEqual(guideSeps, recordedSeps);

  const html = render();
  for (const sep of recordedSeps) {
    const entry = STELLAR_SEP_GUIDE_ENTRIES.find((item) => item.sep === sep);
    assert.ok(entry, `missing guide entry for SEP-${sep}`);
    assert.equal(entry.code, `SEP-${sep}`);
    assert.ok(entry.whatItIsFor.trim().length > 20);
    assert.ok(entry.whenYouNeedIt.trim().length > 20);
    assert.ok(entry.whatAdvertisingMeans.trim().length > 20);
    assert.ok(entry.whatAdvertisingDoesNotMean.trim().length > 20);

    assert.match(html, new RegExp(`data-sep-entry="sep-${sep}"`));
    assert.match(html, new RegExp(`id="sep-${sep}"`));
    assert.match(html, new RegExp(`Read official SEP-${sep} specification`));
  }
});

test("all official specification links are valid HTTPS addresses on stellar-protocol", () => {
  const html = render();

  for (const entry of STELLAR_SEP_GUIDE_ENTRIES) {
    const parsed = new URL(entry.specUrl);
    assert.equal(parsed.protocol, "https:");
    assert.equal(parsed.hostname, "github.com");
    assert.match(
      parsed.pathname,
      /^\/stellar\/stellar-protocol\/blob\/master\/ecosystem\/sep-\d{4}\.md$/,
    );

    const escapedUrl = entry.specUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(
      html,
      new RegExp(`href="${escapedUrl}"[^>]*rel="noopener noreferrer"`),
    );
  }
});

test("the page has one main heading, ordered heading levels, keyboard focus styles, and no wide fixed-width overflow", () => {
  const html = render();

  assert.equal(html.match(/<h1\b/g)?.length, 1);
  assert.match(html, /<main id="main-content"/);
  assert.match(html, /href="#main-content">\s*Skip to content/);

  // Headings inside <main> stay strictly in order (no skipped levels).
  const mainHtml = html.slice(html.indexOf("<main"));
  const levels = [...mainHtml.matchAll(/<h([1-6])\b/g)].map((match) =>
    Number(match[1]),
  );
  assert.ok(levels.length >= 8, "expected h1, section h2s, and SEP h3s");
  assert.equal(levels[0], 1);
  for (let index = 1; index < levels.length; index += 1) {
    assert.ok(
      levels[index]! <= levels[index - 1]! + 1,
      `heading level skipped from h${levels[index - 1]} to h${levels[index]}`,
    );
  }

  for (const id of [
    "guide-nav-heading",
    "guide-boundary-heading",
    "recorded-seps-heading",
    "references-heading",
  ]) {
    assert.match(html, new RegExp(`aria-labelledby="${id}"`));
    assert.match(html, new RegExp(`id="${id}"`));
  }

  // Fits a 375px screen without fixed wide containers and keeps keyboard focus visible.
  assert.doesNotMatch(html, /min-w-\[\d+rem\]/);
  assert.match(html, /grid gap-5 sm:grid-cols-2/);
  assert.ok((html.match(/focus-visible:outline-2/g)?.length ?? 0) >= 10);
});

test("the page stays static and read-only with no payment, signing, or authentication code", () => {
  const combined = `${pageSource}\n${guideDataSource}`;

  assert.match(pageSource, /<ProductHeader current="dashboard" \/>/);
  assert.doesNotMatch(
    combined,
    /"use client"|useEffect|fetch\(|\/api\/|@stellar\/stellar-sdk|Keypair|TransactionBuilder|buildChallenge|verifyChallenge|signTransaction/i,
  );
  assert.doesNotMatch(pageSource, /POST|PUT|DELETE|wallet/i);

  const html = render();
  assert.match(
    html,
    /Advertising a SEP never means an anchor is online, endorsed, recommended, or able to complete a payment\./,
  );
  assert.match(
    html,
    /StellarCore does not initiate transfers, sign transactions, authenticate user accounts, or recommend anchors from this guide\./,
  );
});
