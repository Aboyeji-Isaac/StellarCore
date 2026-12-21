import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { PublishedTechnicalDetails } from "@/components/anchors/PublishedTechnicalDetails";
import type { PublicAnchorPublishedDetails } from "@/types/api/anchors";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

function details(overrides: Partial<PublicAnchorPublishedDetails> = {}): PublicAnchorPublishedDetails {
  return {
    sourceUrl: "https://zeam.example/.well-known/stellar.toml",
    recordedAt: "2026-12-17T09:30:00.000Z",
    network: "Public Global Stellar Network ; September 2015",
    services: [{ field: "WEB_AUTH_ENDPOINT", url: "https://zeam.example/auth" }],
    assets: [{ code: "USDC", issuer: ISSUER }, { code: "BRL", issuer: null }],
    ...overrides,
  };
}

function render(value: PublicAnchorPublishedDetails | undefined, status: "LIVE" | "DOWN" | "DEGRADED" | "UNKNOWN" = "LIVE") {
  return renderToStaticMarkup(<PublishedTechnicalDetails details={value} status={status} />);
}

test("a full record shows the heading, each asset with its full issuer, and the network", () => {
  const markup = render(details());

  assert.match(markup, /Published technical details/);
  assert.ok(markup.includes(`>${ISSUER}<`), "full issuer, not shortened");
  assert.match(markup, /Public Global Stellar Network ; September 2015/);
  assert.match(markup, /Listed assets \(2\)/);
  assert.match(markup, /Recorded <span[^>]*>2026-12-17 09:30:00 UTC<\/span>/);
});

test("an asset without an issuer says so", () => {
  const markup = render(details({ assets: [{ code: "BRL", issuer: null }] }));

  assert.match(markup, /No issuer listed/);
  assert.doesNotMatch(markup, /Issuer\s/);
});

test("service addresses are selectable plain text, never links or buttons", () => {
  const markup = render(details());

  assert.match(markup, /<code[^>]*select-all[^>]*>https:\/\/zeam\.example\/auth<\/code>/);
  assert.doesNotMatch(markup, /href="https:\/\/zeam\.example\/auth"/);
  assert.doesNotMatch(markup, /<button/);
  // The only link is the source stellar.toml.
  assert.deepEqual(
    [...markup.matchAll(/href="([^"]*)"/g)].map((match) => match[1]),
    ["https://zeam.example/.well-known/stellar.toml"],
  );
});

test("anchors without recorded details say they have not been recorded yet", () => {
  const markup = render(undefined);

  assert.match(markup, /have not been recorded yet/);
  assert.match(markup, /data-published-details="not-recorded"/);
  assert.doesNotMatch(markup, /Listed assets/);
});

test("no services and no assets render explicit empty statements", () => {
  const markup = render(details({ services: [], assets: [] }));

  assert.match(markup, /No service addresses are published\./);
  assert.match(markup, /No assets are listed\./);
});

test("anchor-supplied text containing HTML is shown as plain text", () => {
  const hostile = `<img src=x onerror="alert(1)">`;
  const markup = render(
    details({
      network: hostile,
      services: [{ field: "KYC_SERVER", url: `https://a.example/"><script>alert(1)</script>` }],
      assets: [{ code: hostile, issuer: hostile }],
    }),
  );

  assert.equal(markup.includes("<img"), false);
  assert.equal(markup.includes("<script"), false);
  assert.match(markup, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
});

test("long lists stay in one bounded, keyboard-scrollable region with wrapping text", () => {
  const assets = Array.from({ length: 200 }, (_, index) => ({ code: `ASSET${index}`, issuer: ISSUER }));
  const markup = render(details({ assets }));

  assert.match(markup, /Listed assets \(200\)/);
  assert.match(markup, /<ul[^>]*role="region"[^>]*tabindex="0"[^>]*max-h-96[^>]*overflow-y-auto/);
  assert.equal(markup.split("select-all break-all").length - 1 >= 200, true);
  assert.equal((markup.match(/overflow-x/g) ?? []).length, 0, "no horizontal scrolling");
});

test("wording says the anchor publishes the details and makes no claim they work", () => {
  const markup = render(details());

  assert.match(markup, /This anchor publishes these details in its stellar\.toml/);
  assert.match(markup, /not called these services/);
  assert.match(markup, /does not mean they work or are recommended/);
  assert.doesNotMatch(markup, /verified|working|healthy|recommended for/i);
});

test("after a failed sync the details are labelled as the last successful sync, not newly checked", () => {
  for (const status of ["DOWN", "DEGRADED"] as const) {
    const markup = render(details(), status);
    assert.match(markup, /latest sync did not succeed/);
    assert.match(markup, /have not been checked again since/);
    assert.match(markup, /2026-12-17 09:30:00 UTC/);
  }
  assert.doesNotMatch(render(details(), "LIVE"), /latest sync did not succeed/);
});

test("the anchor page renders the section from the API response only", () => {
  const source = readFileSync(new URL("../../../app/anchors/[slug]/page.tsx", import.meta.url), "utf8");

  assert.match(source, /<PublishedTechnicalDetails details=\{anchor\.publishedDetails\} status=\{anchor\.status\} \/>/);
  assert.doesNotMatch(source, /fetchSep1Toml|discoverAnchor/);
});
