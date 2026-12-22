import assert from "node:assert/strict";
import test from "node:test";

import { AnchorStatus } from "@/app/generated/prisma/enums";
import { serializeTransferSettings } from "@/lib/stellar/anchorTransferSettingsPublic";
import { syncAnchorRegistry, type AnchorSyncDependencies } from "@/lib/stellar/anchorSync";
import { EgressPolicyError } from "@/lib/stellar/outboundEgress";
import {
  parseSep24Info,
  readSep24Info,
  SEP24_INFO_MAX_BYTES,
  sep24InfoUrl,
  type Sep24InfoReadResult,
} from "@/lib/stellar/sep24Info";
import type { DiscoveredAnchor } from "@/types/anchor";

const SERVER = "https://zeam.example/sep24";
const INFO = "https://zeam.example/sep24/info";

const FULL = `{
  "deposit": {
    "USDC": {"enabled": true, "min_amount": 0.10, "max_amount": 10000, "fee_fixed": 1.50, "fee_percent": 0.5},
    "NGNT": {"enabled": false}
  },
  "withdraw": {
    "USDC": {"enabled": true, "fee_minimum": "2.00"}
  },
  "fee": {"enabled": false},
  "features": {"account_creation": true}
}`;

function json(body: string, init: ResponseInit = {}): Response {
  return new Response(body, { status: 200, headers: { "content-type": "application/json" }, ...init });
}

function fetcherReturning(response: Response, seen: RequestInit[] = []) {
  return async (_url: string, init?: RequestInit) => {
    seen.push(init ?? {});
    return response;
  };
}

test("the info address is built from an HTTPS transfer server only", () => {
  assert.equal(sep24InfoUrl(SERVER), INFO);
  assert.equal(sep24InfoUrl(`${SERVER}/`), INFO);
  assert.equal(sep24InfoUrl("http://zeam.example/sep24"), null);
  assert.equal(sep24InfoUrl("https://user:pw@zeam.example/sep24"), null);
  assert.equal(sep24InfoUrl("not a url"), null);
});

test("a full file is recorded with numbers kept exactly as published", async () => {
  const seen: RequestInit[] = [];
  const result = await readSep24Info(SERVER, { fetcher: fetcherReturning(json(FULL), seen) });
  assert.equal(result?.status, "recorded");
  assert.ok(result && result.status === "recorded");
  const usdc = result.settings.deposit.find((row) => row.asset === "USDC");
  assert.deepEqual(usdc, {
    asset: "USDC",
    enabled: true,
    minAmount: "0.10",
    maxAmount: "10000",
    feeFixed: "1.50",
    feePercent: "0.5",
    feeMinimum: null,
  });
  assert.equal(result.settings.withdraw[0]?.feeMinimum, "2.00");
  assert.equal(result.settings.infoUrl, INFO);
  // No credentials, no redirects followed.
  assert.equal(seen[0]?.redirect, "manual");
  assert.equal(new Headers(seen[0]?.headers).get("authorization"), null);
});

test("a partly switched-off file keeps each asset's own enabled value", () => {
  const settings = parseSep24Info(FULL, INFO);
  assert.ok(settings);
  assert.deepEqual(settings.deposit.map((row) => [row.asset, row.enabled]), [["NGNT", false], ["USDC", true]]);
  assert.equal(settings.deposit.find((row) => row.asset === "NGNT")?.minAmount, null);
});

test("invalid files are rejected as a whole, never shown in part", () => {
  for (const body of [
    "not json",
    "[]",
    "{}",
    `{"deposit": []}`,
    `{"deposit": {"USDC": {"enabled": "yes"}}}`,
    `{"deposit": {"USDC": {"min_amount": -1}}}`,
    `{"deposit": {"USDC": {"min_amount": "1e3"}}}`,
    `{"deposit": {"<script>": {"enabled": true}}}`,
  ]) {
    assert.equal(parseSep24Info(body, INFO), null, body);
  }
});

test("wrong content type, redirects and other statuses are not recorded", async () => {
  const html = await readSep24Info(SERVER, { fetcher: fetcherReturning(json(FULL, { headers: { "content-type": "text/html" } })) });
  assert.equal(html?.status, "invalid");
  const redirect = await readSep24Info(SERVER, {
    fetcher: fetcherReturning(new Response(null, { status: 302, headers: { location: "https://elsewhere.example" } })),
  });
  assert.equal(redirect?.status, "unreachable");
  const auth = await readSep24Info(SERVER, { fetcher: fetcherReturning(new Response("{}", { status: 403 })) });
  assert.equal(auth?.status, "authentication_required");
});

test("a server that does not answer in time is recorded as a timeout", async () => {
  const result = await readSep24Info(SERVER, {
    timeoutMs: 20,
    fetcher: (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      }),
  });
  assert.equal(result?.status, "timeout");
});

test("a very large file is refused by its declared size and while reading", async () => {
  const declared = await readSep24Info(SERVER, {
    fetcher: fetcherReturning(json("{}", { headers: { "content-type": "application/json", "content-length": String(SEP24_INFO_MAX_BYTES + 1) } })),
  });
  assert.equal(declared?.status, "too_large");
  const big = `{"deposit": {"USDC": {"enabled": true}}, "pad": "${"x".repeat(SEP24_INFO_MAX_BYTES)}"}`;
  const streamed = await readSep24Info(SERVER, { fetcher: fetcherReturning(json(big)) });
  assert.equal(streamed?.status, "too_large");
});

test("network failures and blocked addresses are recorded, never thrown", async () => {
  const failed = await readSep24Info(SERVER, { fetcher: async () => { throw new TypeError("fetch failed"); } });
  assert.equal(failed?.status, "unreachable");
  const blocked = await readSep24Info(SERVER, {
    fetcher: async () => { throw new EgressPolicyError("DISALLOWED_ADDRESS", "zeam.example"); },
  });
  assert.equal(blocked?.status, "blocked");
  const dns = await readSep24Info(SERVER, {
    fetcher: async () => { throw new EgressPolicyError("DNS_FAILURE", "zeam.example"); },
  });
  assert.equal(dns?.status, "unreachable");
});

function anchorWith(endpoints: DiscoveredAnchor["endpoints"]): DiscoveredAnchor {
  return Object.freeze({
    slug: "zeam",
    name: "Zeam",
    homeDomain: "zeam.example",
    tomlUrl: "https://zeam.example/.well-known/stellar.toml",
    organizationName: "Zeam",
    networkPassphrase: "Public Global Stellar Network ; September 2015",
    seps: Object.freeze([1, 24] as const),
    isTransferCapable: true,
    endpoints: Object.freeze(endpoints),
    assets: Object.freeze([]),
  });
}

function syncDependencies(anchor: DiscoveredAnchor, overrides: Partial<AnchorSyncDependencies>): AnchorSyncDependencies {
  return {
    allocateOrder: async () => BigInt(1),
    discover: async () => anchor,
    persist: async (value) => ({ slug: value.slug, status: AnchorStatus.LIVE } as never),
    markDown: async () => "NOT_FOUND",
    now: () => new Date("2026-12-22T10:00:00.000Z"),
    ...overrides,
  };
}

test("sync reads and saves published settings after a successful sync", async () => {
  const saved: Array<[string, Sep24InfoReadResult["status"], string]> = [];
  const result = await syncAnchorRegistry(
    [{ slug: "zeam", name: "Zeam", homeDomain: "zeam.example" }],
    syncDependencies(anchorWith({ transferServerSep24: SERVER }), {
      readTransferSettings: (server) => readSep24Info(server, { fetcher: fetcherReturning(json(FULL)) }),
      saveTransferSettings: async (slug, read, at) => { saved.push([slug, read.status, at.toISOString()]); },
    }),
  );
  assert.equal(result.succeeded, 1);
  assert.deepEqual(saved, [["zeam", "recorded", "2026-12-22T10:00:00.000Z"]]);
});

test("a settings failure never changes the anchor's sync result", async () => {
  const result = await syncAnchorRegistry(
    [{ slug: "zeam", name: "Zeam", homeDomain: "zeam.example" }],
    syncDependencies(anchorWith({ transferServerSep24: SERVER }), {
      readTransferSettings: async () => { throw new Error("boom"); },
      saveTransferSettings: async () => { throw new Error("not reached"); },
    }),
  );
  assert.equal(result.succeeded, 1);
  assert.equal(result.failed, 0);
});

test("anchors without a SEP-24 server are not contacted", async () => {
  let reads = 0;
  await syncAnchorRegistry(
    [{ slug: "zeam", name: "Zeam", homeDomain: "zeam.example" }],
    syncDependencies(anchorWith({}), {
      readTransferSettings: async () => { reads += 1; return null; },
      saveTransferSettings: async () => undefined,
    }),
  );
  assert.equal(reads, 0);
});

test("the public shape keeps saved settings after a failed read and drops a bad saved value", () => {
  const parsed = parseSep24Info(FULL, INFO);
  const kept = serializeTransferSettings({
    lastStatus: "timeout",
    attemptedAt: new Date("2026-12-22T10:00:00.000Z"),
    recordedAt: new Date("2026-12-21T10:00:00.000Z"),
    settings: parsed,
  });
  assert.equal(kept?.latestRead.status, "timeout");
  assert.equal(kept?.recorded?.recordedAt, "2026-12-21T10:00:00.000Z");
  assert.equal(kept?.recorded?.deposit.find((row) => row.asset === "USDC")?.minAmount, "0.10");

  const bad = serializeTransferSettings({
    lastStatus: "recorded",
    attemptedAt: new Date("2026-12-22T10:00:00.000Z"),
    recordedAt: new Date("2026-12-22T10:00:00.000Z"),
    settings: { infoUrl: "javascript:alert(1)", deposit: [], withdraw: [] },
  });
  assert.equal(bad?.recorded, null);
  assert.equal(serializeTransferSettings({ lastStatus: "made-up", attemptedAt: new Date(), recordedAt: null, settings: null }), null);
});
