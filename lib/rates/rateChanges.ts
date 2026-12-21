import {
  absDecimalDiff,
  compareDecimals,
  formatDecimal,
  isZeroDecimal,
  parseDatabaseDecimal,
  type ExactDecimal,
} from "@/lib/rates/decimal";
import type { PublicRateHistoryPoint } from "@/types/api/rateHistory";

/**
 * Pure, read-only comparison of each anchor's own recorded rates over a
 * window. Values are compared only within the same anchor and the same source
 * amount, duplicate observations are counted once, and every difference and
 * percentage is computed with exact BigInt decimals (never floating point).
 * Wording describes recorded observations only; no forecast or rating is made.
 */

export const RATE_CHANGE_WINDOWS = Object.freeze([
  Object.freeze({ label: "7 days", days: 7 }),
  Object.freeze({ label: "30 days", days: 30 }),
  Object.freeze({ label: "90 days", days: 90 }),
] as const);

export type RateChangeDirection = "higher" | "lower" | "unchanged";

export type ComparedAnchorRateChange = Readonly<{
  anchor: Readonly<{ slug: string; name: string }>;
  state: "compared";
  sourceAmount: string;
  first: Readonly<{ rate: string; capturedAt: string }>;
  last: Readonly<{ rate: string; capturedAt: string }>;
  usedCount: number;
  excludedDifferentSourceAmount: number;
  duplicatesIgnored: number;
  difference: Readonly<{
    direction: RateChangeDirection;
    amount: string;
    percentage: string;
  }>;
}>;

export type InsufficientAnchorRateChange = Readonly<{
  anchor: Readonly<{ slug: string; name: string }>;
  state: "insufficient";
  sourceAmount: string | null;
  usedCount: number;
  excludedDifferentSourceAmount: number;
  duplicatesIgnored: number;
}>;

export type AnchorRateChange = ComparedAnchorRateChange | InsufficientAnchorRateChange;

export type RateChangesSummary = Readonly<{
  anchors: readonly AnchorRateChange[];
  duplicateObservationsIgnored: number;
  excludedDifferentSourceAmount: number;
  comparedCount: number;
  insufficientCount: number;
}>;

type RawObservation = Readonly<{
  anchorSlug: string;
  anchorName: string;
  rate: string;
  sourceAmount: string;
  capturedAt: string;
  capturedMs: number;
  order: number;
}>;

const PERCENTAGE_SCALE_DIGITS = 18;
const PERCENTAGE_SCALE = 10n ** BigInt(PERCENTAGE_SCALE_DIGITS);

export function summarizeRateChanges(
  points: readonly PublicRateHistoryPoint[],
): RateChangesSummary {
  const seen = new Set<string>();
  const observationsByAnchor = new Map<string, RawObservation[]>();
  const namesByAnchor = new Map<string, string>();
  const duplicatesByAnchor = new Map<string, number>();
  let duplicateObservationsIgnored = 0;
  let order = 0;

  for (const point of points) {
    for (const observation of point.observations) {
      const identity = [
        observation.anchor.slug,
        observation.rate,
        observation.sourceAmount,
        observation.destinationAmount,
        observation.fee,
        observation.capturedAt,
      ].join("\u0000");
      if (seen.has(identity)) {
        duplicateObservationsIgnored += 1;
        duplicatesByAnchor.set(
          observation.anchor.slug,
          (duplicatesByAnchor.get(observation.anchor.slug) ?? 0) + 1,
        );
        continue;
      }
      seen.add(identity);

      const capturedMs = Date.parse(observation.capturedAt);
      if (!Number.isFinite(capturedMs)) continue;
      if (!isPositiveDecimal(observation.rate) || !isPositiveDecimal(observation.sourceAmount)) {
        continue;
      }

      namesByAnchor.set(observation.anchor.slug, observation.anchor.name || observation.anchor.slug);
      const list = observationsByAnchor.get(observation.anchor.slug) ?? [];
      list.push(
        Object.freeze({
          anchorSlug: observation.anchor.slug,
          anchorName: observation.anchor.name || observation.anchor.slug,
          rate: observation.rate,
          sourceAmount: observation.sourceAmount,
          capturedAt: observation.capturedAt,
          capturedMs,
          order,
        }),
      );
      order += 1;
      observationsByAnchor.set(observation.anchor.slug, list);
    }
  }

  const anchors: AnchorRateChange[] = [];
  for (const [slug, rawObservations] of observationsByAnchor) {
    const name = namesByAnchor.get(slug) ?? slug;
    const sorted = [...rawObservations].sort(
      (left, right) => left.capturedMs - right.capturedMs || left.order - right.order,
    );
    const duplicatesIgnored = duplicatesByAnchor.get(slug) ?? 0;

    const groups = new Map<string, RawObservation[]>();
    for (const observation of sorted) {
      const amount = canonicalSourceAmount(observation.sourceAmount);
      const group = groups.get(amount) ?? [];
      group.push(observation);
      groups.set(amount, group);
    }

    let selectedAmount: string | null = null;
    let selected: RawObservation[] = [];
    for (const [amount, group] of groups) {
      if (group.length > selected.length) {
        selectedAmount = amount;
        selected = group;
      }
    }

    const excludedDifferentSourceAmount = sorted.length - selected.length;
    if (selected.length < 2 || selectedAmount === null) {
      anchors.push(
        Object.freeze({
          anchor: Object.freeze({ slug, name }),
          state: "insufficient",
          sourceAmount: selectedAmount,
          usedCount: selected.length,
          excludedDifferentSourceAmount,
          duplicatesIgnored,
        }),
      );
      continue;
    }

    const first = selected[0]!;
    const last = selected[selected.length - 1]!;
    const firstDecimal = parseDatabaseDecimal(first.rate);
    const lastDecimal = parseDatabaseDecimal(last.rate);
    const comparison = compareDecimals(lastDecimal, firstDecimal);
    const direction: RateChangeDirection =
      comparison > 0 ? "higher" : comparison < 0 ? "lower" : "unchanged";
    const absDifference = absDecimalDiff(lastDecimal, firstDecimal);
    const amount = isZeroDecimal(absDifference)
      ? "0"
      : `${comparison > 0 ? "+" : "-"}${formatDecimal(absDifference)}`;

    anchors.push(
      Object.freeze({
        anchor: Object.freeze({ slug, name }),
        state: "compared",
        sourceAmount: selectedAmount,
        first: Object.freeze({ rate: first.rate, capturedAt: first.capturedAt }),
        last: Object.freeze({ rate: last.rate, capturedAt: last.capturedAt }),
        usedCount: selected.length,
        excludedDifferentSourceAmount,
        duplicatesIgnored,
        difference: Object.freeze({
          direction,
          amount,
          percentage: formatPercentage(absDifference, firstDecimal, comparison),
        }),
      }),
    );
  }

  anchors.sort(
    (left, right) =>
      left.anchor.name.localeCompare(right.anchor.name) ||
      left.anchor.slug.localeCompare(right.anchor.slug),
  );

  const comparedCount = anchors.filter((item) => item.state === "compared").length;
  return Object.freeze({
    anchors: Object.freeze(anchors),
    duplicateObservationsIgnored,
    excludedDifferentSourceAmount: anchors.reduce(
      (total, item) => total + item.excludedDifferentSourceAmount,
      0,
    ),
    comparedCount,
    insufficientCount: anchors.length - comparedCount,
  });
}

function isPositiveDecimal(value: string): boolean {
  try {
    const parsed = parseDatabaseDecimal(value);
    return parsed.coefficient > 0n;
  } catch {
    return false;
  }
}

function canonicalSourceAmount(value: string): string {
  try {
    return formatDecimal(parseDatabaseDecimal(value));
  } catch {
    return value.trim();
  }
}

function formatPercentage(
  absoluteDifference: ExactDecimal,
  first: ExactDecimal,
  comparison: number,
): string {
  if (isZeroDecimal(absoluteDifference)) return "0%";
  if (first.coefficient <= 0n) return "Unavailable";

  // percentage = (diff / first) * 100, scaled by 10^18 using BigInt only.
  const exponent = first.scale + 2 - absoluteDifference.scale;
  let numerator = absoluteDifference.coefficient;
  let denominator = first.coefficient;
  if (exponent >= 0) numerator *= powerOfTen(exponent);
  else denominator *= powerOfTen(-exponent);

  const scaled = (numerator * PERCENTAGE_SCALE) / denominator;
  if (scaled === 0n) {
    return `less than 0.${"0".repeat(PERCENTAGE_SCALE_DIGITS - 1)}1%`;
  }

  const digits = scaled.toString().padStart(PERCENTAGE_SCALE_DIGITS + 1, "0");
  const split = digits.length - PERCENTAGE_SCALE_DIGITS;
  const whole = digits.slice(0, split);
  const fraction = digits.slice(split).replace(/0+$/, "");
  const magnitude = fraction.length > 0 ? `${whole}.${fraction}` : whole;
  return `${comparison > 0 ? "+" : "-"}${magnitude}%`;
}

function powerOfTen(exponent: number): bigint {
  let result = 1n;
  for (let index = 0; index < exponent; index += 1) result *= 10n;
  return result;
}
