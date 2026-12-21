import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  buildReputationEndpointUrl,
  checkReputationFreshness,
  DEFAULT_RETRY_DELAYS_MS,
  FRESHNESS_ALERT_MARKER,
  FRESHNESS_ALERT_TITLE,
  STELLARCORE_SITE_URL,
  syncFreshnessAlertIssue,
  type FreshnessIssueClient,
  type OpenAlertIssue,
} from "@/lib/monitoring/reputationFreshness";
import { runReputationFreshnessCli } from "@/scripts/check-reputation-freshness";

const CHECK_TIME = new Date("2026-12-18T12:00:00.000Z");

function readFixture(name: string): string {
  return readFileSync(
    new URL(`../../fixtures/reputation-freshness/${name}`, import.meta.url),
    "utf8",
  );
}

function fixtureResponse(
  name: string,
  status = 200,
  contentType = "application/json",
): Response {
  return new Response(readFixture(name), {
    status,
    headers: { "content-type": contentType },
  });
}

function createMemoryIssueClient(initial: OpenAlertIssue[] = []): {
  client: FreshnessIssueClient;
  created: Array<{ number: number; title: string; body: string }>;
  listCalls: () => number;
} {
  const issues: OpenAlertIssue[] = [...initial];
  const created: Array<{ number: number; title: string; body: string }> = [];
  let nextNumber = 100;
  let lists = 0;

  return {
    client: {
      listOpenIssues: async () => {
        lists += 1;
        return [...issues];
      },
      createIssue: async (input) => {
        const number = nextNumber++;
        const item = { number, title: input.title, body: input.body };
        created.push(item);
        issues.push(item);
        return { number };
      },
    },
    created,
    listCalls: () => lists,
  };
}

test("current reputation data produces fresh status and opens no issue", async () => {
  const requestedUrls: string[] = [];
  const sleepCalls: number[] = [];

  const result = await checkReputationFreshness({
    now: () => CHECK_TIME,
    fetcher: async (input) => {
      requestedUrls.push(String(input));
      return fixtureResponse("fresh.json", 200);
    },
    sleep: async (ms) => {
      sleepCalls.push(ms);
    },
  });

  assert.deepEqual(requestedUrls, [
    buildReputationEndpointUrl(STELLARCORE_SITE_URL),
  ]);
  assert.deepEqual(sleepCalls, []);
  assert.equal(result.status, "fresh");
  assert.equal(result.shouldOpenIssue, false);
  assert.equal(result.attempts, 1);
  assert.equal(result.newestComputedAt, "2026-12-18T00:00:00.000Z");
  assert.equal(result.ageHours, 12);
  assert.equal(result.issue, null);

  const tracker = createMemoryIssueClient();
  const syncResult = await syncFreshnessAlertIssue(result, tracker.client);
  assert.deepEqual(syncResult, { action: "none", reason: "data_is_fresh" });
  assert.equal(tracker.listCalls(), 0);
  assert.equal(tracker.created.length, 0);
});

test("reputation data at exactly 48 hours old stays current, and over 48 hours is stale", async () => {
  const exact48h = new Date("2026-12-20T00:00:00.000Z");
  const atBoundary = await checkReputationFreshness({
    now: () => exact48h,
    fetcher: async () => fixtureResponse("fresh.json", 200),
    sleep: async () => {},
  });
  assert.equal(atBoundary.status, "fresh");
  assert.equal(atBoundary.shouldOpenIssue, false);

  const over48h = new Date("2026-12-20T00:00:01.000Z");
  const pastBoundary = await checkReputationFreshness({
    now: () => over48h,
    fetcher: async () => fixtureResponse("fresh.json", 200),
    sleep: async () => {},
  });
  assert.equal(pastBoundary.status, "stale_data");
  assert.equal(pastBoundary.shouldOpenIssue, true);
});

test("old data, API error, unreadable response, and missing time each produce a clear, distinct message", async () => {
  const sleepForApiError: number[] = [];
  const sleepForUnreadable: number[] = [];

  const stale = await checkReputationFreshness({
    now: () => CHECK_TIME,
    fetcher: async () => fixtureResponse("stale.json", 200),
    sleep: async () => {},
  });

  const apiError = await checkReputationFreshness({
    now: () => CHECK_TIME,
    fetcher: async () => fixtureResponse("api-error-500.json", 500),
    sleep: async (ms) => {
      sleepForApiError.push(ms);
    },
  });

  const unreadableHtml = await checkReputationFreshness({
    now: () => CHECK_TIME,
    fetcher: async () => fixtureResponse("unreadable.html", 200, "text/html"),
    sleep: async (ms) => {
      sleepForUnreadable.push(ms);
    },
  });

  const unreadableShape = await checkReputationFreshness({
    now: () => CHECK_TIME,
    fetcher: async () => fixtureResponse("unreadable-shape.json", 200),
    sleep: async () => {},
  });

  const missingTime = await checkReputationFreshness({
    now: () => CHECK_TIME,
    fetcher: async () => fixtureResponse("missing-computed-at.json", 200),
    sleep: async () => {},
  });

  const emptyList = await checkReputationFreshness({
    now: () => CHECK_TIME,
    fetcher: async () => fixtureResponse("empty-list.json", 200),
    sleep: async () => {},
  });

  assert.equal(stale.status, "stale_data");
  assert.equal(stale.attempts, 1);
  assert.equal(stale.newestComputedAt, "2026-10-01T00:05:00.000Z");
  assert.match(stale.message, /Stale reputation data:/);
  assert.match(stale.message, /2026-10-01T00:05:00\.000Z/);
  assert.match(stale.message, /48-hour limit/);

  assert.equal(apiError.status, "api_error");
  assert.equal(apiError.attempts, 3);
  assert.equal(apiError.httpStatus, 500);
  assert.deepEqual(sleepForApiError, [...DEFAULT_RETRY_DELAYS_MS]);
  assert.match(apiError.message, /API error reading \/api\/reputation:/);
  assert.match(apiError.message, /HTTP 500/);

  assert.equal(unreadableHtml.status, "unreadable_response");
  assert.equal(unreadableHtml.attempts, 3);
  assert.deepEqual(sleepForUnreadable, [...DEFAULT_RETRY_DELAYS_MS]);
  assert.match(
    unreadableHtml.message,
    /Unreadable response from \/api\/reputation:/,
  );
  assert.match(unreadableHtml.message, /not valid JSON/);

  assert.equal(unreadableShape.status, "unreadable_response");
  assert.match(unreadableShape.message, /missing a valid reputation array/);

  assert.equal(missingTime.status, "missing_computed_at");
  assert.equal(missingTime.attempts, 1);
  assert.equal(missingTime.recordCount, 2);
  assert.match(missingTime.message, /Missing reputation timestamp:/);

  assert.equal(emptyList.status, "missing_computed_at");
  assert.equal(emptyList.recordCount, 0);
  assert.match(emptyList.message, /0 reputation records/);

  // Every failure class produces a distinct message and issue body.
  const distinctMessages = new Set([
    stale.message,
    apiError.message,
    unreadableHtml.message,
    missingTime.message,
  ]);
  assert.equal(distinctMessages.size, 4);

  for (const failure of [stale, apiError, unreadableHtml, missingTime]) {
    assert.equal(failure.shouldOpenIssue, true);
    assert.ok(failure.issue);
    assert.equal(failure.issue.title, FRESHNESS_ALERT_TITLE);
    assert.equal(failure.issue.marker, FRESHNESS_ALERT_MARKER);
    assert.ok(failure.issue.body.includes(FRESHNESS_ALERT_MARKER));
    assert.ok(failure.issue.body.includes(failure.message));
  }
});

test("network failures retry with spaced delays and recover if a retry returns fresh data", async () => {
  let attempt = 0;
  const sleepCalls: number[] = [];

  const recovered = await checkReputationFreshness({
    now: () => CHECK_TIME,
    fetcher: async () => {
      attempt += 1;
      if (attempt < 3) {
        throw new Error("connection reset");
      }
      return fixtureResponse("fresh.json", 200);
    },
    sleep: async (ms) => {
      sleepCalls.push(ms);
    },
  });

  assert.equal(recovered.status, "fresh");
  assert.equal(recovered.shouldOpenIssue, false);
  assert.equal(recovered.attempts, 3);
  assert.deepEqual(sleepCalls, [...DEFAULT_RETRY_DELAYS_MS]);

  const persistentNetworkError = await checkReputationFreshness({
    now: () => CHECK_TIME,
    fetcher: async () => {
      throw new Error("ECONNREFUSED");
    },
    sleep: async () => {},
  });
  assert.equal(persistentNetworkError.status, "api_error");
  assert.equal(persistentNetworkError.attempts, 3);
  assert.match(persistentNetworkError.message, /network request failed/);
});

test("repeated failures never create a second open issue", async () => {
  const stale = await checkReputationFreshness({
    now: () => CHECK_TIME,
    fetcher: async () => fixtureResponse("stale.json", 200),
    sleep: async () => {},
  });
  const apiError = await checkReputationFreshness({
    now: () => CHECK_TIME,
    fetcher: async () => fixtureResponse("api-error-500.json", 500),
    sleep: async () => {},
  });

  // An unrelated open pull request containing text must not block creating the issue.
  const tracker = createMemoryIssueClient([
    {
      number: 55,
      title: "Unrelated PR",
      body: FRESHNESS_ALERT_MARKER,
      isPullRequest: true,
    },
  ]);

  const first = await syncFreshnessAlertIssue(stale, tracker.client);
  assert.deepEqual(first, { action: "created", issueNumber: 100 });
  assert.equal(tracker.created.length, 1);

  const secondSameFailure = await syncFreshnessAlertIssue(stale, tracker.client);
  assert.deepEqual(secondSameFailure, {
    action: "skipped_existing",
    existingIssueNumber: 100,
  });
  assert.equal(tracker.created.length, 1);

  const thirdDifferentFailure = await syncFreshnessAlertIssue(
    apiError,
    tracker.client,
  );
  assert.deepEqual(thirdDifferentFailure, {
    action: "skipped_existing",
    existingIssueNumber: 100,
  });
  assert.equal(tracker.created.length, 1);
});

test("CLI runs against saved sample responses, writes JSON output, and uses the single default site address", async () => {
  const stdoutChunks: string[] = [];
  const writtenFiles = new Map<string, string>();
  const requestedUrls: string[] = [];

  const result = await runReputationFreshnessCli({
    argv: ["--output", "freshness-result.json"],
    env: {},
    checkOptions: {
      now: () => CHECK_TIME,
      fetcher: async (input) => {
        requestedUrls.push(String(input));
        return fixtureResponse("stale.json", 200);
      },
      sleep: async () => {},
    },
    writeStdout: (text) => {
      stdoutChunks.push(text);
    },
    writeOutputFile: async (path, content) => {
      writtenFiles.set(path, content);
    },
  });

  assert.deepEqual(requestedUrls, [
    buildReputationEndpointUrl(STELLARCORE_SITE_URL),
  ]);
  assert.equal(result.status, "stale_data");
  assert.equal(result.shouldOpenIssue, true);
  assert.equal(writtenFiles.has("freshness-result.json"), true);

  const parsedFile = JSON.parse(
    writtenFiles.get("freshness-result.json")!,
  ) as { status: string; shouldOpenIssue: boolean; issue: { marker: string } };
  assert.equal(parsedFile.status, "stale_data");
  assert.equal(parsedFile.shouldOpenIssue, true);
  assert.equal(parsedFile.issue.marker, FRESHNESS_ALERT_MARKER);
  assert.equal(stdoutChunks.join(""), writtenFiles.get("freshness-result.json"));
});

test("monitoring workflow is daily/manual only, least-privilege, secret-free, and uses a non-colliding job name", () => {
  const workflow = readFileSync(
    new URL(
      "../../../.github/workflows/monitor-reputation-freshness.yml",
      import.meta.url,
    ),
    "utf8",
  );

  // Daily schedule and manual trigger only — never on pull requests.
  const triggerBlock = workflow.split(/\r?\npermissions:/)[0] ?? workflow;
  assert.match(triggerBlock, /^\s+schedule:\s*$/m);
  assert.match(triggerBlock, /cron:\s*"\d+\s+\d+\s+\*\s+\*\s+\*"/);
  assert.match(triggerBlock, /^\s+workflow_dispatch:\s*$/m);
  assert.doesNotMatch(triggerBlock, /\bpull_request(_target)?\b/);

  // Minimal permissions: contents: read and issues: write only.
  assert.match(
    workflow,
    /permissions:\r?\n\s+contents:\s*read\r?\n\s+issues:\s*write\r?\n/,
  );
  assert.doesNotMatch(workflow, /pull-requests:\s*write|contents:\s*write/);

  // Uses no database access and no project secrets (only built-in GITHUB_TOKEN).
  const secretRefs = [...workflow.matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(secretRefs, ["GITHUB_TOKEN"]);
  assert.doesNotMatch(workflow, /DATABASE_URL|CRON_SECRET|prisma/i);

  // Site address is set in one place (lib/monitoring/reputationFreshness.ts), not duplicated in YAML.
  assert.equal(workflow.includes(STELLARCORE_SITE_URL), false);

  // Job name differs from every required check.
  assert.match(workflow, /name:\s*monitor scheduled reputation freshness/);
  assert.doesNotMatch(
    workflow,
    /Scan untrusted PR changes|Lint, typecheck, test, build/,
  );
});
