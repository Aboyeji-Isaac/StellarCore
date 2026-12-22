import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import test from "node:test";
import {
  RateEvidenceExplanation,
  RateEvidenceView,
} from "@/app/insights/rate-evidence/RateEvidenceView";
import {
  RATE_EVIDENCE_ROW_LIMIT,
  readRateEvidence,
  resolveRateEvidenceWindowDays,
  selectRateEvidenceCorridorSlug,
} from "@/lib/rates/rateEvidenceReadModel";
import type { PublicCorridor } from "@/types/api/corridors";
import type {
  RateEvidencePreviousRate,
  RateEvidencePreviousRateCutoff,
  RateEvidenceRepository,
  RateEvidenceRepositoryRate,
  RateEvidenceResult,
  RateEvidenceWindowDays,
} from "@/types/rateEvidence";
import { exposeReactForClassicJsx } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const EVALUATED_AT = new Date("2026-11-20T12:00:00.000Z");
const DIGEST_A = "a".repeat(64);
const DIGEST_B = "b".repeat(64);
const DIGEST_C = "0123456789abcdef".repeat(4);

const CORRIDORS: readonly PublicCorridor[] = [
  {
    slug: "usdc-us-brl-br",
    sourceAsset: "USDC",
    sourceCountry: "US",
    destinationAsset: "BRL",
    destinationCountry: "BR",
    anchorCount: 2,
  },
  {
    slug: "xlm-global-usdc-us",
    sourceAsset: "XLM",
    sourceCountry: "GLOBAL",
    destinationAsset: "USDC",
    destinationCountry: "US",
    anchorCount: 1,
  },
];

let nextId = 0;
function rate(
  overrides: Partial<RateEvidenceRepositoryRate> = {},
): RateEvidenceRepositoryRate {
  nextId += 1;
  const capturedAt = overrides.capturedAt ?? new Date("2026-11-19T10:00:00.000Z");
  return {
    id: `snapshot-${String(nextId).padStart(4, "0")}`,
    anchorSlug: "anchor-a",
    anchorName: "Anchor Alpha",
    rate: "5.2500000",
    sourceAmount: "100.00",
    destinationAmount: "525.00",
    fee: "0.50",
    capturedAt,
    provenance: {
      sourceType: "sep38_indicative_price",
      requestShapeVersion: "sep38-indicative-v1",
      configurationDigest: DIGEST_A,
      recordedAt: new Date(capturedAt.getTime() + 2_000),
    },
    ...overrides,
  };
}

function legacyRate(
  overrides: Partial<RateEvidenceRepositoryRate> = {},
): RateEvidenceRepositoryRate {
  return rate({ provenance: null, ...overrides });
}

type FakeRepository = Readonly<{
  repository: RateEvidenceRepository;
  calls: {
    findRatesInWindow: { corridorSlug: string; from: Date; to: Date; limit: number }[];
    findPreviousRates: {
      corridorSlug: string;
      cutoffs: readonly RateEvidencePreviousRateCutoff[];
    }[];
  };
}>;

function fakeRepository(options: Readonly<{
  rates?: readonly RateEvidenceRepositoryRate[];
  previous?: readonly RateEvidencePreviousRate[];
  failWith?: Error;
}> = {}): FakeRepository {
  const calls: FakeRepository["calls"] = {
    findRatesInWindow: [],
    findPreviousRates: [],
  };
  return {
    calls,
    repository: {
      async findRatesInWindow(corridorSlug, from, to, limit) {
        calls.findRatesInWindow.push({ corridorSlug, from, to, limit });
        if (options.failWith) throw options.failWith;
        return options.rates ?? [];
      },
      async findPreviousRates(corridorSlug, cutoffs) {
        calls.findPreviousRates.push({ corridorSlug, cutoffs });
        if (options.failWith) throw options.failWith;
        return options.previous ?? [];
      },
    },
  };
}

async function read(
  fake: FakeRepository,
  windowDays: RateEvidenceWindowDays = 30,
): Promise<RateEvidenceResult> {
  return readRateEvidence("usdc-us-brl-br", windowDays, {
    repository: fake.repository,
    evaluatedAt: EVALUATED_AT,
  });
}

function render(
  result: RateEvidenceResult,
  windowDays: RateEvidenceWindowDays = 30,
): string {
  return renderToStaticMarkup(
    createElement(RateEvidenceView, {
      corridors: CORRIDORS,
      selectedCorridorSlug: "usdc-us-brl-br",
      windowDays,
      result,
    }),
  ).replaceAll("<!-- -->", "");
}

function okRows(result: RateEvidenceResult) {
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error("expected a successful read");
  return result.rows;
}

// --- complete details ------------------------------------------------------

test("a rate with complete details shows anchor, amounts, times, source and fingerprint", async () => {
  const fake = fakeRepository({
    rates: [rate()],
    previous: [{ anchorSlug: "anchor-a", configurationDigest: DIGEST_A }],
  });
  const result = await read(fake);
  const rows = okRows(result);

  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    anchorSlug: "anchor-a",
    anchorName: "Anchor Alpha",
    rate: "5.2500000",
    sourceAmount: "100.00",
    destinationAmount: "525.00",
    fee: "0.50",
    capturedAt: "2026-11-19T10:00:00.000Z",
    storedAt: "2026-11-19T10:00:02.000Z",
    sourceDetails: {
      sourceType: "sep38_indicative_price",
      requestShapeVersion: "sep38-indicative-v1",
      configurationFingerprint: DIGEST_A,
      configurationFingerprintShort: DIGEST_A.slice(0, 12),
    },
    configurationChange: "unchanged",
  });

  const html = render(result);
  for (const expected of [
    "Anchor Alpha",
    "Rate: 5.2500000",
    "Source amount (USDC): 100.00",
    "Destination amount (BRL): 525.00",
    "Fee: 0.50",
    "Captured:",
    "2026-11-19 10:00:00 UTC",
    "Stored:",
    "2026-11-19 10:00:02 UTC",
    "sep38_indicative_price",
    "sep38-indicative-v1",
    `${DIGEST_A.slice(0, 12)}…`,
    DIGEST_A,
    "Copy full fingerprint",
    "Configuration unchanged since this anchor’s previous rate.",
  ]) {
    assert.ok(html.includes(expected), `expected markup to include ${expected}`);
  }
});

test("the requested window bounds the read and is reported back", async () => {
  const fake = fakeRepository({ rates: [] });
  const result = await read(fake, 7);

  assert.equal(fake.calls.findRatesInWindow.length, 1);
  assert.equal(fake.calls.findRatesInWindow[0].corridorSlug, "usdc-us-brl-br");
  assert.equal(
    fake.calls.findRatesInWindow[0].from.toISOString(),
    "2026-11-13T12:00:00.000Z",
  );
  assert.equal(fake.calls.findRatesInWindow[0].to.toISOString(), EVALUATED_AT.toISOString());
  assert.equal(result.ok && result.windowDays, 7);
});

test("only 7, 30 and 90 day windows are offered", () => {
  assert.equal(resolveRateEvidenceWindowDays("7"), 7);
  assert.equal(resolveRateEvidenceWindowDays("30"), 30);
  assert.equal(resolveRateEvidenceWindowDays("90"), 90);
  assert.equal(resolveRateEvidenceWindowDays(["90", "7"]), 90);
  for (const invalid of [undefined, "", "0", "14", "-7", "7.5", "week"]) {
    assert.equal(resolveRateEvidenceWindowDays(invalid), 30, String(invalid));
  }
});

test("corridor selection only accepts reviewed corridors", () => {
  assert.equal(
    selectRateEvidenceCorridorSlug("xlm-global-usdc-us", CORRIDORS),
    "xlm-global-usdc-us",
  );
  assert.equal(selectRateEvidenceCorridorSlug("not-a-corridor", CORRIDORS), "usdc-us-brl-br");
  assert.equal(selectRateEvidenceCorridorSlug(undefined, CORRIDORS), "usdc-us-brl-br");
  assert.equal(selectRateEvidenceCorridorSlug("usdc-us-brl-br", []), null);
});

// --- missing details -------------------------------------------------------

test("an older rate without details says exactly that nothing was recorded", async () => {
  const fake = fakeRepository({ rates: [legacyRate()] });
  const result = await read(fake);
  const rows = okRows(result);

  assert.equal(rows[0].sourceDetails, null);
  assert.equal(rows[0].storedAt, null);
  assert.equal(rows[0].configurationChange, "unknown_not_recorded");
  // The rate itself is still evidence and is still shown.
  assert.equal(rows[0].rate, "5.2500000");
  assert.equal(rows[0].capturedAt, "2026-11-19T10:00:00.000Z");

  const html = render(result);
  assert.ok(html.includes("Source details were not recorded"));
  // Nothing is filled in from the current configuration.
  assert.ok(!html.includes("sep38_indicative_price"));
  assert.ok(!html.includes("Copy full fingerprint"));
});

test("incomplete recorded details are treated as not recorded, never completed", async () => {
  const fake = fakeRepository({
    rates: [
      rate({
        provenance: {
          sourceType: "sep38_indicative_price",
          requestShapeVersion: "sep38-indicative-v1",
          configurationDigest: "  ",
          recordedAt: new Date("2026-11-19T10:00:02.000Z"),
        },
      }),
    ],
  });
  const rows = okRows(await read(fake));
  assert.equal(rows[0].sourceDetails, null);
  assert.equal(rows[0].storedAt, null);
});

// --- configuration change --------------------------------------------------

test("a changed fingerprint since the same anchor's previous rate is reported", async () => {
  const older = rate({
    capturedAt: new Date("2026-11-18T10:00:00.000Z"),
    provenance: {
      sourceType: "sep38_indicative_price",
      requestShapeVersion: "sep38-indicative-v1",
      configurationDigest: DIGEST_A,
      recordedAt: new Date("2026-11-18T10:00:02.000Z"),
    },
  });
  const newer = rate({
    capturedAt: new Date("2026-11-19T10:00:00.000Z"),
    provenance: {
      sourceType: "sep38_indicative_price",
      requestShapeVersion: "sep38-indicative-v1",
      configurationDigest: DIGEST_B,
      recordedAt: new Date("2026-11-19T10:00:02.000Z"),
    },
  });
  // Deliberately unsorted input; the read model orders newest first.
  const fake = fakeRepository({
    rates: [older, newer],
    previous: [{ anchorSlug: "anchor-a", configurationDigest: DIGEST_A }],
  });
  const result = await read(fake);
  const rows = okRows(result);

  assert.equal(rows[0].capturedAt, "2026-11-19T10:00:00.000Z");
  assert.equal(rows[0].configurationChange, "changed");
  // The oldest displayed rate compares against the previous rate found by
  // the extra lookup, which may sit outside the window.
  assert.equal(rows[1].configurationChange, "unchanged");
  assert.equal(fake.calls.findPreviousRates.length, 1);
  assert.deepEqual(
    fake.calls.findPreviousRates[0].cutoffs.map((cutoff) => cutoff.anchorSlug),
    ["anchor-a"],
  );
  assert.equal(
    fake.calls.findPreviousRates[0].cutoffs[0].capturedAt.toISOString(),
    "2026-11-18T10:00:00.000Z",
  );

  const html = render(result);
  assert.ok(
    html.includes("Configuration changed since this anchor’s previous rate."),
  );
});

test("no previous rate and a previous rate without details are distinct unknowns", async () => {
  const noPrevious = okRows(
    await read(fakeRepository({ rates: [rate()], previous: [] })),
  );
  assert.equal(noPrevious[0].configurationChange, "unknown_no_previous_rate");

  const previousNotRecorded = okRows(
    await read(
      fakeRepository({
        rates: [rate()],
        previous: [{ anchorSlug: "anchor-a", configurationDigest: null }],
      }),
    ),
  );
  assert.equal(
    previousNotRecorded[0].configurationChange,
    "unknown_previous_not_recorded",
  );
});

// --- several anchors -------------------------------------------------------

test("several anchors are listed together and compared only against themselves", async () => {
  const at = (iso: string) => new Date(iso);
  const withDigest = (digest: string, capturedAt: Date) => ({
    sourceType: "sep38_indicative_price",
    requestShapeVersion: "sep38-indicative-v1",
    configurationDigest: digest,
    recordedAt: new Date(capturedAt.getTime() + 2_000),
  });
  const fake = fakeRepository({
    rates: [
      rate({ anchorSlug: "anchor-a", anchorName: "Anchor Alpha", capturedAt: at("2026-11-19T09:00:00.000Z"), provenance: withDigest(DIGEST_A, at("2026-11-19T09:00:00.000Z")) }),
      rate({ anchorSlug: "anchor-b", anchorName: "Anchor Beta", capturedAt: at("2026-11-19T10:00:00.000Z"), provenance: withDigest(DIGEST_B, at("2026-11-19T10:00:00.000Z")) }),
      rate({ anchorSlug: "anchor-a", anchorName: "Anchor Alpha", capturedAt: at("2026-11-19T11:00:00.000Z"), provenance: withDigest(DIGEST_A, at("2026-11-19T11:00:00.000Z")) }),
      legacyRate({ anchorSlug: "anchor-c", anchorName: "Anchor Gamma", capturedAt: at("2026-11-19T08:00:00.000Z") }),
    ],
    previous: [
      { anchorSlug: "anchor-a", configurationDigest: DIGEST_C },
      { anchorSlug: "anchor-b", configurationDigest: DIGEST_B },
      { anchorSlug: "anchor-c", configurationDigest: DIGEST_A },
    ],
  });
  const result = await read(fake);
  const rows = okRows(result);

  assert.deepEqual(
    rows.map((row) => [row.anchorSlug, row.configurationChange]),
    [
      ["anchor-a", "unchanged"],
      ["anchor-b", "unchanged"],
      ["anchor-a", "changed"],
      ["anchor-c", "unknown_not_recorded"],
    ],
  );
  // One previous-rate lookup covering every anchor, not one per anchor.
  assert.equal(fake.calls.findPreviousRates.length, 1);
  assert.deepEqual(
    fake.calls.findPreviousRates[0].cutoffs.map((cutoff) => cutoff.anchorSlug).sort(),
    ["anchor-a", "anchor-b", "anchor-c"],
  );

  const html = render(result);
  for (const name of ["Anchor Alpha", "Anchor Beta", "Anchor Gamma"]) {
    assert.ok(html.includes(name), `expected markup to include ${name}`);
  }
});

// --- bounds and fixed query count ------------------------------------------

test("rows are bounded and the query count does not grow with the number of rates", async () => {
  const many = Array.from({ length: RATE_EVIDENCE_ROW_LIMIT + 25 }, (_, index) =>
    rate({
      anchorSlug: `anchor-${index % 5}`,
      anchorName: `Anchor ${index % 5}`,
      capturedAt: new Date(EVALUATED_AT.getTime() - index * 60_000),
    }),
  );
  const fake = fakeRepository({
    rates: many.slice(0, RATE_EVIDENCE_ROW_LIMIT + 1),
    previous: [],
  });
  const result = await read(fake);

  assert.equal(result.ok && result.truncated, true);
  assert.equal(okRows(result).length, RATE_EVIDENCE_ROW_LIMIT);
  assert.equal(fake.calls.findRatesInWindow.length, 1);
  assert.equal(
    fake.calls.findRatesInWindow[0].limit,
    RATE_EVIDENCE_ROW_LIMIT + 1,
  );
  assert.equal(fake.calls.findPreviousRates.length, 1);
  assert.equal(fake.calls.findPreviousRates[0].cutoffs.length, 5);

  const html = render(result);
  assert.ok(html.includes(`Showing the most recent ${RATE_EVIDENCE_ROW_LIMIT} rates`));
});

// --- empty and failed reads ------------------------------------------------

test("no rates in the window is an explicit empty state, not an error", async () => {
  const fake = fakeRepository({ rates: [] });
  const result = await read(fake, 90);

  assert.deepEqual(okRows(result), []);
  assert.equal(result.ok && result.truncated, false);
  // No rows means no previous-rate lookup is needed.
  assert.equal(fake.calls.findPreviousRates.length, 0);

  const html = render(result, 90);
  assert.ok(html.includes("No rates were recorded for this corridor in the last 90 days."));
  assert.ok(!html.includes("Unable to load rate evidence"));
});

test("a failed read is reported clearly and leaks no error detail", async () => {
  const fake = fakeRepository({
    failWith: new Error("connect ECONNREFUSED db.internal:5432 password=hunter2"),
  });
  const result = await read(fake);

  assert.deepEqual(result, {
    ok: false,
    corridorSlug: "usdc-us-brl-br",
    windowDays: 30,
    code: "READ_FAILURE",
  });
  assert.ok(!JSON.stringify(result).includes("hunter2"));

  const html = render(result);
  assert.ok(html.includes("Unable to load rate evidence for this corridor."));
  assert.ok(html.includes("does not mean no rates"));
  assert.ok(!html.includes("No rates were recorded"));
  assert.ok(!html.includes("hunter2"));
});

// --- fields sent to the browser --------------------------------------------

test("only allowlisted fields are sent to the browser", async () => {
  const sensitive = {
    captureRunId: "run-sentinel-123",
    snapshotId: "snapshot-sentinel-456",
    provenanceId: "provenance-sentinel-789",
    homeDomain: "secret-anchor.example",
    tomlUrl: "https://secret-anchor.example/.well-known/stellar.toml",
    walletAddress: "GSECRETADDRESSSENTINEL",
    headers: { authorization: "Bearer header-sentinel" },
    rawResponse: "raw-response-sentinel",
  };
  const poisoned = {
    ...rate({ id: "internal-id-sentinel" }),
    ...sensitive,
    provenance: {
      sourceType: "sep38_indicative_price",
      requestShapeVersion: "sep38-indicative-v1",
      configurationDigest: DIGEST_C,
      recordedAt: new Date("2026-11-19T10:00:02.000Z"),
      ...sensitive,
    },
  } as unknown as RateEvidenceRepositoryRate;

  const fake = fakeRepository({ rates: [poisoned], previous: [] });
  const result = await read(fake);
  const rows = okRows(result);

  assert.deepEqual(Object.keys(result).sort(), [
    "corridorSlug",
    "evaluatedAt",
    "ok",
    "rowLimit",
    "rows",
    "truncated",
    "windowDays",
  ]);
  assert.deepEqual(Object.keys(rows[0]).sort(), [
    "anchorName",
    "anchorSlug",
    "capturedAt",
    "configurationChange",
    "destinationAmount",
    "fee",
    "rate",
    "sourceAmount",
    "sourceDetails",
    "storedAt",
  ]);
  assert.deepEqual(Object.keys(rows[0].sourceDetails ?? {}).sort(), [
    "configurationFingerprint",
    "configurationFingerprintShort",
    "requestShapeVersion",
    "sourceType",
  ]);

  const sentToBrowser = `${JSON.stringify(result)}\n${render(result)}`;
  for (const sentinel of [
    "run-sentinel-123",
    "snapshot-sentinel-456",
    "provenance-sentinel-789",
    "internal-id-sentinel",
    "secret-anchor.example",
    "GSECRETADDRESSSENTINEL",
    "header-sentinel",
    "raw-response-sentinel",
    "captureRunId",
    "snapshotId",
    "homeDomain",
    "tomlUrl",
    "walletAddress",
    "headers",
    "rawResponse",
    "authorization",
  ]) {
    assert.ok(
      !sentToBrowser.includes(sentinel),
      `expected ${sentinel} never to reach the browser`,
    );
  }
});

test("the repository selects only allowlisted columns", () => {
  const source = readFileSync(
    new URL("../../../lib/rates/rateEvidenceRepository.ts", import.meta.url),
    "utf8",
  );
  for (const forbidden of [
    "captureRunId",
    "homeDomain",
    "tomlUrl",
    "anchorId: true",
    "corridorId: true",
    "snapshotId",
  ]) {
    assert.ok(!source.includes(forbidden), `repository must not select ${forbidden}`);
  }
  for (const selected of [
    "sourceType: true",
    "requestShapeVersion: true",
    "configurationDigest: true",
    "recordedAt: true",
    "distinct:",
  ]) {
    assert.ok(source.includes(selected), `repository should select ${selected}`);
  }
});

// --- explanation -----------------------------------------------------------

test("the explanation states what the fingerprint does and does not prove", () => {
  const html = renderToStaticMarkup(createElement(RateEvidenceExplanation))
    .replaceAll("<!-- -->", "");
  assert.ok(html.includes("It proves"));
  assert.ok(html.includes("It does not prove"));
  assert.ok(
    html.includes(
      "The fingerprint shows which settings were used; it does not prove the anchor’s answer was correct.",
    ),
  );
  assert.ok(html.includes("Source details were not recorded"));
  assert.ok(html.includes("never filled in from the current settings"));
});
