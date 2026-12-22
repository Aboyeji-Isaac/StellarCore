import type { PublicReputationListResponse } from "@/types/api/reputation";

/**
 * Single source of truth for the public StellarCore site address checked by
 * the scheduled reputation freshness monitor (#788).
 */
export const STELLARCORE_SITE_URL = "https://stellarcore.vercel.app";

export const REPUTATION_API_PATH = "/api/reputation";
export const MAX_REPUTATION_AGE_HOURS = 48;
export const MAX_REPUTATION_AGE_MS = MAX_REPUTATION_AGE_HOURS * 60 * 60 * 1000;
export const DEFAULT_MAX_ATTEMPTS = 3;
export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = Object.freeze([
  5_000,
  15_000,
]);
export const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
export const MAX_RESPONSE_BYTES = 1_000_000;

export const FRESHNESS_ALERT_MARKER =
  "<!-- stellarcore-scheduled-freshness-alert -->";
export const FRESHNESS_ALERT_TITLE =
  "Scheduled reputation data has stopped updating";

export type FreshnessCheckStatus =
  | "fresh"
  | "stale_data"
  | "api_error"
  | "unreadable_response"
  | "missing_computed_at";

export type FreshnessIssueDraft = Readonly<{
  marker: string;
  title: string;
  body: string;
}>;

export type ReputationFreshnessCheckResult = Readonly<{
  status: FreshnessCheckStatus;
  shouldOpenIssue: boolean;
  endpoint: string;
  checkedAt: string;
  attempts: number;
  message: string;
  newestComputedAt: string | null;
  ageHours: number | null;
  httpStatus: number | null;
  recordCount: number | null;
  issue: FreshnessIssueDraft | null;
}>;

export type ReputationFreshnessCheckOptions = Readonly<{
  siteUrl?: string;
  maxAgeMs?: number;
  maxAttempts?: number;
  retryDelaysMs?: readonly number[];
  timeoutMs?: number;
  now?: () => Date;
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}>;

export type OpenAlertIssue = Readonly<{
  number: number;
  title: string;
  body: string | null;
  isPullRequest?: boolean;
}>;

export type FreshnessIssueClient = Readonly<{
  listOpenIssues: () => Promise<readonly OpenAlertIssue[]>;
  createIssue: (
    input: Readonly<{ title: string; body: string }>,
  ) => Promise<Readonly<{ number: number }>>;
}>;

export type FreshnessIssueSyncResult =
  | Readonly<{ action: "none"; reason: "data_is_fresh" }>
  | Readonly<{ action: "skipped_existing"; existingIssueNumber: number }>
  | Readonly<{ action: "created"; issueNumber: number }>;

export function buildReputationEndpointUrl(
  siteUrl: string = STELLARCORE_SITE_URL,
): string {
  const trimmed = siteUrl.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Unsupported site URL protocol: ${parsed.protocol}`);
  }
  const basePath = parsed.pathname.replace(/\/+$/, "");
  return `${parsed.origin}${basePath}${REPUTATION_API_PATH}`;
}

export async function checkReputationFreshness(
  options: ReputationFreshnessCheckOptions = {},
): Promise<ReputationFreshnessCheckResult> {
  const endpoint = buildReputationEndpointUrl(
    options.siteUrl?.trim() || STELLARCORE_SITE_URL,
  );
  const maxAgeMs = options.maxAgeMs ?? MAX_REPUTATION_AGE_MS;
  const maxAttempts = Math.max(1, Math.floor(options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS));
  const retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const now = options.now ?? (() => new Date());
  const fetcher = options.fetcher ?? fetch;
  const sleep = options.sleep ?? defaultSleep;

  let lastFailure:
    | Readonly<{
        status: "api_error" | "unreadable_response";
        httpStatus: number | null;
        detail: string;
      }>
    | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const attemptResult = await fetchAndParseOnce(endpoint, fetcher, timeoutMs);

    if (attemptResult.kind === "parsed") {
      return evaluateReputationPayload(attemptResult.payload, {
        endpoint,
        checkedAt: now(),
        attempts: attempt,
        maxAgeMs,
      });
    }

    lastFailure = {
      status: attemptResult.kind,
      httpStatus: attemptResult.httpStatus,
      detail: attemptResult.detail,
    };

    if (attempt < maxAttempts) {
      const delayMs =
        retryDelaysMs[attempt - 1] ??
        retryDelaysMs[retryDelaysMs.length - 1] ??
        0;
      if (delayMs > 0) {
        await sleep(delayMs);
      }
    }
  }

  const checkedAtIso = now().toISOString();
  const failure = lastFailure ?? {
    status: "api_error" as const,
    httpStatus: null,
    detail: "request failed",
  };

  const message =
    failure.status === "api_error"
      ? `API error reading ${REPUTATION_API_PATH}: ${failure.detail} after ${maxAttempts} ${attemptWord(maxAttempts)}.`
      : `Unreadable response from ${REPUTATION_API_PATH}: ${failure.detail} after ${maxAttempts} ${attemptWord(maxAttempts)}.`;

  return buildResult({
    status: failure.status,
    shouldOpenIssue: true,
    endpoint,
    checkedAt: checkedAtIso,
    attempts: maxAttempts,
    message,
    newestComputedAt: null,
    ageHours: null,
    httpStatus: failure.httpStatus,
    recordCount: null,
  });
}

export async function syncFreshnessAlertIssue(
  result: ReputationFreshnessCheckResult,
  client: FreshnessIssueClient,
): Promise<FreshnessIssueSyncResult> {
  if (!result.shouldOpenIssue || !result.issue) {
    return Object.freeze({
      action: "none" as const,
      reason: "data_is_fresh" as const,
    });
  }

  const openIssues = await client.listOpenIssues();
  const existing = openIssues.find(
    (issue) =>
      !issue.isPullRequest &&
      typeof issue.body === "string" &&
      issue.body.includes(result.issue!.marker),
  );

  if (existing) {
    return Object.freeze({
      action: "skipped_existing" as const,
      existingIssueNumber: existing.number,
    });
  }

  const created = await client.createIssue({
    title: result.issue.title,
    body: result.issue.body,
  });

  return Object.freeze({
    action: "created" as const,
    issueNumber: created.number,
  });
}

type SingleAttemptOutcome =
  | Readonly<{ kind: "parsed"; payload: PublicReputationListResponse }>
  | Readonly<{ kind: "api_error"; httpStatus: number | null; detail: string }>
  | Readonly<{ kind: "unreadable_response"; httpStatus: number; detail: string }>;

async function fetchAndParseOnce(
  endpoint: string,
  fetcher: typeof fetch,
  timeoutMs: number,
): Promise<SingleAttemptOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetcher(endpoint, {
      method: "GET",
      headers: { Accept: "application/json" },
      redirect: "error",
      signal: controller.signal,
    });
  } catch {
    const detail = controller.signal.aborted
      ? `request timed out after ${timeoutMs}ms`
      : "network request failed";
    return { kind: "api_error", httpStatus: null, detail };
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    return {
      kind: "api_error",
      httpStatus: response.status,
      detail: `received HTTP ${response.status}`,
    };
  }

  let rawBody: string;
  try {
    rawBody = await readBoundedText(response, MAX_RESPONSE_BYTES);
  } catch (error) {
    return {
      kind: "unreadable_response",
      httpStatus: response.status,
      detail:
        error instanceof Error && error.message === "RESPONSE_TOO_LARGE"
          ? `response exceeded ${MAX_RESPONSE_BYTES} bytes`
          : "unable to read response body",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return {
      kind: "unreadable_response",
      httpStatus: response.status,
      detail: "response body is not valid JSON",
    };
  }

  if (!isPublicReputationListResponse(parsed)) {
    return {
      kind: "unreadable_response",
      httpStatus: response.status,
      detail: "JSON payload is missing a valid reputation array",
    };
  }

  return { kind: "parsed", payload: parsed };
}

function evaluateReputationPayload(
  payload: PublicReputationListResponse,
  context: Readonly<{
    endpoint: string;
    checkedAt: Date;
    attempts: number;
    maxAgeMs: number;
  }>,
): ReputationFreshnessCheckResult {
  const checkedAtIso = context.checkedAt.toISOString();
  const recordCount = payload.reputation.length;
  let newestMs: number | null = null;
  let newestIso: string | null = null;

  for (const record of payload.reputation) {
    if (typeof record.computedAt !== "string") continue;
    const trimmed = record.computedAt.trim();
    if (!trimmed) continue;
    const timestamp = Date.parse(trimmed);
    if (!Number.isFinite(timestamp)) continue;
    if (newestMs === null || timestamp > newestMs) {
      newestMs = timestamp;
      newestIso = new Date(timestamp).toISOString();
    }
  }

  if (newestMs === null || newestIso === null) {
    const message =
      recordCount === 0
        ? `Missing reputation timestamp: ${REPUTATION_API_PATH} returned 0 reputation records with no computedAt time.`
        : `Missing reputation timestamp: ${REPUTATION_API_PATH} returned ${recordCount} ${recordCount === 1 ? "record" : "records"}, none with a valid computedAt time.`;

    return buildResult({
      status: "missing_computed_at",
      shouldOpenIssue: true,
      endpoint: context.endpoint,
      checkedAt: checkedAtIso,
      attempts: context.attempts,
      message,
      newestComputedAt: null,
      ageHours: null,
      httpStatus: 200,
      recordCount,
    });
  }

  const rawAgeMs = context.checkedAt.getTime() - newestMs;
  const ageMs = Math.max(0, rawAgeMs);
  const ageHours = roundOneDecimal(ageMs / (60 * 60 * 1000));
  const maxAgeHours = roundOneDecimal(context.maxAgeMs / (60 * 60 * 1000));

  if (rawAgeMs > context.maxAgeMs) {
    const message = `Stale reputation data: newest computedAt is ${newestIso} (${ageHours} hours old), exceeding the ${maxAgeHours}-hour limit.`;
    return buildResult({
      status: "stale_data",
      shouldOpenIssue: true,
      endpoint: context.endpoint,
      checkedAt: checkedAtIso,
      attempts: context.attempts,
      message,
      newestComputedAt: newestIso,
      ageHours,
      httpStatus: 200,
      recordCount,
    });
  }

  return buildResult({
    status: "fresh",
    shouldOpenIssue: false,
    endpoint: context.endpoint,
    checkedAt: checkedAtIso,
    attempts: context.attempts,
    message: `Scheduled reputation data is current: newest computedAt is ${newestIso} (${ageHours} hours old).`,
    newestComputedAt: newestIso,
    ageHours,
    httpStatus: 200,
    recordCount,
  });
}

function buildResult(
  input: Omit<ReputationFreshnessCheckResult, "issue">,
): ReputationFreshnessCheckResult {
  const issue = input.shouldOpenIssue ? formatAlertIssue(input) : null;
  return Object.freeze({
    ...input,
    issue,
  });
}

function formatAlertIssue(
  input: Omit<ReputationFreshnessCheckResult, "issue">,
): FreshnessIssueDraft {
  const details = [
    `- **Status:** \`${input.status}\``,
    `- **Endpoint:** \`GET ${input.endpoint}\``,
    `- **Checked at:** \`${input.checkedAt}\``,
    `- **Attempts:** ${input.attempts}`,
    ...(input.httpStatus !== null
      ? [`- **HTTP status:** \`${input.httpStatus}\``]
      : []),
    ...(input.recordCount !== null
      ? [`- **Reputation records returned:** ${input.recordCount}`]
      : []),
    ...(input.newestComputedAt !== null
      ? [`- **Newest \`computedAt\`:** \`${input.newestComputedAt}\``]
      : []),
    ...(input.ageHours !== null
      ? [`- **Age:** ${input.ageHours} hours (threshold: ${MAX_REPUTATION_AGE_HOURS} hours)`]
      : []),
  ];

  const body = [
    FRESHNESS_ALERT_MARKER,
    "",
    input.message,
    "",
    "### Check details",
    ...details,
    "",
    "This issue was opened automatically by the daily scheduled freshness monitor. Close it once the scheduled refresh is updating `computedAt` again.",
  ].join("\n");

  return Object.freeze({
    marker: FRESHNESS_ALERT_MARKER,
    title: FRESHNESS_ALERT_TITLE,
    body,
  });
}

function isPublicReputationListResponse(
  value: unknown,
): value is PublicReputationListResponse {
  if (!isRecord(value)) return false;
  if (!Array.isArray(value.reputation)) return false;
  return value.reputation.every(
    (entry) =>
      isRecord(entry) &&
      (entry.computedAt === null || typeof entry.computedAt === "string"),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readBoundedText(
  response: Response,
  maxBytes: number,
): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new Error("RESPONSE_TOO_LARGE");
    }
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytesRead = 0;
  let output = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      if (bytesRead > maxBytes) {
        await reader.cancel();
        throw new Error("RESPONSE_TOO_LARGE");
      }
      output += decoder.decode(value, { stream: true });
    }
    return output + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function attemptWord(count: number): string {
  return count === 1 ? "attempt" : "attempts";
}
