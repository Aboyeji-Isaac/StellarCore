/**
 * Shared query-parameter allowlist for the eight public GET routes.
 *
 * Every public route declares the parameters it accepts here, and every
 * handler runs the same check before doing any work: a parameter that is
 * not on the route's list is refused with the existing `invalid_query`
 * error instead of being silently ignored, so a misspelled parameter
 * (for example `limt=1`) can never look like a successful request.
 *
 * Repeated *known* parameters keep their existing, more specific errors
 * (`invalid_pagination`, `invalid_corridor`, `invalid_days`, and
 * `invalid_query` on `/api/rates`), which the downstream validators
 * already produce; this check only refuses names a route does not accept
 * at all. The error message never repeats a name or value the client
 * sent.
 */

import { publicApiErrorResponse } from "@/lib/api/http";

export const PUBLIC_API_QUERY_PARAMETERS = Object.freeze({
  anchors: Object.freeze(["limit", "offset"] as const),
  anchorDetail: Object.freeze([] as const),
  corridors: Object.freeze(["limit", "offset"] as const),
  corridorDetail: Object.freeze([] as const),
  rates: Object.freeze(["corridor"] as const),
  rateHistory: Object.freeze(["corridor", "days"] as const),
  reputation: Object.freeze([] as const),
  reputationDetail: Object.freeze([] as const),
  health: Object.freeze([] as const),
});

export type PublicApiRoute = keyof typeof PUBLIC_API_QUERY_PARAMETERS;

/**
 * Returns the `invalid_query` response when the request carries a query
 * parameter the route does not accept, or `null` when every parameter is
 * on the route's allowlist.
 */
export function rejectUnknownQueryParameters(
  route: PublicApiRoute,
  parameters: URLSearchParams,
): Response | null {
  const allowed: readonly string[] = PUBLIC_API_QUERY_PARAMETERS[route];

  for (const name of parameters.keys()) {
    if (!allowed.includes(name)) {
      return publicApiErrorResponse(
        "invalid_query",
        "The query parameters are invalid.",
      );
    }
  }

  return null;
}
