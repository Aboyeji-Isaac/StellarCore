const MAX_DISPLAY_VALUE_LENGTH = 64;

function truncateForDisplay(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= MAX_DISPLAY_VALUE_LENGTH) return trimmed;
  return `${trimmed.slice(0, MAX_DISPLAY_VALUE_LENGTH - 1)}…`;
}

export type CorridorQuerySelection =
  | Readonly<{ kind: "empty" }>
  | Readonly<{ kind: "candidate"; slug: string }>
  | Readonly<{ kind: "invalid"; message: string }>;

export type DaysQuerySelection<TWindow extends number> =
  | Readonly<{ kind: "valid"; days: TWindow; explicit: boolean }>
  | Readonly<{ kind: "invalid"; message: string }>;

export function readInsightSearchParams(search: string): Readonly<{
  corridor: string | readonly string[] | undefined;
  days: string | readonly string[] | undefined;
}> {
  const params = new URLSearchParams(search);
  const corridors = params.getAll("corridor");
  const daysList = params.getAll("days");

  return {
    corridor:
      corridors.length === 0
        ? undefined
        : corridors.length === 1
          ? corridors[0]
          : corridors,
    days:
      daysList.length === 0
        ? undefined
        : daysList.length === 1
          ? daysList[0]
          : daysList,
  };
}

export function parseCorridorQuerySelection(
  rawCorridor: string | readonly string[] | null | undefined,
  isSafeSlug: (value: unknown) => value is string,
  availableSlugs?: readonly string[],
): CorridorQuerySelection {
  if (rawCorridor === undefined || rawCorridor === null || rawCorridor === "") {
    return Object.freeze({ kind: "empty" });
  }

  if (Array.isArray(rawCorridor)) {
    return Object.freeze({
      kind: "invalid",
      message:
        "Multiple corridor values in the address are not supported. Select one reviewed corridor above.",
    });
  }

  if (typeof rawCorridor !== "string" || !isSafeSlug(rawCorridor)) {
    const label = typeof rawCorridor === "string" ? truncateForDisplay(rawCorridor) : "";
    return Object.freeze({
      kind: "invalid",
      message: label
        ? `Invalid corridor "${label}" in the address. Select a reviewed corridor above.`
        : "Invalid corridor in the address. Select a reviewed corridor above.",
    });
  }

  if (availableSlugs && !availableSlugs.includes(rawCorridor)) {
    return Object.freeze({
      kind: "invalid",
      message: `Unknown corridor "${truncateForDisplay(rawCorridor)}" in the address. Select one of the reviewed corridors above.`,
    });
  }

  return Object.freeze({ kind: "candidate", slug: rawCorridor });
}

export function parseDaysQuerySelection<TWindow extends number>(
  rawDays: string | readonly string[] | null | undefined,
  supportedWindows: readonly TWindow[],
  defaultWindow: TWindow,
): DaysQuerySelection<TWindow> {
  if (rawDays === undefined || rawDays === null || rawDays === "") {
    return Object.freeze({ kind: "valid", days: defaultWindow, explicit: false });
  }

  if (Array.isArray(rawDays)) {
    return Object.freeze({
      kind: "invalid",
      message: `Multiple days values in the address are not supported. Supported values are ${supportedWindows.join(", ")}.`,
    });
  }

  if (typeof rawDays === "string" && /^\d+$/.test(rawDays)) {
    const parsed = Number.parseInt(rawDays, 10);
    if (supportedWindows.includes(parsed as TWindow)) {
      return Object.freeze({
        kind: "valid",
        days: parsed as TWindow,
        explicit: true,
      });
    }
  }

  const label = typeof rawDays === "string" ? truncateForDisplay(rawDays) : "";
  return Object.freeze({
    kind: "invalid",
    message: label
      ? `Invalid lookback window "${label}" in the address. Supported days values are ${supportedWindows.join(", ")}.`
      : `Invalid lookback window in the address. Supported days values are ${supportedWindows.join(", ")}.`,
  });
}

export function buildInsightUrl(
  pathname: string,
  currentSearch: string,
  updates: Readonly<{ corridor?: string | null; days?: number | null }>,
): string {
  const params = new URLSearchParams(currentSearch);

  if (updates.corridor !== undefined) {
    if (updates.corridor === null || updates.corridor === "") {
      params.delete("corridor");
    } else {
      params.set("corridor", updates.corridor);
    }
  }

  if (updates.days !== undefined) {
    if (updates.days === null) {
      params.delete("days");
    } else {
      params.set("days", String(updates.days));
    }
  }

  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export type SequencedRequest = Readonly<{
  requestId: number;
  signal: AbortSignal;
}>;

/**
 * Tracks sequential client fetches and aborts superseded in-flight requests so
 * out-of-order responses from earlier selections never overwrite newer state.
 */
export class SequencedRequestController {
  private sequence = 0;
  private activeController: AbortController | null = null;

  begin(): SequencedRequest {
    this.activeController?.abort();
    const controller = new AbortController();
    this.activeController = controller;
    this.sequence += 1;
    return { requestId: this.sequence, signal: controller.signal };
  }

  isCurrent(requestId: number, signal: AbortSignal): boolean {
    return !signal.aborted && requestId === this.sequence;
  }

  abortAll(): void {
    this.sequence += 1;
    this.activeController?.abort();
    this.activeController = null;
  }
}
