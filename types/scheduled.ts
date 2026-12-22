import type { RatePreparationFailure } from "@/types/liveRateSource";
import type { RateEngineFailure } from "@/types/rates";

/** The last form has no source: the run stopped before any was prepared. */
export type ScheduledRateFailure = RateEngineFailure | RatePreparationFailure | Readonly<{
  phase: "PREPARATION";
  code: "LIVE_RATE_PREPARATION_FAILURE";
}> | Readonly<{
  phase: "FAILURE_TRACKING";
  code: "FAILURE_TRACKING_FAILURE";
}>;

export type ScheduledReputationFailure = Readonly<{
  anchorSlug: string;
  code: string;
}>;

export type ScheduledRefreshResult = Readonly<{
  ok: boolean;
  runId: string;
  startedAt: string;
  completedAt: string;
  attempt: number;
  rates: Readonly<{
    attempted: number;
    succeeded: number;
    failed: number;
    skipped: number;
    suppressed?: number;
    failures: readonly ScheduledRateFailure[];
    /** Sources not started because the refresh time budget ran out (#904). */
    skippedForTime?: readonly Readonly<{
      anchorSlug: string;
      corridorSlug: string;
      code: "TIME_BUDGET_EXHAUSTED";
    }>[];
  }>;
  reputation: Readonly<{
    attempted: number;
    succeeded: number;
    failed: number;
    failures: readonly ScheduledReputationFailure[];
  }>;
}>;
