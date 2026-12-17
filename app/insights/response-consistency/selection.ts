
import { isValidCorridorSlug } from "@/lib/api/corridors";
import type { PublicCorridor } from "@/types/api/corridors";

export type ResponseConsistencySearchParams = Readonly<
  Record<string, string | readonly string[] | undefined>
>;

/**
 * Resolve a requested corridor against the reviewed corridor directory.
 * An unknown or invalid slug never reaches the rates API.
 */
export function selectResponseConsistencyCorridor(
  params: ResponseConsistencySearchParams | null | undefined,
  corridors: readonly PublicCorridor[],
): string {
  const fallback = corridors[0]?.slug ?? "";
  const requested = params?.corridor;
  const slug = Array.isArray(requested) ? requested[0] : requested;

  if (typeof slug !== "string" || !isValidCorridorSlug(slug)) {
    return fallback;
  }

  return corridors.some((corridor) => corridor.slug === slug)
    ? slug
    : fallback;
}

export function responseConsistencyCorridorLabel(
  corridor: PublicCorridor,
): string {
  return `${corridor.sourceAsset} (${corridor.sourceCountry}) → ${corridor.destinationAsset} (${corridor.destinationCountry})`;
}

export function responseConsistencyOptionLabel(
  corridor: PublicCorridor,
): string {
  return `${responseConsistencyCorridorLabel(corridor)} [${corridor.slug}]`;
}
