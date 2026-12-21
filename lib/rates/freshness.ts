import { RATE_FRESHNESS_THRESHOLD_MS } from "@/constants/rates";
import type { RateFreshness } from "@/types/rates";
import { parseStrictCaptureTimestamp } from "@/lib/rates/captureOffsets";

export function getRateFreshness(
  capturedAt: Date | string,
  now: Date = new Date(),
): RateFreshness {
  const capturedMs = capturedAt instanceof Date
    ? capturedAt.getTime()
    : capturedAt.match(/^\d{4}-\d{2}-\d{2}T/)
      ? parseStrictCaptureTimestamp(capturedAt)?.getTime() ?? Number.NaN
      : Date.parse(capturedAt);
  const nowMs = now.getTime();

  if (!Number.isFinite(capturedMs) || !Number.isFinite(nowMs)) {
    return Object.freeze({ state: "invalid", ageMs: null });
  }

  const ageMs = nowMs - capturedMs;
  if (ageMs < 0) return Object.freeze({ state: "future", ageMs });
  return Object.freeze({
    state: ageMs <= RATE_FRESHNESS_THRESHOLD_MS ? "fresh" : "stale",
    ageMs,
  });
}
