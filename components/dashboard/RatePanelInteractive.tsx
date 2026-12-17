"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  RateCorridorControls,
  ReviewedCorridorNoRates,
  UnknownCorridorNotice,
} from "@/components/dashboard/RateCorridorControls";
import { RatePanelView } from "@/components/dashboard/RatePanelView";
import { SectionSkeleton } from "@/components/dashboard/SectionStates";
import {
  buildDashboardCorridorUrl,
  DEFAULT_RATE_CORRIDOR_SLUG,
  isReviewedCorridorEmptyResult,
  readCorridorParamFromSearch,
  resolveSelectedCorridorFromOptions,
  type CorridorSelection,
  type ReviewedCorridorOption,
} from "@/lib/rates/corridorSelectionShared";
import {
  createDashboardRateLoader,
  type DashboardRateLoader,
} from "@/lib/rates/dashboardRateRequests";
import type { RatesApiResult } from "@/types/api/rates";

type RatePanelInteractiveProps = Readonly<{
  options: readonly ReviewedCorridorOption[];
  initialSelection: CorridorSelection;
  initialResult: RatesApiResult | null;
}>;

export function RatePanelInteractive({
  options,
  initialSelection,
  initialResult,
}: RatePanelInteractiveProps) {
  const [selection, setSelection] = useState<CorridorSelection>(initialSelection);
  const [result, setResult] = useState<RatesApiResult | null>(initialResult);
  const [loadingSlug, setLoadingSlug] = useState<string | null>(null);
  const activeSlugRef = useRef<string | null>(
    initialSelection.kind === "selected" ? initialSelection.slug : null,
  );
  const loaderRef = useRef<DashboardRateLoader | null>(null);

  useEffect(() => {
    setSelection(initialSelection);
    setResult(initialResult);
    setLoadingSlug(null);
    activeSlugRef.current =
      initialSelection.kind === "selected" ? initialSelection.slug : null;
  }, [initialSelection, initialResult]);

  useEffect(() => {
    const loader = createDashboardRateLoader({
      callbacks: {
        onSettled: (corridorSlug, nextResult) => {
          if (activeSlugRef.current !== corridorSlug) return;
          setResult(nextResult);
          setLoadingSlug(null);
        },
      },
    });
    loaderRef.current = loader;

    return () => {
      loader.dispose();
      if (loaderRef.current === loader) {
        loaderRef.current = null;
      }
    };
  }, []);

  const applySelection = useCallback(
    (nextSelection: CorridorSelection, pushHistory: boolean) => {
      setSelection(nextSelection);

      if (nextSelection.kind === "unknown") {
        activeSlugRef.current = null;
        setLoadingSlug(null);
        setResult(null);
        return;
      }

      if (pushHistory && typeof window !== "undefined") {
        const nextUrl = buildDashboardCorridorUrl(
          nextSelection.slug,
          window.location.search,
        );
        window.history.pushState({ corridor: nextSelection.slug }, "", nextUrl);
      }

      activeSlugRef.current = nextSelection.slug;
      setResult(null);
      setLoadingSlug(nextSelection.slug);
      void loaderRef.current?.load(nextSelection.slug);
    },
    [],
  );

  useEffect(() => {
    const handlePopState = () => {
      const param = readCorridorParamFromSearch(window.location.search);
      applySelection(resolveSelectedCorridorFromOptions(options, param), false);
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [applySelection, options]);

  function handleSelectCorridor(slug: string) {
    const nextSelection = resolveSelectedCorridorFromOptions(options, slug);
    if (
      nextSelection.kind === "selected" &&
      selection.kind === "selected" &&
      nextSelection.slug === selection.slug
    ) {
      return;
    }
    applySelection(nextSelection, true);
  }

  function renderBody() {
    if (selection.kind === "unknown") {
      return (
        <UnknownCorridorNotice
          requestedSlug={selection.requestedSlug}
          onResetToDefault={() =>
            applySelection(
              resolveSelectedCorridorFromOptions(options, DEFAULT_RATE_CORRIDOR_SLUG),
              true,
            )
          }
        />
      );
    }

    if (loadingSlug !== null || result === null) {
      return <SectionSkeleton label="rates" />;
    }

    if (
      result.status !== 200 &&
      isReviewedCorridorEmptyResult(result.status, result.body.error.code)
    ) {
      return <ReviewedCorridorNoRates corridor={selection.corridor} />;
    }

    return <RatePanelView result={result} corridorSlug={selection.slug} />;
  }

  return (
    <div className="space-y-4">
      <RateCorridorControls
        options={options}
        selection={selection}
        isLoading={loadingSlug !== null}
        onSelectCorridor={handleSelectCorridor}
      />
      {renderBody()}
    </div>
  );
}
