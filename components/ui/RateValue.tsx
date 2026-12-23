import { RateNumber } from "@/components/ui/RateNumber";
import { rateUnit, type RateUnitCorridor } from "@/lib/rates/rateUnit";

/**
 * A recorded rate or median followed by its unit. Both are plain text in the
 * same element, so screen readers announce them together.
 */
export function RateValue({
  rate,
  corridor,
}: Readonly<{ rate: string; corridor: RateUnitCorridor }>) {
  return (
    <>
      <RateNumber rate={rate} />{" "}
      <span className="inline-block font-[family-name:var(--sans)] text-xs break-normal text-[var(--muted)]">{rateUnit(corridor)}</span>
    </>
  );
}
