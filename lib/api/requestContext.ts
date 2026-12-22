import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

/**
 * Per-request reference for the public API (#841).
 *
 * Each public route runs inside `withRequestId`, which creates one random
 * reference for the whole request. The response header and every failure log
 * written while handling that request read the same value, so a reference a
 * user reports can be matched to its log entry. A value sent by the caller is
 * never read or reused.
 */
const requestContext = new AsyncLocalStorage<Readonly<{ requestId: string }>>();

export function generateRequestId(): string {
  return randomUUID();
}

/** The reference for the request being handled, if any. */
export function currentRequestId(): string | undefined {
  return requestContext.getStore()?.requestId;
}

/** Runs `fn` with a new reference for the current request. */
export function runWithRequestId<T>(
  fn: () => T,
  requestId: string = generateRequestId(),
): T {
  return requestContext.run(Object.freeze({ requestId }), fn);
}

/** Wraps a route handler so each call gets its own request reference. */
export function withRequestId<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return (...args: Args) => runWithRequestId(() => handler(...args));
}
