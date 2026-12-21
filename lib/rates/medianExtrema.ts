export function formatSourceCount(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    return null;
  }
  return String(value);
}

export function formatSourceCountLabel(
  sourceCount: unknown,
  requiredCount: unknown,
): string {
  const count = formatSourceCount(sourceCount);
  const required = formatSourceCount(requiredCount);
  if (count === null || required === null) return "Source count unavailable";
  return `${count} of ${required} sources fresh`;
}
