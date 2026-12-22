import type { PublicCorridor } from "@/types/api/corridors";

/** A corridor written as "USDC (US) → BRL (BR)". */
export function corridorLabel(corridor: PublicCorridor): string {
  return `${corridor.sourceAsset} (${corridor.sourceCountry}) → ${corridor.destinationAsset} (${corridor.destinationCountry})`;
}

/**
 * Finds the separate reviewed corridors whose assets and countries are exactly
 * the opposite of the selected corridor's.
 *
 * Values are compared as returned: Stellar asset codes are case-sensitive, so
 * nothing is trimmed or upper-cased. The selected corridor never matches
 * itself, even when both of its ends are the same.
 */
export function findOppositeCorridors(
  corridors: readonly PublicCorridor[],
  selected: PublicCorridor,
): readonly PublicCorridor[] {
  return corridors.filter(
    (candidate) =>
      candidate.slug !== selected.slug
      && candidate.sourceAsset === selected.destinationAsset
      && candidate.sourceCountry === selected.destinationCountry
      && candidate.destinationAsset === selected.sourceAsset
      && candidate.destinationCountry === selected.sourceCountry,
  );
}
