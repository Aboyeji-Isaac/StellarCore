import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  RateCorridorControls,
  UnknownCorridorNotice,
} from "@/components/dashboard/RateCorridorControls";
import { RatePanelView } from "@/components/dashboard/RatePanelView";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import {
  buildDashboardCorridorUrl,
  DEFAULT_RATE_CORRIDOR_SLUG,
  readCorridorParamFromSearch,
  resolveSelectedCorridor,
  REVIEWED_CORRIDOR_OPTIONS,
} from "@/lib/rates/corridorSelection";
import { createDashboardRateLoader } from "@/lib/rates/dashboardRateRequests";
import type { RatesApiResult } from "@/types/api/rates";
import { exposeReactForClassicJsx, withTestAppRouter } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

function read(relativePath: string): string {
  return readFileSync(new URL(`../../../${relativePath}`, import.meta.url), "utf8");
}

const dashboardPageSource = read("app/dashboard/page.tsx");
const ratePanelSource = read("components/dashboard/RatePanel.tsx");
const ratePanelInteractiveSource = read("components/dashboard/RatePanelInteractive.tsx");

test("starting choice defaults to USDC to BRL and lists every reviewed corridor", () => {
  assert.equal(DEFAULT_RATE_CORRIDOR_SLUG, "usdc-us-brl-br");
  assert.deepEqual(
    REVIEWED_CORRIDOR_OPTIONS.map((option) => option.slug),
    CORRIDOR_REGISTRY.map((corridor) => corridor.slug),
  );

  for (const input of [undefined, null, ""]) {
    const selection = resolveSelectedCorridor(input);
    assert.equal(selection.kind, "selected");
    if (selection.kind === "selected") {
      assert.equal(selection.slug, "usdc-us-brl-br");
      assert.equal(selection.isDefault, true);
    }
  }

  const html = renderToStaticMarkup(
    createElement(RateCorridorControls, {
      options: REVIEWED_CORRIDOR_OPTIONS,
      selection: resolveSelectedCorridor(undefined),
      isLoading: false,
      onSelectCorridor: () => {},
    }),
  );

  assert.match(html, /<label[^>]*for="rate-corridor-select"[^>]*>Corridor<\/label>/);
  assert.match(html, /<option value="usdc-us-brl-br" selected="">USDC \(US\) → BRL \(BR\)<\/option>/);
  assert.match(html, /href="\/corridors\/usdc-us-brl-br"/);
});

test("each reviewed corridor can be selected and updates the corridor detail link", () => {
  for (const entry of CORRIDOR_REGISTRY) {
    const selection = resolveSelectedCorridor(entry.slug);
    assert.equal(selection.kind, "selected");
    if (selection.kind !== "selected") continue;
    assert.equal(selection.slug, entry.slug);

    const html = renderToStaticMarkup(
      createElement(RateCorridorControls, {
        options: REVIEWED_CORRIDOR_OPTIONS,
        selection,
        isLoading: false,
        onSelectCorridor: () => {},
      }),
    );

    assert.ok(
      html.includes(`<option value="${entry.slug}" selected="">`),
      `expected ${entry.slug} to be selected`,
    );
    assert.ok(
      html.includes(`href="/corridors/${entry.slug}"`),
      `expected corridor detail link to follow ${entry.slug}`,
    );
  }

  assert.match(dashboardPageSource, /searchParams/);
  assert.match(dashboardPageSource, /<RatePanel corridor=\{corridorParam\} \/>/);
});

test("unknown corridor values show a clear message and never substitute another corridor's rates", () => {
  const unknown = resolveSelectedCorridor("eur-de-gbp-gb");
  assert.equal(unknown.kind, "unknown");
  if (unknown.kind === "unknown") {
    assert.equal(unknown.requestedSlug, "eur-de-gbp-gb");
  }

  const repeated = resolveSelectedCorridor(["ngnt-ng-ngn-ng", "usdc-us-brl-br"]);
  assert.equal(repeated.kind, "unknown");

  const controlsHtml = renderToStaticMarkup(
    createElement(RateCorridorControls, {
      options: REVIEWED_CORRIDOR_OPTIONS,
      selection: unknown,
      isLoading: false,
      onSelectCorridor: () => {},
    }),
  );
  assert.match(controlsHtml, /<option value="" disabled="" selected="">Select a reviewed corridor…<\/option>/);
  assert.doesNotMatch(controlsHtml, /href="\/corridors\//);

  const noticeHtml = renderToStaticMarkup(
    createElement(UnknownCorridorNotice, {
      requestedSlug: "eur-de-gbp-gb",
    }),
  );
  assert.match(noticeHtml, /eur-de-gbp-gb/);
  assert.match(noticeHtml, /is not a reviewed corridor/);
  assert.match(noticeHtml, /No rates are shown for an unrecognized corridor/);
  assert.match(noticeHtml, /href="\/dashboard\?corridor=usdc-us-brl-br"/);
  assert.match(ratePanelSource, /if \(selection\.kind === "unknown"\)/);
});

test("a reviewed corridor with no persisted rates or unpersisted corridor renders clear states", () => {
  const selection = resolveSelectedCorridor("ngnt-ng-ngn-ng");
  assert.equal(selection.kind, "selected");
  if (selection.kind !== "selected") return;

  const emptyHtml = renderToStaticMarkup(
    createElement(RatePanelView, {
      corridorSlug: selection.slug,
      result: {
        status: 200,
        body: {
          corridor: {
            slug: "ngnt-ng-ngn-ng",
            sourceAsset: "NGNT",
            sourceCountry: "NG",
            destinationAsset: "NGN",
            destinationCountry: "NG",
          },
          evaluatedAt: "2026-12-17T00:00:00.000Z",
          state: "insufficient_fresh_sources",
          medianRate: null,
          sourceCount: 0,
          freshSourceCount: 0,
          reviewedCandidateConfiguration: { candidateCount: 2, uniqueAnchorCount: 2 },
          medianRequirement: { minimumFreshIndependentSources: 2 },
          observations: [],
        },
      },
    }),
  );
  assert.match(emptyHtml, /NGNT \(NG\) → NGN \(NG\)/);
  assert.match(emptyHtml, /No rate observations are currently persisted for this corridor\./);
  assert.match(emptyHtml, /data-evidence-state="empty"/);
  assert.match(emptyHtml, /role="status"/);
  assert.doesNotMatch(emptyHtml, /role="alert"/);
  assert.match(emptyHtml, /href="\/corridors\/ngnt-ng-ngn-ng"/);

  const notFoundHtml = renderToStaticMarkup(
    withTestAppRouter(
      createElement(RatePanelView, {
        corridorSlug: selection.slug,
        result: {
          status: 404,
          body: {
            error: {
              code: "corridor_not_found",
              message: "Corridor not found.",
            },
          },
        },
      }),
    ),
  );
  assert.match(notFoundHtml, /Corridor not found\./);
  assert.match(notFoundHtml, /data-evidence-state="unavailable"/);
  assert.match(notFoundHtml, /role="alert"/);
  assert.match(notFoundHtml, /href="\/corridors\/ngnt-ng-ngn-ng"/);
});

test("failed read surfaces safe error state and rejects mismatched corridor payloads", async () => {
  const settled: Array<{ slug: string; result: RatesApiResult }> = [];
  const loader = createDashboardRateLoader({
    callbacks: {
      onSettled: (slug, result) => settled.push({ slug, result }),
    },
    fetchImpl: async (input) => {
      if (input.includes("ngnt-ng-ngn-ng")) {
        return new Response(
          JSON.stringify({ error: { code: "internal_error", message: "Unable to read rates." } }),
          { status: 500, headers: { "Content-Type": "application/json" } },
        );
      }
      // Return wrong corridor slug to verify mismatch protection.
      return new Response(
        JSON.stringify({
          corridor: {
            slug: "usdc-us-brl-br",
            sourceAsset: "USDC",
            sourceCountry: "US",
            destinationAsset: "BRL",
            destinationCountry: "BR",
          },
          evaluatedAt: "2026-12-17T00:00:00.000Z",
          state: "healthy",
          medianRate: "5.50",
          sourceCount: 2,
          freshSourceCount: 2,
          reviewedCandidateConfiguration: { candidateCount: 2, uniqueAnchorCount: 2 },
          medianRequirement: { minimumFreshIndependentSources: 2 },
          observations: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });

  await loader.load("ngnt-ng-ngn-ng");
  assert.equal(settled.length, 1);
  assert.equal(settled[0]?.result.status, 500);
  if (settled[0]?.result.status === 500) {
    assert.equal(settled[0].result.body.error.message, "Unable to read rates.");
  }

  await loader.load("usdc-us-usd-us");
  assert.equal(settled.length, 2);
  assert.equal(settled[1]?.result.status, 500);
  if (settled[1]?.result.status === 500) {
    assert.match(settled[1].result.body.error.message, /did not match/);
  }
  loader.dispose();
});

test("browser history helpers preserve URL state and discard superseded corridor responses", async () => {
  assert.equal(
    buildDashboardCorridorUrl("ngnt-ng-ngn-ng", ""),
    "/dashboard?corridor=ngnt-ng-ngn-ng",
  );
  assert.equal(
    buildDashboardCorridorUrl("usdc-us-usd-us", "?view=compact&corridor=ngnt-ng-ngn-ng"),
    "/dashboard?view=compact&corridor=usdc-us-usd-us",
  );

  assert.equal(readCorridorParamFromSearch("?corridor=ngnt-ng-ngn-ng"), "ngnt-ng-ngn-ng");
  assert.equal(readCorridorParamFromSearch(""), undefined);
  assert.deepEqual(
    readCorridorParamFromSearch("?corridor=ngnt-ng-ngn-ng&corridor=usdc-us-brl-br"),
    ["ngnt-ng-ngn-ng", "usdc-us-brl-br"],
  );

  assert.match(ratePanelInteractiveSource, /window\.history\.pushState/);
  assert.match(ratePanelInteractiveSource, /window\.addEventListener\("popstate"/);
  assert.doesNotMatch(
    ratePanelInteractiveSource,
    /router\.push/,
    "changing corridors must not use full-route navigation that reloads other dashboard panels",
  );

  let resolveFirst!: (response: Response) => void;
  let abortedFirst = false;
  const settled: string[] = [];

  const loader = createDashboardRateLoader({
    callbacks: {
      onSettled: (slug, result) => {
        if (result.status === 200) settled.push(slug);
      },
    },
    fetchImpl: async (input, init) => {
      if (input.includes("ngnt-ng-ngn-ng")) {
        init.signal.addEventListener("abort", () => {
          abortedFirst = true;
        });
        return new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return new Response(
        JSON.stringify({
          corridor: {
            slug: "usdc-us-usd-us",
            sourceAsset: "USDC",
            sourceCountry: "US",
            destinationAsset: "USD",
            destinationCountry: "US",
          },
          evaluatedAt: "2026-12-17T00:00:00.000Z",
          state: "insufficient_fresh_sources",
          medianRate: null,
          sourceCount: 0,
          freshSourceCount: 0,
          reviewedCandidateConfiguration: { candidateCount: 0, uniqueAnchorCount: 0 },
          medianRequirement: { minimumFreshIndependentSources: 2 },
          observations: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });

  const firstLoad = loader.load("ngnt-ng-ngn-ng");
  await loader.load("usdc-us-usd-us");
  assert.equal(abortedFirst, true);

  resolveFirst(
    new Response(
      JSON.stringify({
        corridor: {
          slug: "ngnt-ng-ngn-ng",
          sourceAsset: "NGNT",
          sourceCountry: "NG",
          destinationAsset: "NGN",
          destinationCountry: "NG",
        },
        evaluatedAt: "2026-12-17T00:00:00.000Z",
        state: "insufficient_fresh_sources",
        medianRate: null,
        sourceCount: 0,
        freshSourceCount: 0,
        reviewedCandidateConfiguration: { candidateCount: 0, uniqueAnchorCount: 0 },
        medianRequirement: { minimumFreshIndependentSources: 2 },
        observations: [],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
  await firstLoad;

  assert.deepEqual(settled, ["usdc-us-usd-us"]);
  loader.dispose();
});
