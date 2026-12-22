/**
 * Time limits for the daily refresh (#904). All values live here.
 *
 * - The refresh route may run for at most REFRESH_MAX_DURATION_SECONDS. The
 *   route file repeats the number as a literal because Next.js reads route
 *   settings statically; a test keeps the two equal.
 * - Rate capture may use RATE_CAPTURE_BUDGET_MS, which leaves the rest of the
 *   route's time for suppression bookkeeping and reputation evaluation.
 * - A new source starts only while at least MIN_TIME_TO_START_SOURCE_MS of the
 *   capture budget remains: one outbound request's own time limit, so a source
 *   that starts can usually finish. Requests already in progress are never cut
 *   off, so a capture is either saved whole or not at all.
 */
export const REFRESH_MAX_DURATION_SECONDS = 60;
export const RATE_CAPTURE_BUDGET_MS = 35_000;
export const MIN_TIME_TO_START_SOURCE_MS = 10_000;

/** Code reported for a source that was not started because time ran out. */
export const TIME_BUDGET_EXHAUSTED = "TIME_BUDGET_EXHAUSTED";

export type TimeBudget = Readonly<{
  /** True while a new source may still be started. */
  canStartSource: () => boolean;
}>;

export function createTimeBudget(
  options: Readonly<{
    now?: () => number;
    budgetMs?: number;
    minimumToStartMs?: number;
  }> = {},
): TimeBudget {
  const now = options.now ?? Date.now;
  const deadline = now() + (options.budgetMs ?? RATE_CAPTURE_BUDGET_MS);
  const minimum = options.minimumToStartMs ?? MIN_TIME_TO_START_SOURCE_MS;
  return Object.freeze({
    canStartSource: () => deadline - now() >= minimum,
  });
}
