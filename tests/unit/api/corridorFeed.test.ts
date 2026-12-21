import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { GET, dynamic } from "@/app/corridors/[slug]/feed.xml/route";
import {
  buildCorridorFeed,
  escapeXml,
  MAX_FEED_ENTRIES,
} from "@/lib/api/corridorFeed";
import { handleCorridorFeedRequest } from "@/lib/api/requestHandlers";
import { createFileStaleEvidenceStore } from "@/lib/api/staleEvidence";
import type { PublicRateHistoryResponse } from "@/types/api/rateHistory";
import type {
  CorridorRateHistory,
  CorridorRateHistoryReadResult,
  RateHistoryObservation,
} from "@/types/rateHistory";

const SLUG = "usdc-us-brl-br";
const NOW = new Date("2026-12-17T12:00:00.000Z");
const ORIGIN = "https://stellarcore.example";
const URL_FOR = (slug = SLUG) => `${ORIGIN}/corridors/${slug}/feed.xml`;

function observation(
  anchorSlug: string,
  capturedAt: string,
  overrides: Partial<RateHistoryObservation> = {},
): RateHistoryObservation {
  return Object.freeze({
    anchorSlug,
    anchorName: anchorSlug.toUpperCase(),
    rate: "5.1",
    sourceAmount: "100",
    destinationAmount: "19.6",
    fee: "1",
    capturedAt,
    ...overrides,
  });
}

function history(
  slices: ReadonlyArray<readonly RateHistoryObservation[]>,
): CorridorRateHistory {
  return Object.freeze({
    ok: true,
    corridor: Object.freeze({
      slug: SLUG,
      sourceAsset: "USDC",
      sourceCountry: "US",
      destinationAsset: "BRL",
      destinationCountry: "BR",
    }),
    evaluatedAt: NOW.toISOString(),
    windowDays: 30,
    points: Object.freeze(
      slices.map((observations) =>
        Object.freeze({
          timestamp: observations[0]!.capturedAt,
          medianRate: null,
          state: "insufficient_fresh_sources" as const,
          sourceCount: observations.length,
          freshSourceCount: observations.length,
          observations: Object.freeze([...observations]),
        }),
      ),
    ),
  });
}

async function fetchFeed(
  read: () => Promise<CorridorRateHistoryReadResult>,
  options: { slug?: string; store?: ReturnType<typeof createFileStaleEvidenceStore>; now?: Date } = {},
): Promise<Response> {
  return handleCorridorFeedRequest(
    new Request(URL_FOR(options.slug), { headers: { "x-forwarded-for": "198.51.100.77" } }),
    options.slug ?? SLUG,
    {
      now: () => options.now ?? NOW,
      readHistory: read,
      reportError: () => {},
      ...(options.store ? { staleEvidenceStore: options.store } : {}),
    },
  );
}

async function tempStore() {
  const directory = await mkdtemp(join(tmpdir(), "stellar-feed-"));
  return {
    store: createFileStaleEvidenceStore(directory),
    cleanup: () => rm(directory, { recursive: true, force: true }),
  };
}

/** Minimal well-formedness check: balanced tags, legal entities, one root. */
function assertWellFormedXml(xml: string): void {
  assert.match(xml, /^<\?xml version="1\.0" encoding="utf-8"\?>\n<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom">/);
  assert.equal(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(xml), false, "illegal control character");
  assert.equal(/&(?!(?:amp|lt|gt|quot|apos);)/.test(xml), false, "unescaped ampersand");
  const stack: string[] = [];
  for (const match of xml.replace(/^<\?xml[^>]*\?>/, "").matchAll(/<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g)) {
    const [, closing, name, , selfClosing] = match;
    if (selfClosing) continue;
    if (closing) assert.equal(stack.pop(), name, `mismatched </${name}>`);
    else stack.push(name!);
  }
  assert.deepEqual(stack, []);
  assert.equal(xml.replace(/<[^>]*>/g, "").includes("<"), false, "stray < in text");
}

function entryIds(xml: string): string[] {
  return [...xml.matchAll(/<entry>\s*<id>([^<]*)<\/id>/g)].map((match) => match[1]!);
}

test("several observations become one entry each, newest first, as valid Atom", async () => {
  const response = await fetchFeed(async () =>
    history([
      [observation("zeam", "2026-12-17T08:00:00.000Z")],
      [observation("zeam", "2026-12-17T10:00:00.000Z", { rate: "5.25" }), observation("moneygram", "2026-12-17T10:00:00.000Z")],
    ]),
  );
  const xml = await response.text();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/atom+xml; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-evidence-state"), null);
  assertWellFormedXml(xml);
  assert.deepEqual(entryIds(xml), [
    `urn:stellarcore:corridor:${SLUG}:observation:moneygram:2026-12-17T10:00:00.000Z`,
    `urn:stellarcore:corridor:${SLUG}:observation:zeam:2026-12-17T10:00:00.000Z`,
    `urn:stellarcore:corridor:${SLUG}:observation:zeam:2026-12-17T08:00:00.000Z`,
  ]);
  assert.match(xml, /<title>ZEAM: 5\.25 USDC per 1 BRL<\/title>/);
  assert.match(xml, /<updated>2026-12-17T10:00:00\.000Z<\/updated>/);
  assert.match(xml, new RegExp(`<link rel="self" type="application/atom\\+xml" href="${URL_FOR().replaceAll(".", "\\.")}"/>`));
  assert.equal(
    xml.split(`<link rel="alternate" type="text/html" href="${ORIGIN}/corridors/${SLUG}"/>`).length - 1,
    4,
    "feed and each entry link to the corridor page",
  );
  assert.match(xml, /ZEAM recorded 5\.25 USDC per 1 BRL at 2026-12-17T10:00:00\.000Z\. A recorded indicative rate[^<]*not an offer or a firm quote\./);
});

test("an observation keeps its entry ID across reads and appears only once", async () => {
  const same = observation("zeam", "2026-12-17T10:00:00.000Z");
  const read = async () => history([[same], [same]]);

  const first = await (await fetchFeed(read)).text();
  const second = await (await fetchFeed(read, { now: new Date(NOW.getTime() + 3_600_000) })).text();

  assert.equal(entryIds(first).length, 1);
  assert.deepEqual(entryIds(first), entryIds(second));
  // The feed's own timestamp follows the data, not the read time.
  assert.match(first, /<updated>2026-12-17T10:00:00\.000Z<\/updated>\n  <link rel="self"/);
  assert.equal(first, second);
});

test("a corridor with no observations returns a valid, empty feed", async () => {
  const response = await fetchFeed(async () => history([]));
  const xml = await response.text();

  assert.equal(response.status, 200);
  assertWellFormedXml(xml);
  assert.deepEqual(entryIds(xml), []);
  assert.match(xml, new RegExp(`<updated>${NOW.toISOString()}</updated>`));
});

test("more than 50 observations are cut to the newest 50", async () => {
  const many = Array.from({ length: 70 }, (_, index) =>
    observation("zeam", new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString()),
  );
  const xml = await (await fetchFeed(async () => history(many.map((entry) => [entry])))).text();
  const ids = entryIds(xml);

  assert.equal(MAX_FEED_ENTRIES, 50);
  assert.equal(ids.length, 50);
  assert.match(ids[0]!, /2026-12-01T01:09:00\.000Z$/);
  assert.match(ids[49]!, /2026-12-01T00:20:00\.000Z$/);
});

test("special characters and invalid control characters are escaped in all inserted text", async () => {
  const nasty = `<script>alert("x")</script> & 'q' \u0000\u0008 ]]> \uD800`;
  const xml = await (await fetchFeed(async () =>
    history([[observation("zeam", "2026-12-17T10:00:00.000Z", { anchorName: nasty, rate: "1<2&3" })]]),
  )).text();

  assertWellFormedXml(xml);
  assert.equal(xml.includes("<script>"), false);
  assert.match(xml, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; &apos;q&apos; \uFFFD\uFFFD \]\]&gt; \uFFFD/);
  assert.match(xml, /1&lt;2&amp;3 USDC per 1 BRL/);
  assert.equal(escapeXml('a"b'), "a&quot;b");
});

test("attribute values are escaped too", () => {
  const body = buildCorridorFeed(
    {
      corridor: { slug: SLUG, sourceAsset: "USDC", sourceCountry: "US", destinationAsset: "BRL", destinationCountry: "BR" },
      evaluatedAt: NOW.toISOString(),
      windowDays: 30,
      points: [],
    } satisfies PublicRateHistoryResponse,
    'https://a.example/"><x',
  );

  assert.equal(body.includes('"><x'), false);
  assert.match(body, /&quot;&gt;&lt;x/);
});

test("an unknown corridor is a 404 error, never an empty feed", async () => {
  const response = await fetchFeed(async () => ({ ok: false, corridorSlug: SLUG, code: "CORRIDOR_NOT_FOUND" }));

  assert.equal(response.status, 404);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("content-type") ?? "", /json/);
  assert.equal((await response.json()).error.code, "corridor_not_found");
});

test("a malformed slug is a 404 and never reaches the database", async () => {
  let reads = 0;
  const response = await fetchFeed(async () => {
    reads += 1;
    return history([]);
  }, { slug: "Not_A_Slug" });

  assert.equal(response.status, 404);
  assert.equal(reads, 0);
});

test("a read failure is an error response, not an empty feed", async () => {
  const response = await fetchFeed(async () => {
    throw new Error("DATABASE_URL=secret");
  });
  const text = await response.text();

  assert.equal(response.status, 500);
  assert.equal(text.includes("secret"), false);
  assert.equal(text.includes("<feed"), false);
  assert.equal(JSON.parse(text).error.code, "internal_error");
});

test("a saved older copy is served with an explicit staleness notice", async () => {
  const { store, cleanup } = await tempStore();
  try {
    await fetchFeed(async () => history([[observation("zeam", "2026-12-17T11:59:00.000Z")]]), { store });
    const response = await fetchFeed(
      async () => {
        throw Object.assign(new Error("connection pool timed out"), { code: "P2024" });
      },
      { store, now: new Date(NOW.getTime() + 60_000) },
    );
    const xml = await response.text();

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-evidence-state"), "stale");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assertWellFormedXml(xml);
    assert.match(xml, /<subtitle>Served from a saved older copy generated at 2026-12-17T12:00:00\.000Z;/);
    assert.equal(entryIds(xml).length, 1);
  } finally {
    await cleanup();
  }
});

test("the shared public rate limit applies to the feed", async () => {
  const request = () =>
    new Request(URL_FOR("Bad_Slug"), { headers: { "x-forwarded-for": "203.0.113.250" } });
  const statuses = new Set<number>();

  for (let attempt = 0; attempt < 150; attempt += 1) {
    statuses.add((await handleCorridorFeedRequest(request(), "Bad_Slug")).status);
  }

  assert.deepEqual([...statuses].sort(), [404, 429]);
});

test("the route is dynamic and resolves the slug from its path parameter", async () => {
  assert.equal(dynamic, "force-dynamic");
  const response = await GET(new Request(URL_FOR("Bad_Slug")), {
    params: Promise.resolve({ slug: "Bad_Slug" }),
  });

  assert.equal(response.status, 404);
});
