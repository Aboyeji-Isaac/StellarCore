const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

/** Format a two-letter ISO country code consistently in Node and browsers. */
export function formatCountryName(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "Unknown";

  const code = trimmed.toUpperCase();
  if (code === "EU") return "European Union (EU)";
  if (!/^[A-Z]{2}$/.test(code)) return trimmed;

  const name = regionNames.of(code);
  return name && name !== code && name !== "Unknown Region" ? `${name} (${code})` : trimmed;
}
