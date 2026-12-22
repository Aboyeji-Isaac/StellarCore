import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test, { before } from "node:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  PublicReputation,
  ReputationApiDetailResult,
} from "@/types/api/reputation";
import type { StaleEvidenceMetadata } from "@/types/api/staleEvidence";
import {
  exposeReactForClassicJsx,
  withTestAppRouter,
} from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const pageSource = readFileSync(
  new URL("../../../app/anchors/[slug]/page.tsx", import.meta.url),
  "utf8",
);

type StubState = Readonly<{
  anchorResult: unknown;
  reputationResult: unknown;
}>;

const globals = globalThis as typeof globalThis & { __anchorPageStub?: StubState };

const ANCHOR_RESULT = {
  status: 200,
  body: {
    anchor: {
      slug: "anchor-one",
      name: "Anchor One",
      homeDomain: "one.example",
      status: "LIVE",
      seps: [],
      isTransferCapable: false,
      corridors: [{
        slug: "usdc-us-br",
        sourceAsset: "USDC",
        sourceCountry: "US",
        destinationAsset: "BRL",
        destinationCountry: "BR",
      }],
    },
  },
} as const;
globals.__anchorPageStub = {
  anchorResult: ANCHOR_RESULT,
  reputationResult: null,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/api/reputation" || specifier === "@/lib/api/anchors") {
      return {
        url: `stub:${specifier.slice(2)}`,
        format: "commonjs",
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith("stub:")) {
      const source = url.endsWith("api/reputation")
        ? "exports.getAnchorReputationApiResult = async () => globalThis.__anchorPageStub.reputationResult;"
        : "exports.getAnchorApiResult = async () => globalThis.__anchorPageStub.anchorResult;";
      return { format: "commonjs", source, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

type AnchorPageFn = (props: {
  params: Promise<Readonly<{ slug: string }>>;
}) => Promise<ReactNode>;

let AnchorPage: AnchorPageFn;

before(async () => {
  const pageModule = await import("@/app/anchors/[slug]/page");
  const pageExport: unknown = pageModule.default;
  AnchorPage = (
    typeof pageExport === "function"
      ? pageExport
      : (pageExport as { default: unknown }).default
  ) as AnchorPageFn;
});

async function renderPage(
  result: ReputationApiDetailResult,
  anchorResult: unknown = ANCHOR_RESULT,
): Promise<string> {
  globals.__anchorPageStub = { anchorResult, reputationResult: result };
  const node = await AnchorPage({ params: Promise.resolve({ slug: "anchor-one" }) });
  return renderToStaticMarkup(withTestAppRouter(node));
}

const ANCHOR = { slug: "anchor-one", name: "Anchor One" } as const;

function success(reputation: PublicReputation): ReputationApiDetailResult {
  return { status: 200, body: { reputation } };
}

const NOT_EVALUATED: PublicReputation = {
  anchor: ANCHOR,
  state: "not_evaluated",
  score: null,
  scoreBand: null,
  evidence: null,
  metrics: null,
  computedAt: null,
};

const ESTABLISHED: PublicReputation = {
  anchor: ANCHOR,
  state: "established",
  score: 82,
  scoreBand: "green",
  evidence: { outcomeCount: 41 },
  metrics: {
    fillRate7d: 0.91,
    fillRate30d: 0.88,
    fillRate90d: 0.84,
    settleP50Ms: 1200,
    settleP95Ms: 3400,
    slippageP50: 0.01,
    slippageP95: 0.04,
  },
  computedAt: "2026-11-20T12:00:00.000Z",
};
const STALE: StaleEvidenceMetadata = {
  state: "stale",
  generatedAt: "2026-11-20T12:00:00.000Z",
  expiresAt: "2026-11-20T12:05:00.000Z",
  sourceTimes: [],
  snapshotAgeMs: 1_000,
};

test("a failed reputation read stays distinct from missing evidence and keeps anchor details", async () => {
  const html = await renderPage({
    status: 500,
    body: {
      error: {
        code: "internal_error",
        message: "postgres refused at db.internal:5432 using token secret-123",
      },
    },
  });

  assert.match(html, /role="alert"/);
  assert.match(html, /data-reputation-state="error"/);
  assert.match(html, /Unable to load reputation evidence\./);
  assert.match(html, /Reload this page to try again\./);
  assert.match(html, /Other anchor details remain available\./);
  assert.match(html, /Anchor One/);
  assert.match(html, /Synced/);
  assert.match(html, /Advertised interfaces/);
  assert.match(html, /USDC → BRL/);
  assert.doesNotMatch(html, /db\.internal|postgres|secret-123|refused/i);
  assert.doesNotMatch(html, /Not yet evaluated|Insufficient evidence|Established|\/100/);
});

test("a valid not_evaluated result keeps its unscored state without an alert", async () => {
  const html = await renderPage(success(NOT_EVALUATED));

  assert.match(html, /Not yet evaluated/);
  assert.match(html, /This anchor has no persisted evaluation yet\./);
  assert.doesNotMatch(html, /role="alert"|data-reputation-state="error"/);
  assert.doesNotMatch(html, /\/100|Unable to load reputation evidence/);
});

test("an insufficient_evidence result is distinct from a failed read", async () => {
  const html = await renderPage(success({
    ...NOT_EVALUATED,
    state: "insufficient_evidence",
  }));

  assert.match(html, /Insufficient evidence/);
  assert.match(html, /Evidence is too sparse for a published score\./);
  assert.doesNotMatch(html, /role="alert"|\/100/);
});

test("an established result still renders its score, outcomes and metrics", async () => {
  const html = await renderPage(success(ESTABLISHED));

  assert.match(html, /Established/);
  assert.match(html, />82</);
  assert.match(html, /\/100/);
  assert.match(html, /green/);
  assert.match(html, /Outcomes evaluated/);
  assert.match(html, />41</);
  assert.match(html, /Fill rate 7d/);
  assert.doesNotMatch(html, /role="alert"|Unable to load reputation evidence/);
});

// Generated well before any test run, so a passing test proves the page never
// substitutes the current time for the saved copy's own times.
const SAVED_COPY: StaleEvidenceMetadata = {
  state: "stale",
  generatedAt: "2026-11-20T12:05:00.000Z",
  expiresAt: "2026-11-20T12:10:00.000Z",
  sourceTimes: ["2026-11-20T12:00:00.000Z"],
  snapshotAgeMs: 95_000,
};

const STALE_NOTICE = /stale-evidence-notice|Stale fallback|data-evidence-state="stale"/;

function staleNotice(html: string): string {
  const start = html.indexOf('<div role="status" data-evidence-state="stale"');
  assert.notEqual(start, -1, "the saved older copy must be announced through role=status");
  const end = html.indexOf("</dl></div>", start);
  assert.notEqual(end, -1);
  return html.slice(start, end + "</dl></div>".length);
}

test("a normal read shows no saved-copy notice in any reputation state", async () => {
  for (const reputation of [
    ESTABLISHED,
    NOT_EVALUATED,
    { ...NOT_EVALUATED, state: "insufficient_evidence" as const },
  ]) {
    assert.doesNotMatch(await renderPage(success(reputation)), STALE_NOTICE);
  }
});

for (const carrier of ["result", "body"] as const) {
  test(`a saved older copy (marker on ${carrier}) shows its times above the evidence`, async () => {
    const html = await renderPage(carrier === "result"
      ? { status: 200, body: { reputation: ESTABLISHED }, degraded: SAVED_COPY }
      : { status: 200, body: { reputation: ESTABLISHED, degraded: SAVED_COPY } });
    const notice = staleNotice(html);

    // Worded, not colour-only.
    assert.match(notice, />Stale fallback</);
    assert.match(notice, /retained last-known-good snapshot/);
    assert.match(notice, /<time dateTime="2026-11-20T12:05:00.000Z">/);
    assert.match(notice, /<time dateTime="2026-11-20T12:00:00.000Z">/);
    assert.match(notice, /<time dateTime="2026-11-20T12:10:00.000Z">/);
    assert.match(notice, /1 minute 35 seconds/);

    // Inside the reputation section, before the evidence, which stays visible.
    const heading = html.indexOf('id="reputation-heading"');
    const noticeAt = html.indexOf(notice);
    const scoreAt = html.indexOf(">82<");
    assert.ok(heading < noticeAt && noticeAt < scoreAt);
    assert.match(html, /Outcomes evaluated/);
    assert.match(html, /Fill rate 7d/);
    assert.doesNotMatch(html, /role="alert"|Unable to load reputation evidence/);
  });
}

test("a saved older copy changes nothing on the page except the added notice", async () => {
  const fresh = await renderPage(success(ESTABLISHED));
  const stale = await renderPage({
    status: 200,
    body: { reputation: ESTABLISHED },
    degraded: SAVED_COPY,
  });

  assert.equal(stale.replace(`<div class="mt-5">${staleNotice(stale)}</div>`, ""), fresh);
});

test("a saved copy with no published score shows the notice and its unscored state", async () => {
  for (const [state, copy] of [
    ["not_evaluated", /This anchor has no persisted evaluation yet\./],
    ["insufficient_evidence", /Evidence is too sparse for a published score\./],
  ] as const) {
    const html = await renderPage({
      status: 200,
      body: { reputation: { ...NOT_EVALUATED, state } },
      degraded: { ...SAVED_COPY, sourceTimes: [] },
    });

    assert.match(staleNotice(html), /<time dateTime="2026-11-20T12:05:00.000Z">/);
    assert.match(html, copy);
    assert.doesNotMatch(html, /\/100|role="alert"/);
  }
});

test("a failed read shows the error message and never a saved-copy notice", async () => {
  const html = await renderPage({
    status: 500,
    body: { error: { code: "internal_error", message: "Unable to load reputation." } },
  });

  assert.match(html, /role="alert"/);
  assert.match(html, /Unable to load reputation evidence\./);
  assert.doesNotMatch(html, STALE_NOTICE);
});

test("saved anchor and reputation copies are clearly labelled as stale", async () => {
  const staleAnchor = {
    status: 200,
    body: { ...ANCHOR_RESULT.body, degraded: STALE },
    degraded: STALE,
  };
  const staleReputation: ReputationApiDetailResult = {
    status: 200,
    body: { reputation: ESTABLISHED, degraded: STALE },
    degraded: STALE,
  };
  const html = await renderPage(staleReputation, staleAnchor);

  assert.equal((html.match(/data-testid="stale-evidence-notice"/g) ?? []).length, 2);
  assert.match(html, /directory details/);
  assert.match(html, /snapshot of reputation evidence/);
  assert.match(html, /1 second/);
  assert.match(html, /not re-read\s+or re-verified now/);
});

test("the page consumes the reputation result without discarding its status", () => {
  assert.match(pageSource, /const reputationResult = await getAnchorReputationApiResult\(slug\);/);
  assert.match(pageSource, /<AnchorReputationSection result=\{reputationResult\} \/>/);
  assert.match(pageSource, /result\.status === 200/);
  assert.doesNotMatch(pageSource, /reputationResult\.status === 200[\s\S]*?notFound\(\)/);
});
