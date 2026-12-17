import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import {
  resolveSelectedCorridorFromOptions,
  type CorridorSelection,
  type ReviewedCorridorOption,
} from "@/lib/rates/corridorSelectionShared";

export {
  buildDashboardCorridorUrl,
  DEFAULT_RATE_CORRIDOR_SLUG,
  isReviewedCorridorEmptyResult,
  readCorridorParamFromSearch,
  resolveSelectedCorridorFromOptions,
  type CorridorSelection,
  type ReviewedCorridorOption,
} from "@/lib/rates/corridorSelectionShared";

export const REVIEWED_CORRIDOR_OPTIONS: readonly ReviewedCorridorOption[] = Object.freeze(
  CORRIDOR_REGISTRY.map((corridor) =>
    Object.freeze({
      slug: corridor.slug,
      label: `${corridor.assetCodeFrom} (${corridor.countryFrom}) → ${corridor.assetCodeTo} (${corridor.countryTo})`,
      sourceAsset: corridor.assetCodeFrom,
      sourceCountry: corridor.countryFrom,
      destinationAsset: corridor.assetCodeTo,
      destinationCountry: corridor.countryTo,
    }),
  ),
);

/**
 * Resolves the `corridor` query parameter against `CORRIDOR_REGISTRY`.
 */
export function resolveSelectedCorridor(
  param: string | readonly string[] | null | undefined,
): CorridorSelection {
  return resolveSelectedCorridorFromOptions(REVIEWED_CORRIDOR_OPTIONS, param);
}
