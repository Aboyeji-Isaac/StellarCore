/**
 * Chooses a bounded selection of stored rate-history snapshots.
 *
 * Every returned item is one of the input items, unchanged: nothing is
 * averaged, interpolated or invented. Items are chosen at even time intervals
 * across the window spanned by the first and last snapshot, and the first and
 * last snapshots are always kept. Gaps produce fewer items rather than
 * synthetic ones, so the result can be shorter than `limit`.
 */

/** The most points a single rate-history response returns. */
export const MAX_RATE_HISTORY_POINTS = 1_000;

export type SampledSelection<T> = Readonly<{
  items: readonly T[];
  thinned: boolean;
}>;

export function selectEvenlySpacedSnapshots<T>(
  items: readonly T[],
  limit: number,
  timeOf: (item: T) => number,
): SampledSelection<T> {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new RangeError("The point limit must be a positive integer.");
  }
  if (items.length <= limit) {
    return Object.freeze({ items, thinned: false });
  }
  if (limit === 1) {
    return Object.freeze({ items: Object.freeze([items[items.length - 1]!]), thinned: true });
  }

  const times = items.map(timeOf);
  // Callers pass snapshots in capture order; fall back to positions when the
  // order or a timestamp cannot be trusted so selection stays deterministic.
  const ordered = times.every(
    (time, index) => Number.isFinite(time) && (index === 0 || time >= times[index - 1]!),
  );
  const key = ordered ? times : items.map((_, index) => index);

  const start = key[0]!;
  const end = key[key.length - 1]!;
  const span = end - start;
  const selected: number[] = [0];

  for (let step = 1; step < limit - 1; step++) {
    const target = start + (span * step) / (limit - 1);
    const index = nearestIndex(key, target);
    if (index > selected[selected.length - 1]! && index < items.length - 1) {
      selected.push(index);
    }
  }
  selected.push(items.length - 1);

  return Object.freeze({
    items: Object.freeze(selected.map((index) => items[index]!)),
    thinned: true,
  });
}

/** Index of the value closest to `target` in an ascending array (earlier wins ties). */
function nearestIndex(values: readonly number[], target: number): number {
  let low = 0;
  let high = values.length - 1;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (values[middle]! < target) low = middle + 1;
    else high = middle;
  }
  if (low > 0 && target - values[low - 1]! <= values[low]! - target) {
    return low - 1;
  }
  return low;
}
