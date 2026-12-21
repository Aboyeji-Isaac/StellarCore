import { parseDatabaseDecimal } from "@/lib/rates/decimal";

export function formatHistoricalFee(value: unknown): string {
  if (typeof value !== "string") return "Unavailable";
  try {
    const decimal = parseDatabaseDecimal(value);
    if (decimal.coefficient < BigInt(0)) return "Unavailable";
    return value;
  } catch {
    return "Unavailable";
  }
}

export function formatHistoricalAmount(value: unknown): string {
  if (typeof value !== "string") return "Unavailable";
  try {
    const decimal = parseDatabaseDecimal(value);
    return decimal.coefficient > BigInt(0) ? value : "Unavailable";
  } catch {
    return "Unavailable";
  }
}
