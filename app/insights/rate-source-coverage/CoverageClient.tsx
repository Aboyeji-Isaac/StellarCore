"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildInsightUrl,
  parseCorridorQuerySelection,
  readInsightSearchParams,
  SequencedRequestController,
} from "@/lib/rates/insightCoverageUrl";
import {
  buildRatesPath,
  isSafeCorridorSlug,
  parseCorridorOptions,
  parseRatesBody,
  readApiErrorMessage,
  type CoverageCorridorOption,
} from "./coverage";
import { CoverageView, type CoverageViewState } from "./CoverageView";

const RATE_SOURCE_COVERAGE_PATH = "/insights/rate-source-coverage";

type Props = Readonly<{
  initialCorridorParam?: string | string[];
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
 * Loads the corridor list once, syncs `corridor` with the address bar and
 * browser history, and fetches `/api/rates` once per valid selection.
 */
export function CoverageClient({ initialCorridorParam }: Props) {
  const initialSelection = parseCorridorQuerySelection(
    initialCorridorParam,
    isSafeCorridorSlug,
  );

  const [corridors, setCorridors] = useState<CorridorListState>({ kind: "loading" });
  const [selected, setSelected] = useState(
    initialSelection.kind === "candidate" ? initialSelection.slug : "",
  );
  const [view, setView] = useState<CoverageViewState>(() =>
    initialSelection.kind === "invalid"
      ? { kind: "invalid", message: initialSelection.message }
      : { kind: "idle" },
  );

  const requestTracker = useRef(new SequencedRequestController());
  const corridorsRef = useRef<CorridorListState>(corridors);
  corridorsRef.current = corridors;

  const loadRates = useCallback(async (
    slug: string,
    options: readonly CoverageCorridorOption[],
  ) => {
    const path = buildRatesPath(slug, options);
    if (path === null) {
      requestTracker.current.abortAll();
      setView({ kind: "idle" });
      return;
    }

    const { requestId, signal } = requestTracker.current.begin();
    setView({ kind: "loading" });
    try {
      const response = await fetch(path, { ...REQUEST_INIT, signal });
      const body = await readJson(response);
      if (!requestTracker.current.isCurrent(requestId, signal)) return;
      if (!response.ok) {
        setView({
          kind: "error",
          message:
            readApiErrorMessage(body) ??
            `Rates request failed (HTTP ${response.status}).`,
        });
        return;
      }
      const rates = parseRatesBody(body, response.headers.get("x-evidence-state"));
      if (!requestTracker.current.isCurrent(requestId, signal)) return;
      if (rates === null || rates.corridorSlug !== slug) {
        setView({
          kind: "error",
          message: "The rates response could not be read.",
        });
        return;
      }
      setView({ kind: "ready", rates });
    } catch {
      if (requestTracker.current.isCurrent(requestId, signal)) {
        setView({
          kind: "error",
          message: "Network error while loading rate evidence.",
        });
      }
    }
  }, []);

  const syncFromQueryParam = useCallback(
    (
      rawCorridor: string | readonly string[] | undefined,
      options: readonly CoverageCorridorOption[],
    ) => {
      const availableSlugs = options.map((option) => option.slug);
      const selection = parseCorridorQuerySelection(
        rawCorridor,
        isSafeCorridorSlug,
        availableSlugs,
      );

      setSelected(selection.kind === "candidate" ? selection.slug : "");

      if (selection.kind === "invalid") {
        requestTracker.current.abortAll();
        setView({ kind: "invalid", message: selection.message });
        return;
      }

      if (selection.kind === "empty") {
        requestTracker.current.abortAll();
        setView({ kind: "idle" });
        return;
      }

      void loadRates(selection.slug, options);
    },
    [loadRates],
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

        const currentCorridor =
          typeof window !== "undefined"
            ? readInsightSearchParams(window.location.search).corridor
            : initialCorridorParam;
        syncFromQueryParam(currentCorridor, options);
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
  }, [initialCorridorParam, syncFromQueryParam]);

  useEffect(() => {
    const handlePopState = () => {
      const { corridor } = readInsightSearchParams(window.location.search);
      const currentCorridors = corridorsRef.current;
      if (currentCorridors.kind === "ready") {
        syncFromQueryParam(corridor, currentCorridors.options);
        return;
      }

      const selection = parseCorridorQuerySelection(corridor, isSafeCorridorSlug);
      setSelected(selection.kind === "candidate" ? selection.slug : "");
      setView(
        selection.kind === "invalid"
          ? { kind: "invalid", message: selection.message }
          : { kind: "idle" },
      );
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [syncFromQueryParam]);

  function handleCorridorChange(slug: string) {
    setSelected(slug);
    if (typeof window !== "undefined") {
      const nextUrl = buildInsightUrl(
        RATE_SOURCE_COVERAGE_PATH,
        window.location.search,
        { corridor: slug || null },
      );
      window.history.pushState({ corridor: slug }, "", nextUrl);
    }

    if (corridors.kind !== "ready") return;
    if (!slug) {
      requestTracker.current.abortAll();
      setView({ kind: "idle" });
      return;
    }

    const availableSlugs = corridors.options.map((option) => option.slug);
    const selection = parseCorridorQuerySelection(
      slug,
      isSafeCorridorSlug,
      availableSlugs,
    );
    if (selection.kind === "invalid") {
      requestTracker.current.abortAll();
      setView({ kind: "invalid", message: selection.message });
      return;
    }
    if (selection.kind === "candidate") {
      void loadRates(slug, corridors.options);
    }
  }

  return (
    <div className="mt-8">
      <div className="max-w-md">
        <label htmlFor="coverage-corridor" className="block text-xs uppercase tracking-wide text-[var(--muted)]">
          Corridor
        </label>
        {corridors.kind === "error" ? (
          <p role="alert" className="mt-2 text-sm text-[var(--danger)]">{corridors.message}</p>
        ) : (
          <select
            id="coverage-corridor"
            className="mt-1 w-full rounded-md border border-[var(--ghost)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--white)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            value={selected}
            disabled={corridors.kind !== "ready" || corridors.options.length === 0}
            aria-describedby="coverage-corridor-hint"
            onChange={(event) => handleCorridorChange(event.target.value)}
          >
            <option value="">
              {corridors.kind === "loading"
                ? "Loading corridors…"
                : corridors.options.length === 0
                  ? "No reviewed corridors available"
                  : "Select a corridor"}
            </option>
            {corridors.kind === "ready" && corridors.options.map((option) => (
              <option key={option.slug} value={option.slug}>{option.label}</option>
            ))}
          </select>
        )}
        <p id="coverage-corridor-hint" className="mt-2 text-xs text-[var(--muted)]">
          Options come from the read-only /api/corridors response. Each selection sends one GET to /api/rates; nothing polls.
        </p>
      </div>

      <section className="mt-6" aria-live="polite" aria-label="Rate-source coverage">
        <CoverageView state={view} />
      </section>
    </div>
  );
}
