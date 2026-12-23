import { displayRate } from "@/lib/rates/formatting";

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

/**
 * A rate shortened for reading, for plain text such as labels and lists. A
 * shortened rate is followed by its exact value, so no digit is lost:
 * "0.18315 USDC per 1 BRL, exactly 0.18315018315018315".
 */
export function shortRateWithUnit(rate: string, corridor: RateUnitCorridor): string {
  const { text, rounded } = displayRate(rate);
  const short = `${text} ${rateUnit(corridor)}`;
  return rounded ? `${short}, exactly ${rate}` : short;
}
