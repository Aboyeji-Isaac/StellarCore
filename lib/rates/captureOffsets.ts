const TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/;

export function parseStrictCaptureTimestamp(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const match = TIMESTAMP_PATTERN.exec(value);
  if (!match) return null;

  const [, yearText, monthText, dayText, hourText, minuteText, secondText, fraction = "", offset] =
    match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);

  if (
    month < 1 || month > 12 ||
    day < 1 || day > daysInMonth(year, month) ||
    hour > 23 || minute > 59 || second > 59
  ) return null;

  if (offset !== "Z") {
    const offsetMatch = /^([+-])(\d{2}):(\d{2})$/.exec(offset);
    if (!offsetMatch) return null;
    const offsetHour = Number(offsetMatch[2]);
    const offsetMinute = Number(offsetMatch[3]);
    if (offsetHour > 23 || offsetMinute > 59) return null;
  }

  const milliseconds = Number((fraction + "000").slice(0, 3));
  const normalized = new Date(
    `${yearText}-${monthText}-${dayText}T${hourText}:${minuteText}:${secondText}.${String(milliseconds).padStart(3, "0")}Z`,
  );
  if (!Number.isFinite(normalized.getTime())) return null;

  if (offset !== "Z") {
    const sign = offset[0] === "+" ? 1 : -1;
    const offsetHour = Number(offset.slice(1, 3));
    const offsetMinute = Number(offset.slice(4, 6));
    normalized.setTime(normalized.getTime() - sign * (offsetHour * 60 + offsetMinute) * 60_000);
  }
  return normalized;
}

export function formatCaptureTimeUTC(value: unknown): string {
  const date = parseStrictCaptureTimestamp(value);
  return date
    ? date.toISOString().replace(".000Z", "Z")
    : "Unavailable";
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}
