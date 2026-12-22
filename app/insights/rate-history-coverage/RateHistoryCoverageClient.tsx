"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildInsightUrl,
  parseCorridorQuerySelection,
  parseDaysQuerySelection,
  readInsightSearchParams,
  SequencedRequestController,
} from "@/lib/rates/insightCoverageUrl";
import {
  buildRateHistoryPath,
  DEFAULT_WINDOW,
  isSafeCorridorSlug,
  parseCorridorOptions,
  parseRateHistoryBody,
  readApiErrorMessage,
  SUPPORTED_WINDOWS,
  type CoverageCorridorOption,
  type SupportedWindow,
} from "./coverage";
import {
  RateHistoryCoverageView,
  type RateHistoryCoverageViewState,
} from "./RateHistoryCoverageView";

const RATE_HISTORY_COVERAGE_PATH = "/insights/rate-history-coverage";

type Props = Readonly<{
  initialCorridorParam?: string | string[];
  initialDaysParam?: string | string[];
}>;

type CorridorListState =
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "error"; message: string }>
  | Readonly<{ kind: "ready"; options: readonly CoverageCorridorOption[] }>;

const REQUEST_INIT: RequestInit = Object.freeze({
  method: "GET",
  credentials: "omit",
  cache: "no-store",
  redirect: "error",
  headers: { Accept: "application/json" },
});

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Loads the corridor list once, syncs `corridor` and `days` with the address
 * bar and browser history, and fetches `/api/rates/history` on valid selection.
 * There is no background polling.
 */
export function RateHistoryCoverageClient({
  initialCorridorParam,
  initialDaysParam,
}: Props) {
  const initialCorridor = parseCorridorQuerySelection(
    initialCorridorParam,
    isSafeCorridorSlug,
  );
  const initialDays = parseDaysQuerySelection(
    initialDaysParam,
    SUPPORTED_WINDOWS,
    DEFAULT_WINDOW,
  );

  const [corridors, setCorridors] = useState<CorridorListState>({ kind: "loading" });
  const [selectedCorridor, setSelectedCorridor] = useState(
    initialCorridor.kind === "candidate" ? initialCorridor.slug : "",
  );
  const [selectedWindow, setSelectedWindow] = useState<SupportedWindow | null>(
    initialDays.kind === "valid" ? initialDays.days : null,
  );
  const [view, setView] = useState<RateHistoryCoverageViewState>(() => {
    if (initialCorridor.kind === "invalid") {
      return { kind: "invalid", message: initialCorridor.message };
    }
    if (initialDays.kind === "invalid") {
      return { kind: "invalid", message: initialDays.message };
    }
    return { kind: "idle" };
  });

  const requestTracker = useRef(new SequencedRequestController());
  const corridorsRef = useRef<CorridorListState>(corridors);
  corridorsRef.current = corridors;

  const loadRateHistory = useCallback(async (
    slug: string,
    days: SupportedWindow,
    options: readonly CoverageCorridorOption[],
  ) => {
    const path = buildRateHistoryPath(slug, days, options);
    if (path === null) {
      requestTracker.current.abortAll();
      setView({ kind: "idle" });
      return;
    }

    const { requestId, signal } = requestTracker.current.begin();
    setView({ kind: "loading" });
    try {
      const response = await fetch(path, {
        ...REQUEST_INIT,
        signal,
      });
      const body = await readJson(response);
      if (!requestTracker.current.isCurrent(requestId, signal)) return;
      if (!response.ok) {
        setView({
          kind: "error",
          message:
            readApiErrorMessage(body) ??
            `Rate history request failed (HTTP ${response.status}).`,
        });
        return;
      }
      const history = parseRateHistoryBody(
        body,
        response.headers.get("x-evidence-state"),
      );
      if (!requestTracker.current.isCurrent(requestId, signal)) return;
      if (
        history === null ||
        history.corridorSlug !== slug ||
        history.windowDays !== days
      ) {
        setView({
          kind: "error",
          message: "The rate history response could not be read.",
        });
        return;
      }
      setView({ kind: "ready", history });
    } catch {
      if (requestTracker.current.isCurrent(requestId, signal)) {
        setView({
          kind: "error",
          message: "Network error while loading rate history evidence.",
        });
      }
    }
  }, []);

  const syncFromQueryParams = useCallback(
    (
      rawCorridor: string | readonly string[] | undefined,
      rawDays: string | readonly string[] | undefined,
      options: readonly CoverageCorridorOption[],
    ) => {
      const availableSlugs = options.map((option) => option.slug);
      const corridorSelection = parseCorridorQuerySelection(
        rawCorridor,
        isSafeCorridorSlug,
        availableSlugs,
      );
      const daysSelection = parseDaysQuerySelection(
        rawDays,
        SUPPORTED_WINDOWS,
        DEFAULT_WINDOW,
      );

      setSelectedCorridor(
        corridorSelection.kind === "candidate" ? corridorSelection.slug : "",
      );
      setSelectedWindow(daysSelection.kind === "valid" ? daysSelection.days : null);

      if (corridorSelection.kind === "invalid") {
        requestTracker.current.abortAll();
        setView({ kind: "invalid", message: corridorSelection.message });
        return;
      }

      if (daysSelection.kind === "invalid") {
        requestTracker.current.abortAll();
        setView({ kind: "invalid", message: daysSelection.message });
        return;
      }

      if (corridorSelection.kind === "empty") {
        requestTracker.current.abortAll();
        setView({ kind: "idle" });
        return;
      }

      void loadRateHistory(corridorSelection.slug, daysSelection.days, options);
    },
    [loadRateHistory],
  );

  useEffect(() => {
    const controller = new AbortController();
    const tracker = requestTracker.current;
    (async () => {
      try {
        const response = await fetch("/api/corridors", {
          ...REQUEST_INIT,
          signal: controller.signal,
        });
        const body = await readJson(response);
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setCorridors({
            kind: "error",
            message:
              readApiErrorMessage(body) ??
              `Corridors request failed (HTTP ${response.status}).`,
          });
          return;
        }
        const options = parseCorridorOptions(body);
        if (options === null) {
          setCorridors({
            kind: "error",
            message: "The corridors response could not be read.",
          });
          return;
        }
        setCorridors({ kind: "ready", options });

        const currentParams =
          typeof window !== "undefined"
            ? readInsightSearchParams(window.location.search)
            : { corridor: initialCorridorParam, days: initialDaysParam };
        syncFromQueryParams(currentParams.corridor, currentParams.days, options);
      } catch {
        if (!controller.signal.aborted) {
          setCorridors({
            kind: "error",
            message: "Network error while loading corridors.",
          });
        }
      }
    })();
    return () => {
      controller.abort();
      tracker.abortAll();
    };
  }, [initialCorridorParam, initialDaysParam, syncFromQueryParams]);

  useEffect(() => {
    const handlePopState = () => {
      const { corridor, days } = readInsightSearchParams(window.location.search);
      const currentCorridors = corridorsRef.current;
      if (currentCorridors.kind === "ready") {
        syncFromQueryParams(corridor, days, currentCorridors.options);
        return;
      }

      const corridorSelection = parseCorridorQuerySelection(
        corridor,
        isSafeCorridorSlug,
      );
      const daysSelection = parseDaysQuerySelection(
        days,
        SUPPORTED_WINDOWS,
        DEFAULT_WINDOW,
      );
      setSelectedCorridor(
        corridorSelection.kind === "candidate" ? corridorSelection.slug : "",
      );
      setSelectedWindow(daysSelection.kind === "valid" ? daysSelection.days : null);
      if (corridorSelection.kind === "invalid") {
        setView({ kind: "invalid", message: corridorSelection.message });
      } else if (daysSelection.kind === "invalid") {
        setView({ kind: "invalid", message: daysSelection.message });
      } else {
        setView({ kind: "idle" });
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [syncFromQueryParams]);

  function pushSelectionToAddress(slug: string, days: SupportedWindow | null) {
    if (typeof window === "undefined") return;
    const nextUrl = buildInsightUrl(
      RATE_HISTORY_COVERAGE_PATH,
      window.location.search,
      {
        corridor: slug || null,
        days: days ?? null,
      },
    );
    window.history.pushState({ corridor: slug, days }, "", nextUrl);
  }

  function handleCorridorChange(slug: string) {
    const nextWindow = selectedWindow ?? DEFAULT_WINDOW;
    setSelectedCorridor(slug);
    setSelectedWindow(nextWindow);
    pushSelectionToAddress(slug, nextWindow);

    if (corridors.kind !== "ready") return;
    if (!slug) {
      requestTracker.current.abortAll();
      setView({ kind: "idle" });
      return;
    }

    const availableSlugs = corridors.options.map((option) => option.slug);
    const corridorSelection = parseCorridorQuerySelection(
      slug,
      isSafeCorridorSlug,
      availableSlugs,
    );
    if (corridorSelection.kind === "invalid") {
      requestTracker.current.abortAll();
      setView({ kind: "invalid", message: corridorSelection.message });
      return;
    }
    if (corridorSelection.kind === "candidate") {
      void loadRateHistory(corridorSelection.slug, nextWindow, corridors.options);
    }
  }

  function handleWindowChange(days: SupportedWindow) {
    setSelectedWindow(days);
    const rawCorridorInUrl =
      typeof window !== "undefined"
        ? readInsightSearchParams(window.location.search).corridor
        : selectedCorridor;

    if (corridors.kind === "ready") {
      const availableSlugs = corridors.options.map((option) => option.slug);
      const urlCorridorSelection = parseCorridorQuerySelection(
        selectedCorridor || rawCorridorInUrl,
        isSafeCorridorSlug,
        availableSlugs,
      );

      if (urlCorridorSelection.kind === "invalid") {
        if (typeof window !== "undefined") {
          const nextUrl = buildInsightUrl(
            RATE_HISTORY_COVERAGE_PATH,
            window.location.search,
            { days },
          );
          window.history.pushState({ days }, "", nextUrl);
        }
        requestTracker.current.abortAll();
        setView({ kind: "invalid", message: urlCorridorSelection.message });
        return;
      }

      pushSelectionToAddress(selectedCorridor, days);
      if (urlCorridorSelection.kind === "candidate") {
        void loadRateHistory(urlCorridorSelection.slug, days, corridors.options);
      } else {
        requestTracker.current.abortAll();
        setView({ kind: "idle" });
      }
      return;
    }

    pushSelectionToAddress(selectedCorridor, days);
  }

  return (
    <div className="mt-8 space-y-6">
      {/* Controls panel */}
      <section
        aria-labelledby="controls-heading"
        className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
      >
        <h2 id="controls-heading" className="sr-only">
          Corridor and Lookback Window Controls
        </h2>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          {/* Corridor dropdown */}
          <div className="flex-1 max-w-md">
            <label
              htmlFor="corridor-select"
              className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]"
            >
              Corridor
            </label>
            {corridors.kind === "loading" && (
              <div
                aria-live="polite"
                className="mt-2 h-10 w-full animate-pulse rounded border border-[var(--ghost)] bg-[var(--black)]"
              />
            )}
            {corridors.kind === "error" && (
              <p role="alert" className="mt-2 text-xs text-[var(--danger)]">
                {corridors.message}
              </p>
            )}
            {corridors.kind === "ready" && (
              <select
                id="corridor-select"
                aria-label="Select corridor"
                value={selectedCorridor}
                onChange={(e) => handleCorridorChange(e.target.value)}
                className="mt-2 block w-full rounded border border-[var(--ghost)] bg-[var(--black)] px-3 py-2 text-sm text-[var(--white)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="">Select a corridor…</option>
                {corridors.options.map((option) => (
                  <option key={option.slug} value={option.slug}>
                    {option.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Window selector */}
          <div>
            <span
              id="window-selector-label"
              className="block text-xs font-medium uppercase tracking-wider text-[var(--muted)]"
            >
              Lookback window
            </span>
            <div
              role="group"
              aria-labelledby="window-selector-label"
              className="mt-2 inline-flex rounded-md border border-[var(--ghost)] bg-[var(--black)] p-1"
            >
              {SUPPORTED_WINDOWS.map((days) => (
                <button
                  key={days}
                  type="button"
                  aria-pressed={selectedWindow === days}
                  onClick={() => handleWindowChange(days)}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                    selectedWindow === days
                      ? "bg-[var(--surface)] text-[var(--white)] shadow-sm"
                      : "text-[var(--muted)] hover:text-[var(--white)]"
                  }`}
                >
                  {days} days
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Main coverage view */}
      <RateHistoryCoverageView state={view} />
    </div>
  );
}
