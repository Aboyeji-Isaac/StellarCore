import ipaddr from "ipaddr.js";

/**
 * Minimal in-memory fixed-window rate limiter for public GET API routes.
 *
 * Design constraints:
 * - No Redis, database, or external service. Each serverless instance keeps its
 *   own in-memory window, so the limit is per-instance, not globally shared.
 * - Clients are identified by validated IP. On Vercel and behind trusted
 *   proxies the client IP is the first entry of `x-forwarded-for`, falling back
 *   to `x-real-ip`. Missing, oversized, or non-IP values map to "anonymous".
 *   IPv6 addresses are grouped by `/64` network prefix so one allocation cannot
 *   rotate host suffixes to evade limits or exhaust memory.
 * - Bounded memory: at most `maxEntries` keys are stored per window. When the
 *   cap is reached, unseen keys share the single "overflow" bucket so the
 *   limiter stays active and memory stays strictly bounded.
 * - Fixed-window semantics: requests within a window of `windowMs` are counted;
 *   once the window elapses the count resets. Windows are keyed by
 *   `floor(now / windowMs)` so they do not require per-key timers and cannot
 *   leak memory after the window passes.
 */

import { PUBLIC_API_CORS_HEADERS } from "@/lib/api/http";
import { REQUEST_ID_HEADER } from "@/lib/api/errors";
import { currentRequestId, generateRequestId } from "@/lib/api/requestContext";

export const PUBLIC_RATE_LIMIT = 100;
export const PUBLIC_RATE_LIMIT_WINDOW_MS = 60_000;
export const MAX_RATE_LIMIT_ENTRIES = 10_000;

const MAX_IP_HEADER_LENGTH = 64;
const ANONYMOUS_CLIENT_KEY = "anonymous";
const OVERFLOW_CLIENT_KEY = "overflow";

export const RATE_LIMIT_ERROR_BODY = Object.freeze({
  error: Object.freeze({
    code: "rate_limited",
    message: "Too many requests. Please try again later.",
  }),
});

export type RateLimitDecision = Readonly<{
  allowed: true;
} | {
  allowed: false;
  response: Response;
}>;

export type RateLimiter = Readonly<{
  check: (request: Request, now: number) => Promise<RateLimitDecision>;
}>;

/**
 * Counts one request from `clientKey` at `now`. Returns `null` while the client
 * is within its limit, or the seconds until the next window when it is not.
 */
export type RequestCounter = (clientKey: string, now: number) => number | null;

/** The fixed-window counting shared by the API and page limits. */
export function createRequestCounter(
  limit: number = PUBLIC_RATE_LIMIT,
  windowMs: number = PUBLIC_RATE_LIMIT_WINDOW_MS,
  maxEntries: number = MAX_RATE_LIMIT_ENTRIES,
): RequestCounter {
  const requestCounts = new Map<string, number>();
  let activeWindow: number | undefined;
  const maxDedicatedKeys = Math.max(0, maxEntries - 1);

  /**
   * A single fixed-window remembered at a time is enough: when `now` crosses
   * into a new window every key's previous count is stale, so we reset instead
   * of tracking per-key windows.
   */
  return (candidateKey, now) => {
    const window = Math.floor(now / windowMs);

    if (activeWindow === undefined || window !== activeWindow) {
      requestCounts.clear();
      activeWindow = window;
    }

    const clientKey = requestCounts.has(candidateKey)
      ? candidateKey
      : requestCounts.size < maxDedicatedKeys
        ? candidateKey
        : OVERFLOW_CLIENT_KEY;
    const count = requestCounts.get(clientKey) ?? 0;
    if (count >= limit) {
      const windowEndMs = (window + 1) * windowMs;
      return Math.max(1, Math.ceil((windowEndMs - now) / 1_000));
    }

    requestCounts.set(clientKey, count + 1);
    return null;
  };
}

export function createRateLimiter(
  limit: number = PUBLIC_RATE_LIMIT,
  windowMs: number = PUBLIC_RATE_LIMIT_WINDOW_MS,
  maxEntries: number = MAX_RATE_LIMIT_ENTRIES,
): RateLimiter {
  const countRequest = createRequestCounter(limit, windowMs, maxEntries);

  return {
    async check(request: Request, now: number): Promise<RateLimitDecision> {
      const retryAfterSeconds = countRequest(clientIp(request), now);
      if (retryAfterSeconds !== null) {
        return Object.freeze({
          allowed: false,
          response: Response.json(RATE_LIMIT_ERROR_BODY, {
            status: 429,
            headers: Object.freeze({
              "Cache-Control": "no-store",
              "Retry-After": String(retryAfterSeconds),
              ...PUBLIC_API_CORS_HEADERS,
              [REQUEST_ID_HEADER]: currentRequestId() ?? generateRequestId(),
            }),
          }),
        });
      }

      return Object.freeze({ allowed: true });
    },
  };
}

let limiter: RateLimiter | undefined;

/** Process-wide singleton so all public routes share one request budget. */
export function getRateLimiter(): RateLimiter {
  limiter ??= createRateLimiter();
  return limiter;
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return normalizeClientKey(first);
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return normalizeClientKey(realIp);
  return ANONYMOUS_CLIENT_KEY;
}

function normalizeClientKey(raw: string): string {
  if (raw.length === 0 || raw.length > MAX_IP_HEADER_LENGTH || !ipaddr.isValid(raw)) {
    return ANONYMOUS_CLIENT_KEY;
  }

  try {
    const parsed = ipaddr.parse(raw);
    if (parsed.kind() === "ipv6") {
      const ipv6 = parsed as ipaddr.IPv6;
      if (ipv6.isIPv4MappedAddress()) {
        return ipv6.toIPv4Address().toString();
      }
      // Group IPv6 addresses by /64 network prefix.
      return `${ipv6.parts.slice(0, 4).map((part) => part.toString(16)).join(":")}::/64`;
    }
    return parsed.toString();
  } catch {
    return ANONYMOUS_CLIENT_KEY;
  }
}