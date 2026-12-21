import assert from "node:assert/strict";
import test from "node:test";

import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { ZEAM_BRL_ASSET, ZEAM_USDC_ASSET } from "@/constants/liveRateSources";
import {
  buildReviewedLiveRateCandidates,
  fetchReviewedIndicativeRate,
  formatLiveRateRunSummary,
  LiveRateSourceError,
  type LiveRateSourceDependencies,
} from "@/lib/rates/liveRateSource";
import { runRateEngine } from "@/lib/rates/rateEngine";
import { snapshotReviewedLiveRates } from "@/lib/rates/snapshotRun";
import { runScheduledRefresh } from "@/lib/scheduled/refresh";
import { Sep1DiscoveryError } from "@/lib/stellar/sep1";
import { Sep38ClientError } from "@/lib/stellar/sep38";
import type { ReviewedLiveRateSource, SafeLiveRateRunSummary } from "@/types/liveRateSource";
import type { RateSnapshotRepository } from "@/types/rates";

const CORRIDOR = "usdc-us-brl-br";
const NOW = new Date("2026-12-17T12:00:00.000Z");
const SECRET = "internal-detail-9f3c";

// Any two registered anchors will do: no network is used, and the registry is
// only needed because preparation resolves each source against it.
const [FIRST, LAST] = ANCHOR_REGISTRY.map(({ slug }) => slug) as [string, string];

type Fault = "toml" | "no-quote-server" | "prices" | "pair" | "unexpected";

function source(anchorSlug: string, overrides: Partial<ReviewedLiveRateSource> = {}) {
  return Object.freeze({
    anchorSlug,
    corridorSlug: CORRIDOR,
    sellAsset: ZEAM_USDC_ASSET,
    buyAsset: ZEAM_BRL_ASSET,
    sellAmount: "100",
    buyDeliveryMethod: "PIX",
    countryCode: "BR",
    context: "sep31",
    ...overrides,
  }) as ReviewedLiveRateSource;
}

const server = (slug: string) => `https://${slug}.example/sep38`;

function preparation(
  faults: Readonly<Record<string, Fault>>,
  requests: string[] = [],
): LiveRateSourceDependencies {
  return {
    discover: async (entry) => {
      requests.push(`toml:${entry.slug}`);
      const fault = faults[entry.slug];
      if (fault === "toml") {
        throw new Sep1DiscoveryError(
          "TIMEOUT", `timed out ${SECRET}`, `https://${SECRET}.example/stellar.toml`,
        );
      }
      if (fault === "unexpected") throw new Error(SECRET);
      return Object.freeze({
        ...entry,
        tomlUrl: `https://${entry.homeDomain}/.well-known/stellar.toml`,
        organizationName: entry.name,
        networkPassphrase: "Public Global Stellar Network ; September 2015",
        seps: Object.freeze([1, 38] as const),
        isTransferCapable: false,
        endpoints: Object.freeze(
          fault === "no-quote-server" ? {} : { anchorQuoteServer: server(entry.slug) },
        ),
        assets: Object.freeze([]),
      });
    },
    prices: async (quoteServer, request) => {
      const slug = Object.keys(faults).find((key) => server(key) === quoteServer);
      requests.push(`prices:${quoteServer}`);
      if (slug && faults[slug] === "prices") {
        throw new Sep38ClientError(
          "HTTP_FAILURE", `body: ${SECRET}`, `https://${SECRET}.example`, { status: 503 },
        );
      }
      return Object.freeze({
        direction: "sell" as const,
        requestedAsset: request.sellAsset!,
        requestedAmount: request.sellAmount!,
        pairs: slug && faults[slug] === "pair"
          ? Object.freeze([])
          : Object.freeze([Object.freeze({
              sellAsset: ZEAM_USDC_ASSET, buyAsset: ZEAM_BRL_ASSET, price: "0.18", decimals: 2,
            })]),
      });
    },
  };
}

/** The real snapshot run and rate engine, with only network and storage faked. */
function run(sources: readonly ReviewedLiveRateSource[], faults: Readonly<Record<string, Fault>>) {
  const saved: string[] = [];
  const repository: RateSnapshotRepository = {
    findAnchorBySlug: async (slug) => ({ id: slug }),
    findCorridorBySlug: async (slug) => ({ id: slug }),
    hasAssociation: async () => true,
    createSnapshot: async (input) => {
      saved.push(input.anchorId);
      return { ...input, id: `snapshot-${input.anchorId}`, provenanceId: "provenance" };
    },
  };
  const summary = snapshotReviewedLiveRates({
    assertConfiguration: () => {},
    buildCandidates: () => buildReviewedLiveRateCandidates(sources, preparation(faults)),
    executeCandidates: async (candidates) => formatLiveRateRunSummary(
      await runRateEngine(candidates, {
        quote: (candidate) => fetchReviewedIndicativeRate(candidate, async () => ({
          sellAsset: ZEAM_USDC_ASSET,
          buyAsset: ZEAM_BRL_ASSET,
          totalPrice: "0.2",
          price: "0.16",
          sellAmount: "100",
          buyAmount: "500",
          fee: { total: "125", asset: ZEAM_BRL_ASSET, details: [] },
        })),
        repository,
        now: () => NOW,
      }),
    ),
  });
  return { saved, summary };
}

const failure = (anchorSlug: string, code: string) =>
  ({ anchorSlug, corridorSlug: CORRIDOR, phase: "PREPARATION", code });

const counts = ({ totalCandidates, totalAttempted, succeeded, failed, snapshotsPersisted }:
SafeLiveRateRunSummary) =>
  ({ totalCandidates, totalAttempted, succeeded, failed, snapshotsPersisted });

for (const [position, broken, working] of [
  ["first", FIRST, LAST],
  ["last", LAST, FIRST],
] as const) {
  test(`when the ${position} source cannot be prepared the other rate is still saved`, async () => {
    const { saved, summary } = run([source(FIRST), source(LAST)], { [broken]: "toml" });
    const result = await summary;

    assert.deepEqual(saved, [working]);
    assert.deepEqual(counts(result), {
      totalCandidates: 2, totalAttempted: 2, succeeded: 1, failed: 1, snapshotsPersisted: 1,
    });
    assert.deepEqual(result.failures, [failure(broken, "DISCOVERY_TIMEOUT")]);
    assert.deepEqual(result.snapshots.map(({ anchorSlug }) => anchorSlug), [working]);
  });
}

test("when every source fails preparation each one is named and nothing is saved", async () => {
  const { saved, summary } = run(
    [source(FIRST), source(LAST)],
    { [FIRST]: "no-quote-server", [LAST]: "prices" },
  );
  const result = await summary;

  assert.deepEqual(saved, []);
  assert.deepEqual(counts(result), {
    totalCandidates: 2, totalAttempted: 2, succeeded: 0, failed: 2, snapshotsPersisted: 0,
  });
  assert.deepEqual(result.failures, [
    failure(FIRST, "SEP38_NOT_ADVERTISED"),
    failure(LAST, "PRICES_HTTP_FAILURE"),
  ]);
});

test("when no source fails preparation every rate is saved and nothing is reported", async () => {
  const { saved, summary } = run([source(FIRST), source(LAST)], {});
  const result = await summary;

  assert.deepEqual(saved, [FIRST, LAST]);
  assert.deepEqual(counts(result), {
    totalCandidates: 2, totalAttempted: 2, succeeded: 2, failed: 0, snapshotsPersisted: 2,
  });
  assert.deepEqual(result.failures, []);
});

test("a price pair that is no longer offered fails only its own source", async () => {
  const { saved, summary } = run([source(FIRST), source(LAST)], { [FIRST]: "pair" });

  assert.deepEqual((await summary).failures, [failure(FIRST, "PAIR_NOT_ADVERTISED")]);
  assert.deepEqual(saved, [LAST]);
});

test("an invalid reviewed source stops the run before any request, wherever it is listed", async () => {
  for (const [invalid, code] of [
    [source("not-registered"), "ANCHOR_NOT_REGISTERED"],
    [source(LAST, { corridorSlug: "not-registered" }), "CORRIDOR_NOT_REGISTERED"],
    [source(LAST, { countryCode: "US" }), "SOURCE_CORRELATION_FAILURE"],
    [source(LAST, { sellAmount: "not-a-number" }), null],
  ] as const) {
    const requests: string[] = [];
    await assert.rejects(
      buildReviewedLiveRateCandidates([source(FIRST), invalid], preparation({}, requests)),
      (error) => code === null || (error instanceof LiveRateSourceError && error.code === code),
    );
    assert.deepEqual(requests, []);
  }
});

test("repeated preparation failures never reach suppression, and working rates are reported", async () => {
  const recorded: unknown[] = [];
  for (const fault of ["toml", "no-quote-server", "prices", "pair", "unexpected"] as const) {
    const result = await runScheduledRefresh({
      snapshotRates: () => run([source(FIRST), source(LAST)], { [FIRST]: fault }).summary,
      evaluateReputation: async () => ({ attempted: 0, succeeded: 0, failed: 0, failures: [] }) as never,
      suppressions: {
        listSuppressed: async () => [],
        recordDeterministicFailure: async (input) => {
          recorded.push(input);
          return {} as never;
        },
        reactivate: async () => null,
        recordSuccess: async () => undefined,
      },
      now: () => NOW,
    });

    assert.equal(result.ok, false);
    assert.equal(result.rates.attempted, 2);
    assert.equal(result.rates.succeeded, 1);
    assert.equal(result.rates.failed, 1);
    assert.equal(result.rates.failures[0]?.phase, "PREPARATION");
  }
  assert.deepEqual(recorded, []);
});

test("no address, response body or internal message appears in the result", async () => {
  for (const [fault, code] of [
    ["toml", "DISCOVERY_TIMEOUT"],
    ["prices", "PRICES_HTTP_FAILURE"],
    ["unexpected", "DISCOVERY_FAILURE"],
  ] as const) {
    const result = await run([source(FIRST)], { [FIRST]: fault }).summary;
    assert.deepEqual(result.failures, [failure(FIRST, code)]);
    assert.doesNotMatch(JSON.stringify(result), new RegExp(`${SECRET}|https?:|example`));
  }
});
