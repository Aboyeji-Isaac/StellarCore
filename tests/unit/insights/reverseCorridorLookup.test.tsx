import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ReverseCorridorLookupClient } from "@/app/insights/reverse-corridor-lookup/client";
import type { CorridorDirectoryRecord } from "@/lib/api/corridorRepository";
import { getCorridorsApiResult } from "@/lib/api/corridors";
import type { CorridorsApiResult } from "@/types/api/corridors";
import { exposeReactForClassicJsx, withTestAppRouter } from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const pageSource = readFileSync(
  new URL("../../../app/insights/reverse-corridor-lookup/page.tsx", import.meta.url),
  "utf8",
);

function record(
  slug: string,
  [assetCodeFrom, countryFrom]: readonly [string, string],
  [assetCodeTo, countryTo]: readonly [string, string],
): CorridorDirectoryRecord {
  return { slug, assetCodeFrom, countryFrom, assetCodeTo, countryTo, anchorCount: 1 };
}

const OUTBOUND = record("usdc-us-brl-br", ["USDC", "US"], ["BRL", "BR"]);
const OPPOSITE = record("brl-br-usdc-us", ["BRL", "BR"], ["USDC", "US"]);

/** A real API result, produced by the public serializer from directory records. */
async function apiResult(records: readonly CorridorDirectoryRecord[]): Promise<CorridorsApiResult> {
  return getCorridorsApiResult({ repository: { findAll: async () => records } });
}

async function failedResult(): Promise<CorridorsApiResult> {
  return getCorridorsApiResult({
    repository: { findAll: async () => { throw new Error("database offline"); } },
    reportError: () => undefined,
  });
}

function render(result: CorridorsApiResult, initialSlug?: string): string {
  return renderToStaticMarkup(
    withTestAppRouter(<ReverseCorridorLookupClient result={result} initialSlug={initialSlug} />),
  );
}

function linkedCorridors(markup: string): string[] {
  return [...markup.matchAll(/href="\/corridors\/([^"]+)"/g)].map((match) => match[1] as string);
}

function assertNoMatch(markup: string) {
  assert.match(markup, /data-lookup-result="no-match"/);
  assert.match(markup, /No opposite corridor listed/);
  assert.deepEqual(linkedCorridors(markup), []);
}

test("a separate corridor with the exact opposite ends matches and links to its detail page", async () => {
  const result = await apiResult([OUTBOUND, OPPOSITE]);
  for (const [selected, expected] of [
    [OUTBOUND.slug, OPPOSITE.slug],
    [OPPOSITE.slug, OUTBOUND.slug],
  ] as const) {
    const markup = render(result, selected);
    assert.match(markup, /data-lookup-result="match"/);
    assert.deepEqual(linkedCorridors(markup), [expected]);
  }
});

test("a corridor without an opposite shows no match", async () => {
  const unrelated = record("ngnt-ng-ngn-ng", ["NGNT", "NG"], ["NGN", "NG"]);
  assertNoMatch(render(await apiResult([OUTBOUND, unrelated]), OUTBOUND.slug));
});

test("opposite assets with different countries do not match", async () => {
  assertNoMatch(render(await apiResult([
    OUTBOUND,
    record("brl-pt-usdc-us", ["BRL", "PT"], ["USDC", "US"]),
    record("brl-br-usdc-ca", ["BRL", "BR"], ["USDC", "CA"]),
  ]), OUTBOUND.slug));
});

test("opposite countries with different assets do not match, including by letter case", async () => {
  assertNoMatch(render(await apiResult([
    OUTBOUND,
    record("brl-br-usd-us", ["BRL", "BR"], ["USD", "US"]),
    record("brl-br-usdc-us-lower", ["BRL", "BR"], ["usdc", "US"]),
  ]), OUTBOUND.slug));
});

test("a corridor with identical ends does not match itself", async () => {
  assertNoMatch(render(await apiResult([record("usdc-us-usdc-us", ["USDC", "US"], ["USDC", "US"])])));
});

test("every reviewed corridor can be selected from a labelled native control", async () => {
  const markup = render(await apiResult([OUTBOUND, OPPOSITE]), OUTBOUND.slug);
  assert.match(markup, /<label for="reverse-lookup-corridor"/);
  assert.match(markup, /<select id="reverse-lookup-corridor"/);
  assert.deepEqual(
    [...markup.matchAll(/<option value="([^"]+)"/g)].map((match) => match[1]),
    [OPPOSITE.slug, OUTBOUND.slug],
  );
  assert.match(markup, /<option value="usdc-us-brl-br" selected=""/);
});

test("an empty directory and a failed request differ from each other and from no match", async () => {
  const empty = render(await apiResult([]));
  const failed = render(await failedResult());

  assert.match(empty, /data-evidence-state="empty"/);
  assert.match(empty, /No reviewed corridors are recorded/);
  assert.doesNotMatch(empty, /role="alert"/);

  assert.match(failed, /role="alert"/);
  assert.match(failed, /data-evidence-state="unavailable"/);
  assert.match(failed, /Unable to load corridors\./);
  assert.doesNotMatch(failed, /No reviewed corridors are recorded/);

  for (const markup of [empty, failed]) {
    assert.doesNotMatch(markup, /data-lookup-result=/);
    assert.doesNotMatch(markup, /<select/);
  }
});

test("every state says a match implies neither reversibility nor a possible transfer", async () => {
  for (const result of [
    await apiResult([OUTBOUND, OPPOSITE]),
    await apiResult([OUTBOUND]),
    await apiResult([]),
    await failedResult(),
  ]) {
    assert.match(
      render(result),
      /does not mean that either corridor is reversible, or that a transfer can be made in either direction/,
    );
  }
});

test("the page reads the public corridors API through the read-only helper", () => {
  assert.match(pageSource, /getCorridorsApiResult\(\)/);
  assert.match(pageSource, /<ReverseCorridorLookupClient result=\{result\} \/>/);
  assert.match(pageSource, /<ProductHeader current="dashboard" \/>/);
  assert.match(pageSource, /id="main-content"/);
});
