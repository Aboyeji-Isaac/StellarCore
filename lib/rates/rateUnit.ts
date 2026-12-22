export type RateUnitCorridor = Readonly<{
  sourceAsset: string;
  destinationAsset: string;
}>;

/**
 * The unit of every stored rate and median for a corridor, for example
 * "USDC per 1 BRL".
 *
 * Rates are the SEP-38 `price` stored unchanged: the amount of the source
 * asset for one unit of the destination asset, never the reverse.
 */
export function rateUnit(corridor: RateUnitCorridor): string {
  return `${corridor.sourceAsset} per 1 ${corridor.destinationAsset}`;
}

/** A rate exactly as recorded, followed by its unit: "0.18 USDC per 1 BRL". */
export function rateWithUnit(rate: string, corridor: RateUnitCorridor): string {
  return `${rate} ${rateUnit(corridor)}`;
}
