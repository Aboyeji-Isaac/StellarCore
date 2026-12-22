import type { RateCandidate, RateEngineFailure, RateEngineResult,
  RateEngineSkippedSource,
} from "@/types/rates";
import type { Sep38AssetIdentifier } from "@/types/sep38";

export type ReviewedLiveRateSource = Readonly<{
  anchorSlug: string;
  corridorSlug: string;
  sellAsset: Sep38AssetIdentifier;
  buyAsset: Sep38AssetIdentifier;
  sellAmount: string;
  buyDeliveryMethod?: string;
  countryCode?: string;
  context: "sep6" | "sep31";
}>;

export type PreparedLiveRateCandidate = RateCandidate & Readonly<{
  quoteServer: string;
}>;

/** A reviewed source that could not be prepared, named without remote detail. */
export type RatePreparationFailure = Readonly<{
  anchorSlug: string;
  corridorSlug: string;
  phase: "PREPARATION";
  code: string;
}>;

export type PreparedLiveRateSources = Readonly<{
  candidates: readonly PreparedLiveRateCandidate[];
  failures: readonly RatePreparationFailure[];
  /** Sources not prepared because the refresh time budget ran out (#904). */
  skippedSources?: readonly RateEngineSkippedSource[];
}>;

export type SafeLiveRateRunSummary = Readonly<{
  totalCandidates: number;
  totalAttempted: number;
  succeeded: number;
  failed: number;
  skipped: number;
  /** Reviewed sources excluded by durable poison-input suppression. */
  suppressed?: number;
  snapshotsPersisted: number;
  snapshots: readonly Readonly<{
    id: string;
    anchorSlug: string;
    corridorSlug: string;
    rate: string;
    capturedAt: string;
  }>[];
  failures: readonly (RateEngineFailure | RatePreparationFailure)[];
  skippedSources: RateEngineResult["skippedSources"];
}>;
