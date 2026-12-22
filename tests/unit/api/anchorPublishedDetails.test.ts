import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { getAnchorApiResult, serializeAnchorDetail } from "@/lib/api/anchors";
import type {
  AnchorDetailRecord,
  AnchorDirectoryRepository,
} from "@/lib/api/anchorRepository";
import {
  serializePublishedDetails,
  toPublishedDetails,
} from "@/lib/stellar/anchorPublishedDetails";
import { parseSep1Toml, discoverAnchor } from "@/lib/stellar/sep1";
import { syncAnchorRegistry, type AnchorSyncDependencies } from "@/lib/stellar/anchorSync";
import type { DiscoveredAnchor } from "@/types/anchor";

const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const SOURCE_URL = "https://zeam.example/.well-known/stellar.toml";
const RECORDED_AT = new Date("2026-12-17T09:30:00.000Z");

function record(overrides: Partial<AnchorDetailRecord> = {}): AnchorDetailRecord {
  return Object.freeze({
    slug: "zeam",
    name: "Zeam",
    homeDomain: "zeam.example",
    status: "LIVE" as const,
    seps: Object.freeze([1, 10]),
    corridors: Object.freeze([]),
    ...overrides,
  });
}

function stored(details: unknown) {
  return { sourceUrl: SOURCE_URL, recordedAt: RECORDED_AT, details };
}

const FULL = {
  network: "Public Global Stellar Network ; September 2015",
  endpoints: {
    anchorQuoteServer: "https://zeam.example/sep38",
    transferServerSep24: "https://zeam.example/sep24",
    webAuthEndpoint: "https://zeam.example/auth",
  },
  assets: [{ code: "USDC", issuer: ISSUER }, { code: "BRL" }],
};

test("a full record serializes services in a fixed order, assets with issuers, and the source", () => {
  const detail = serializeAnchorDetail(record({ publishedDetails: stored(FULL) }));

  assert.deepEqual(detail.publishedDetails, {
    sourceUrl: SOURCE_URL,
    recordedAt: "2026-12-17T09:30:00.000Z",
    network: "Public Global Stellar Network ; September 2015",
    services: [
      { field: "TRANSFER_SERVER_SEP0024", url: "https://zeam.example/sep24" },
      { field: "WEB_AUTH_ENDPOINT", url: "https://zeam.example/auth" },
      { field: "ANCHOR_QUOTE_SERVER", url: "https://zeam.example/sep38" },
    ],
    assets: [
      { code: "USDC", issuer: ISSUER },
      { code: "BRL", issuer: null },
    ],
  });
  assert.equal(Object.isFrozen(detail.publishedDetails), true);
});

test("an anchor with no recorded details omits the field entirely", async () => {
  for (const publishedDetails of [undefined, null]) {
    const detail = serializeAnchorDetail(record({ publishedDetails }));
    assert.equal("publishedDetails" in detail, false);
  }

  const repository: AnchorDirectoryRepository = {
    findAll: async () => [],
    findBySlug: async () => record(),
  };
  const result = await getAnchorApiResult("zeam", { repository });
  assert.equal(result.status, 200);
  assert.equal(JSON.stringify(result.body).includes("publishedDetails"), false);
});

test("missing services and assets are an empty, valid record", () => {
  const details = serializePublishedDetails(stored({ network: "Test SDF Network ; September 2015", endpoints: {}, assets: [] }));

  assert.deepEqual(details?.services, []);
  assert.deepEqual(details?.assets, []);
});

test("an asset without an issuer is reported with a null issuer, never a guessed one", () => {
  const details = serializePublishedDetails(stored({ ...FULL, assets: [{ code: "native" }] }));

  assert.deepEqual(details?.assets, [{ code: "native", issuer: null }]);
});

test("stored data that is not exactly the saved shape is treated as not recorded", () => {
  const bad: unknown[] = [
    null,
    "text",
    [],
    { ...FULL, network: "" },
    { ...FULL, endpoints: [] },
    { ...FULL, assets: "USDC" },
    { ...FULL, endpoints: { webAuthEndpoint: "http://zeam.example/auth" } },
    { ...FULL, endpoints: { webAuthEndpoint: 5 } },
    { ...FULL, assets: [{ issuer: ISSUER }] },
    { ...FULL, assets: [{ code: "USDC", issuer: 7 }] },
  ];

  for (const details of bad) {
    assert.equal(serializePublishedDetails(stored(details)), null, JSON.stringify(details));
  }
  assert.equal(
    serializePublishedDetails({ sourceUrl: "http://zeam.example/stellar.toml", recordedAt: RECORDED_AT, details: FULL }),
    null,
  );
  assert.equal(
    serializePublishedDetails({ sourceUrl: SOURCE_URL, recordedAt: new Date("invalid"), details: FULL }),
    null,
  );
});

test("long lists are kept whole and in order", () => {
  const assets = Array.from({ length: 300 }, (_, index) => ({ code: `A${index}`, issuer: ISSUER }));
  const details = serializePublishedDetails(stored({ ...FULL, assets }));

  assert.equal(details?.assets.length, 300);
  assert.equal(details?.assets[299]?.code, "A299");
});

test("text containing HTML is carried as data and left for the renderer to escape", () => {
  const code = `<img src=x onerror="alert(1)">`;
  const details = serializePublishedDetails(stored({ ...FULL, assets: [{ code }] }));

  assert.equal(details?.assets[0]?.code, code);
});

test("only validated values are saved from a sync, and ignored service addresses never are", () => {
  const parsed = parseSep1Toml(`
NETWORK_PASSPHRASE = "Test SDF Network ; September 2015"
TRANSFER_SERVER = "http://anchor.example/sep6"
WEB_AUTH_ENDPOINT = "https://anchor.example/auth"
SIGNING_KEY = "GBBHQ7H4V6RRORKYLHTCAWP6MOHNORRFJSDPXDFYDGJB2LPZUFPXUEW3"
[DOCUMENTATION]
ORG_NAME = "Anchor"
[[CURRENCIES]]
code = "USDC"
issuer = "${ISSUER}"
status = "live"
desc = "ignored"
[[CURRENCIES]]
code = "BRL"
`);
  const saved = toPublishedDetails({
    networkPassphrase: parsed.networkPassphrase,
    endpoints: parsed.endpoints,
    assets: parsed.assets,
  });

  assert.deepEqual(saved, {
    network: "Test SDF Network ; September 2015",
    endpoints: { webAuthEndpoint: "https://anchor.example/auth" },
    assets: [{ code: "USDC", issuer: ISSUER }, { code: "BRL" }],
  });
  assert.equal(JSON.stringify(saved).includes("GBBHQ7H4"), false, "signing keys are out of scope");
});

test("discovering an anchor makes no request beyond the one stellar.toml fetch", async () => {
  const requests: string[] = [];
  await discoverAnchor(
    { slug: "zeam", name: "Zeam", homeDomain: "zeam.example" },
    {
      fetcher: async (input) => {
        requests.push(String(input));
        return new Response(
          'NETWORK_PASSPHRASE = "p"\nTRANSFER_SERVER = "https://zeam.example/sep6"\n[DOCUMENTATION]\nORG_NAME = "Zeam"',
        );
      },
    },
  );

  assert.deepEqual(requests, [SOURCE_URL]);
});

test("a failed sync after a successful one writes nothing, so the saved details and time stay", async () => {
  const entry = { slug: "zeam", name: "Zeam", homeDomain: "zeam.example" };
  const discovered: DiscoveredAnchor = Object.freeze({
    ...entry,
    tomlUrl: SOURCE_URL,
    organizationName: "Zeam",
    networkPassphrase: "Public Global Stellar Network ; September 2015",
    seps: Object.freeze([1] as const),
    isTransferCapable: false,
    endpoints: Object.freeze({}),
    assets: Object.freeze([{ code: "USDC", issuer: ISSUER }]),
  });
  const writes: string[] = [];
  let failNext = false;
  const dependencies: AnchorSyncDependencies = {
    discover: async () => {
      if (failNext) throw new Error("boom");
      return discovered;
    },
    allocateOrder: async () => 1n,
    persist: async (anchor) => {
      writes.push(`persist:${anchor.slug}`);
      return { slug: anchor.slug, name: anchor.name, homeDomain: anchor.homeDomain, tomlUrl: anchor.tomlUrl, seps: anchor.seps, isTransferCapable: false, status: "LIVE" } as never;
    },
    markDown: async (slug) => {
      writes.push(`markDown:${slug}`);
      return "MARKED_DOWN";
    },
  };

  await syncAnchorRegistry([entry], dependencies);
  failNext = true;
  const failed = await syncAnchorRegistry([entry], dependencies);

  assert.equal(failed.failed, 1);
  assert.deepEqual(writes, ["persist:zeam", "markDown:zeam"]);

  // The only write on failure changes status and ordering, never the details.
  const source = readFileSync(new URL("../../../lib/stellar/anchorSync.ts", import.meta.url), "utf8");
  const markDown = source.slice(source.indexOf("export async function markAnchorDownIfExists"), source.indexOf("export async function syncAnchorRegistry"));
  assert.match(markDown, /data: \{ status: AnchorStatus\.DOWN, lastSyncOrder: order \}/);
  assert.doesNotMatch(markDown, /publishedDetails|published_details/);
});
