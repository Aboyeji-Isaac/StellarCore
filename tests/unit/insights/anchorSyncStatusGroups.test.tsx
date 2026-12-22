import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { AnchorSyncStatusGroupsClient } from "@/app/insights/anchor-sync-status-groups/client";
import {
  groupAnchorsBySyncStatus,
  visibleStatusBuckets,
  type SyncStatusFilter,
} from "@/app/insights/anchor-sync-status-groups/logic";
import type { AnchorDirectoryRecord } from "@/lib/api/anchorRepository";
import { getAnchorsApiResult } from "@/lib/api/anchors";
import type { AnchorsApiResult, PublicAnchorStatus } from "@/types/api/anchors";
import {
  exposeReactForClassicJsx,
  fixtureAsApiResult,
  withTestAppRouter,
} from "../../support/dashboardContracts";

exposeReactForClassicJsx();

const pageSource = readFileSync(
  new URL("../../../app/insights/anchor-sync-status-groups/page.tsx", import.meta.url),
  "utf8",
);

// No lastSyncedAt: the record is also spread into public summaries below.
function record(slug: string, status: string): Omit<AnchorDirectoryRecord, "lastSyncedAt"> {
  return {
    slug,
    name: slug.toUpperCase(),
    homeDomain: `${slug}.example`,
    // Cast on purpose: the database can hold a value the type does not list.
    status: status as PublicAnchorStatus,
    seps: [1, 38],
    corridorCount: 1,
  };
}

/** A real 200 result, produced by the public API serializer from directory records. */
async function apiResult(records: readonly AnchorDirectoryRecord[]): Promise<AnchorsApiResult> {
  return getAnchorsApiResult({ repository: { findAll: async () => records, findBySlug: async () => null } });
}

function render(result: AnchorsApiResult, initialFilter?: SyncStatusFilter): string {
  return renderToStaticMarkup(
    withTestAppRouter(<AnchorSyncStatusGroupsClient result={result} initialFilter={initialFilter} />),
  );
}

/** Slugs listed in one rendered status group, in order. */
function groupMembers(markup: string, status: string): string[] | null {
  const match = new RegExp(`data-status-group="${status}"[\\s\\S]*?</section>`).exec(markup);
  if (!match) return null;
  return [...match[0].matchAll(/href="\/anchors\/([^"]+)"/g)].map((m) => m[1] as string);
}

const ALL_FOUR = [
  record("alpha", "LIVE"),
  record("bravo", "DEGRADED"),
  record("charlie", "DOWN"),
  record("delta", "UNKNOWN"),
  record("echo", "LIVE"),
];

test("the API result keeps the field name `status`, which the grouping reads", async () => {
  const result = await apiResult(ALL_FOUR);
  assert.equal(result.status, 200);
  if (result.status !== 200) return;
  assert.ok("status" in (result.body.anchors[0] ?? {}));
  assert.equal("syncStatus" in (result.body.anchors[0] ?? {}), false);
});

test("anchors are grouped by each of the four statuses exactly as returned", async () => {
  const markup = render(await apiResult(ALL_FOUR));
  assert.deepEqual(groupMembers(markup, "LIVE"), ["alpha", "echo"]);
  assert.deepEqual(groupMembers(markup, "DEGRADED"), ["bravo"]);
  assert.deepEqual(groupMembers(markup, "DOWN"), ["charlie"]);
  assert.deepEqual(groupMembers(markup, "UNKNOWN"), ["delta"]);
  assert.equal(groupMembers(markup, "UNEXPECTED"), null, "no unexpected group without unexpected values");
});

test("the canonical anchors.list.success fixture groups all three anchors as LIVE", () => {
  const markup = render(fixtureAsApiResult<AnchorsApiResult>("anchors.list.success"));
  assert.deepEqual(groupMembers(markup, "LIVE"), ["cowrie", "moneygram", "zeam"]);
  assert.deepEqual(groupMembers(markup, "DOWN"), []);
});

test("an unexpected status is shown as received, not hidden or converted", async () => {
  const result = await apiResult([
    record("alpha", "LIVE"),
    record("lower", "live"),
    record("spaced", " DOWN"),
    record("future", "MAINTENANCE"),
  ]);
  const markup = render(result);
  assert.deepEqual(groupMembers(markup, "LIVE"), ["alpha"]);
  assert.deepEqual(groupMembers(markup, "DOWN"), []);
  assert.deepEqual(groupMembers(markup, "UNEXPECTED"), ["future", "lower", "spaced"]);
  assert.match(markup, /status: &quot;live&quot;/);
  assert.match(markup, /status: &quot; DOWN&quot;/);
  assert.match(markup, /status: &quot;MAINTENANCE&quot;/);
  assert.match(markup, /UNEXPECTED \(3\)/);
});

test("a non-string status is kept in its JSON form", () => {
  const grouped = groupAnchorsBySyncStatus([
    { ...record("nil", "LIVE"), status: null as unknown as PublicAnchorStatus, isTransferCapable: false },
  ]);
  assert.deepEqual(grouped.unexpectedValues, ["null"]);
  assert.equal(grouped.groups.UNEXPECTED.length, 1);
});

test("a repeated slug is counted once and reported", async () => {
  const markup = render(await apiResult([record("alpha", "LIVE"), record("alpha", "DOWN")]));
  assert.deepEqual(groupMembers(markup, "LIVE"), ["alpha"]);
  assert.deepEqual(groupMembers(markup, "DOWN"), []);
  assert.match(markup, /Repeated anchor entries counted once: alpha/);
});

test("the page says the status is the last synchronized state, not live uptime", async () => {
  for (const result of [
    await apiResult(ALL_FOUR),
    fixtureAsApiResult<AnchorsApiResult>("anchors.list.empty"),
    fixtureAsApiResult<AnchorsApiResult>("anchors.list.error_500"),
  ]) {
    const markup = render(result);
    assert.match(markup, /last synchronized state/);
    assert.match(markup, /not live uptime/);
  }
});

test("an empty directory and a failed request render as different states", () => {
  const empty = render(fixtureAsApiResult<AnchorsApiResult>("anchors.list.empty"));
  const failed = render(fixtureAsApiResult<AnchorsApiResult>("anchors.list.error_500"));

  assert.match(empty, /role="status"/);
  assert.match(empty, /data-evidence-state="empty"/);
  assert.match(empty, /No anchors are recorded in the public anchor directory\./);
  assert.doesNotMatch(empty, /role="alert"/);

  assert.match(failed, /role="alert"/);
  assert.match(failed, /data-evidence-state="unavailable"/);
  assert.match(failed, /Unable to load anchors\./);
  assert.doesNotMatch(failed, /No anchors are recorded/);

  for (const markup of [empty, failed]) {
    assert.doesNotMatch(markup, /data-status-group=/, "no status groups without anchors");
    assert.doesNotMatch(markup, /aria-pressed/, "no filter without anchors");
  }
});

test("the status filter is a labelled group of native buttons with pressed state", async () => {
  const markup = render(await apiResult(ALL_FOUR));
  assert.match(markup, /role="group" aria-label="Filter anchors by last synchronized status"/);
  const buttons = [...markup.matchAll(/<button type="button" aria-pressed="(true|false)"[^>]*>([^<]*)<\/button>/g)];
  assert.deepEqual(
    buttons.map((m) => [m[2], m[1]]),
    [
      ["All (5)", "true"],
      ["LIVE (2)", "false"],
      ["DEGRADED (1)", "false"],
      ["DOWN (1)", "false"],
      ["UNKNOWN (1)", "false"],
    ],
  );
  // Native buttons are reachable with Tab and activate with Enter or Space;
  // each one also shows a visible focus ring.
  for (const [button] of markup.matchAll(/<button[^>]*>/g)) {
    assert.match(button, /focus-visible:outline-2/);
    assert.doesNotMatch(button, /tabindex="-1"/);
  }
});

test("the filter shows only the chosen group", async () => {
  const result = await apiResult([...ALL_FOUR, record("future", "MAINTENANCE")]);
  const down = render(result, "DOWN");
  assert.deepEqual(groupMembers(down, "DOWN"), ["charlie"]);
  for (const other of ["LIVE", "DEGRADED", "UNKNOWN", "UNEXPECTED"]) {
    assert.equal(groupMembers(down, other), null, `${other} hidden by the DOWN filter`);
  }
  assert.match(down, /aria-pressed="true"[^>]*>DOWN \(1\)/);

  const unexpected = render(result, "UNEXPECTED");
  assert.deepEqual(groupMembers(unexpected, "UNEXPECTED"), ["future"]);
  assert.equal(groupMembers(unexpected, "LIVE"), null);
});

test("ALL shows the four documented groups, plus UNEXPECTED only when used", () => {
  const plain = groupAnchorsBySyncStatus([record("alpha", "LIVE")].map((r) => ({ ...r, isTransferCapable: true })));
  assert.deepEqual(visibleStatusBuckets(plain, "ALL"), ["LIVE", "DEGRADED", "DOWN", "UNKNOWN"]);
  const odd = groupAnchorsBySyncStatus([record("odd", "X")].map((r) => ({ ...r, isTransferCapable: true })));
  assert.deepEqual(visibleStatusBuckets(odd, "ALL"), ["LIVE", "DEGRADED", "DOWN", "UNKNOWN", "UNEXPECTED"]);
  assert.deepEqual(visibleStatusBuckets(odd, "DOWN"), ["DOWN"]);
});

test("the page reads the public anchors API through the read-only helper", () => {
  assert.match(pageSource, /getAnchorsApiResult\(\)/);
  assert.match(pageSource, /<AnchorSyncStatusGroupsClient result=\{result\} \/>/);
  assert.match(pageSource, /<ProductHeader current="dashboard" \/>/);
  assert.match(pageSource, /id="main-content"/);
  assert.doesNotMatch(pageSource, /syncStatus/);
});
