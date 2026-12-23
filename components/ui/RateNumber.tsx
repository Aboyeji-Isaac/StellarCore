import { displayRate } from "@/lib/rates/formatting";

/**
 * A recorded rate or median, shortened for reading. When digits were left out,
 * a "≈" says so, the exact stored value is in the tooltip, and screen readers
 * hear the exact value instead of the short one.
 */
export function RateNumber({ rate }: Readonly<{ rate: string }>) {
  const { text, rounded } = displayRate(rate);
  if (!rounded) return <>{rate}</>;
  return (
    <span title={`Exact value: ${rate}`}>
      <span aria-hidden="true">≈ {text}</span>
      <span className="sr-only">{rate}</span>
    </span>
  );
}
