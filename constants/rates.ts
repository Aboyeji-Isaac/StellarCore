export const RATE_FRESHNESS_THRESHOLD_MS = 120_000;
export const MIN_FRESH_SOURCES = 2;

/**
 * Expected capture interval between daily rate snapshots. The refresh cron runs
 * at `0 0 * * *` (vercel.json), so one day is the expected interval.
 *
 * Update this if the capture schedule changes. A documented allowance below
 * lets daily captures up to 1 hour late pass without being flagged as gaps.
 */
export const CAPTURE_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Allowance so daily captures up to 1 hour late are not reported as gaps.
 * The effective gap limit is CAPTURE_INTERVAL_MS + CAPTURE_LATENCY_ALLOWANCE_MS.
 */
export const CAPTURE_LATENCY_ALLOWANCE_MS = 60 * 60 * 1000; // 1 hour

export const GAP_THRESHOLD_MS = CAPTURE_INTERVAL_MS + CAPTURE_LATENCY_ALLOWANCE_MS; // 25 hours
