import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AnchorPage, { generateMetadata as generateAnchorMetadata } from "@/app/anchors/[slug]/page";
import CorridorPage, { generateMetadata as generateCorridorMetadata } from "@/app/corridors/[slug]/page";
import { DetailErrorView } from "@/components/ui/DetailErrorView";
import { ScopedPanelUnavailable } from "@/components/ui/ScopedPanelUnavailable";
import { getAnchorApiResult } from "@/lib/api/anchors";
import { getCorridorApiResult } from "@/lib/api/corridors";
import { DetailRecordLoadError, resolveDetailRecord, safeDetailPanel } from "@/lib/api/detailPageHelpers";
import { getRatesApiResult } from "@/lib/api/rates";
import { getRateHistoryApiResult } from "@/lib/api/rateHistory";
import { getAnchorReputationApiResult } from "@/lib/api/reputation";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

function read(relativePath: string): string {
  return readFileSync(new URL(`../../../${relativePath}`, import.meta.url), "utf8");
}

const anchorPageSource = read("app/anchors/[slug]/page.tsx");
const corridorPageSource = read("app/corridors/[slug]/page.tsx");
const anchorErrorSource = read("app/anchors/[slug]/error.tsx");
const corridorErrorSource = read("app/corridors/[slug]/error.tsx");
const detailErrorBoundarySource = read("components/ui/DetailErrorBoundary.tsx");
const detailErrorViewSource = read("components/ui/DetailErrorView.tsx");

const SAMPLE_ANCHOR_RECORD = {
  slug: "zeam",
  name: "Zeam",
  homeDomain: "zeam.money",
  status: "LIVE" as const,
  seps: [1, 10, 24, 31, 38],
  corridors: [
    {
      slug: "usdc-us-brl-br",
      assetCodeFrom: "USDC",
      countryFrom: "US",
      assetCodeTo: "BRL",
      countryTo: "BR",
    },
  ],
};

const SAMPLE_CORRIDOR_RECORD = {
  slug: "usdc-us-brl-br",
  assetCodeFrom: "USDC",
  countryFrom: "US",
  assetCodeTo: "BRL",
  countryTo: "BR",
  anchors: [
    {
      slug: "zeam",
      name: "Zeam",
      homeDomain: "zeam.money",
      status: "LIVE" as const,
      seps: [1, 10, 24, 31, 38],
    },
  ],
};

test("outage: primary anchor or corridor load failures throw DetailRecordLoadError so Next.js emits 5xx", async () => {
  await assert.rejects(
    resolveDetailRecord("anchor", () =>
      getAnchorApiResult("zeam", {
        repository: {
          findAll: async () => [],
          findBySlug: async () => {
            throw new Error("ECONNREFUSED postgresql://secret");
          },
        },
        reportError: () => {},
      }),
    ),
    (error: unknown) =>
      error instanceof DetailRecordLoadError &&
      error.resource === "anchor" &&
      error.status === 500,
  );

  await assert.rejects(
    resolveDetailRecord("corridor", () =>
      getCorridorApiResult("usdc-us-brl-br", {
        repository: {
          findBySlug: async () => {
            throw new Error("ECONNREFUSED postgresql://secret");
          },
        },
        reportError: () => {},
      }),
    ),
    (error: unknown) =>
      error instanceof DetailRecordLoadError &&
      error.resource === "corridor" &&
      error.status === 500,
  );

  assert.match(anchorPageSource, /resolveDetailRecord\("anchor"/);
  assert.match(corridorPageSource, /resolveDetailRecord\("corridor"/);
  assert.match(anchorPageSource, /title: "Anchor unavailable — StellarCore"/);
  assert.match(corridorPageSource, /title: "Corridor unavailable — StellarCore"/);
  assert.match(anchorErrorSource, /<DetailErrorBoundary resource="anchor" reset=\{reset\} \/>/);
  assert.match(corridorErrorSource, /<DetailErrorBoundary resource="corridor" reset=\{reset\} \/>/);
});

test("unknown item: missing or invalid anchor and corridor slugs resolve to null and trigger 404", async () => {
  const missingAnchor = await resolveDetailRecord("anchor", () =>
    getAnchorApiResult("missing-anchor", {
      repository: { findAll: async () => [], findBySlug: async () => null },
      reportError: () => {},
    }),
  );
  assert.equal(missingAnchor, null);

  const missingCorridor = await resolveDetailRecord("corridor", () =>
    getCorridorApiResult("missing-corridor", {
      repository: { findBySlug: async () => null },
      reportError: () => {},
    }),
  );
  assert.equal(missingCorridor, null);

  await assert.rejects(
    AnchorPage({ params: Promise.resolve({ slug: "INVALID_ANCHOR" }) }),
    /NEXT_HTTP_ERROR_FALLBACK;404/,
  );
  await assert.rejects(
    CorridorPage({ params: Promise.resolve({ slug: "INVALID_CORRIDOR" }) }),
    /NEXT_HTTP_ERROR_FALLBACK;404/,
  );

  assert.deepEqual(
    await generateAnchorMetadata({ params: Promise.resolve({ slug: "INVALID_ANCHOR" }) }),
    { title: "Anchor not found — StellarCore" },
  );
  assert.deepEqual(
    await generateCorridorMetadata({ params: Promise.resolve({ slug: "INVALID_CORRIDOR" }) }),
    { title: "Corridor not found — StellarCore" },
  );
});

test("one failed panel: anchor and corridor pages keep 200 content when secondary evidence fails", async () => {
  const anchorResult = await resolveDetailRecord("anchor", () =>
    getAnchorApiResult("zeam", {
      repository: { findAll: async () => [], findBySlug: async () => SAMPLE_ANCHOR_RECORD },
    }),
  );
  assert.ok(anchorResult !== null && anchorResult.status === 200);

  const failedReputation = await safeDetailPanel(
    () =>
      getAnchorReputationApiResult("zeam", {
        repository: {
          findAll: async () => [],
          findBySlug: async () => {
            throw new Error("timeout");
          },
        },
        reportError: () => {},
      }),
    (result) => (result.status === 200 ? result.body.reputation : null),
    null,
  );
  assert.equal(failedReputation, null);

  const corridorResult = await resolveDetailRecord("corridor", () =>
    getCorridorApiResult("usdc-us-brl-br", {
      repository: { findBySlug: async () => SAMPLE_CORRIDOR_RECORD },
    }),
  );
  assert.ok(corridorResult !== null && corridorResult.status === 200);

  const failedRates = await safeDetailPanel(
    () =>
      getRatesApiResult("usdc-us-brl-br", {
        readLatestRate: async () => {
          throw new Error("rates unavailable");
        },
        reportError: () => {},
      }),
    (result) => result,
    null,
  );
  assert.equal(failedRates?.status, 500);

  const healthyHistory = await safeDetailPanel(
    () =>
      getRateHistoryApiResult("usdc-us-brl-br", null, {
        readHistory: async () => ({
          ok: true,
          corridor: {
            slug: "usdc-us-brl-br",
            sourceAsset: "USDC",
            sourceCountry: "US",
            destinationAsset: "BRL",
            destinationCountry: "BR",
          },
          evaluatedAt: "2026-12-17T00:00:00.000Z",
          windowDays: 30,
          points: [],
        }),
      }),
    (result) => result,
    null,
  );
  assert.equal(healthyHistory?.status, 200);

  const thrownPanelFallback = await safeDetailPanel(
    async () => {
      throw new Error("unexpected rejection");
    },
    (value: string) => value,
    null,
  );
  assert.equal(thrownPanelFallback, null);

  const scopedHtml = renderToStaticMarkup(
    createElement(ScopedPanelUnavailable, {
      headingId: "rate-evidence-heading",
      eyebrow: "Persisted observations",
      heading: "Latest rate evidence",
      message: "Rate evidence is currently unavailable for this corridor.",
    }),
  );
  assert.match(scopedHtml, /^<section aria-labelledby="rate-evidence-heading"/);
  assert.doesNotMatch(scopedHtml, /<main\b/);
  assert.match(scopedHtml, /role="alert"/);
  assert.match(scopedHtml, /does not mean it is absent or that the anchor is down/);
  assert.doesNotMatch(corridorPageSource, /<ErrorState/);
});

test("recovery: transient outage throws on first attempt and resolves once storage recovers", async () => {
  let anchorAttempts = 0;
  const loadAnchor = () =>
    resolveDetailRecord("anchor", () =>
      getAnchorApiResult("zeam", {
        repository: {
          findAll: async () => [],
          findBySlug: async () => {
            anchorAttempts += 1;
            if (anchorAttempts === 1) throw new Error("connection reset");
            return SAMPLE_ANCHOR_RECORD;
          },
        },
        reportError: () => {},
        // No saved copy, so the outage is visible (#945 serves one if present).
        staleEvidenceStore: { read: async () => null, write: async () => {} },
      }),
    );

  await assert.rejects(loadAnchor(), DetailRecordLoadError);
  const recoveredAnchor = await loadAnchor();
  assert.equal(recoveredAnchor?.body.anchor.slug, "zeam");

  let corridorAttempts = 0;
  const loadCorridor = () =>
    resolveDetailRecord("corridor", () =>
      getCorridorApiResult("usdc-us-brl-br", {
        repository: {
          findBySlug: async () => {
            corridorAttempts += 1;
            if (corridorAttempts === 1) throw new Error("connection reset");
            return SAMPLE_CORRIDOR_RECORD;
          },
        },
        reportError: () => {},
        // No saved copy, so the outage is visible (#945 serves one if present).
        staleEvidenceStore: { read: async () => null, write: async () => {} },
      }),
    );

  await assert.rejects(loadCorridor(), DetailRecordLoadError);
  const recoveredCorridor = await loadCorridor();
  assert.equal(recoveredCorridor?.body.corridor.slug, "usdc-us-brl-br");

  assert.match(detailErrorBoundarySource, /router\.refresh\(\)/);
  assert.match(detailErrorBoundarySource, /reset\(\)/);
});

test("error view renders shared header, safe explanation, dashboard link, retry button, and 375px/keyboard ergonomics", () => {
  for (const resource of ["anchor", "corridor"] as const) {
    const html = renderToStaticMarkup(
      createElement(DetailErrorView, {
        resource,
        onRetry: () => {},
      }),
    );

    assert.match(html, /<header class="product-header/);
    assert.match(html, /<main id="main-content"/);
    assert.equal(html.match(/<h1[\s>]/g)?.length ?? 0, 1);
    assert.match(html, /role="alert"/);
    assert.match(html, /href="\/dashboard"[^>]*>Back to dashboard</);
    assert.match(html, /<button type="button"[^>]*>Try again</);
    assert.match(html, /does not mean the (anchor is|corridor or its anchors are) down/);
    assert.match(html, /px-4/);
    assert.match(html, /flex-wrap/);

    for (const leaked of ["ECONNREFUSED", "postgresql://", "DATABASE_URL", "prisma", "stack"]) {
      assert.equal(html.toLowerCase().includes(leaked.toLowerCase()), false, `leaked ${leaked}`);
    }
  }

  assert.doesNotMatch(
    detailErrorViewSource,
    /onKeyDown|onKeyUp|onKeyPress|tabIndex=\{-1\}|outline-none|outline:\s*none/,
  );
  assert.match(detailErrorViewSource, /focus-visible:outline-2/);
  assert.match(detailErrorViewSource, /focus-visible:outline-\[var\(--accent\)\]/);
});
