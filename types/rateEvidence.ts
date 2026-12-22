/**
 * Read-only rate evidence for one corridor (#819).
 *
 * The `RateEvidence*` DTO types are the complete, allowlisted set of fields
 * sent to the browser for the `/insights/rate-evidence` page. They are built
 * field by field in `lib/rates/rateEvidenceReadModel.ts`; database
 * identifiers and other internal record fields never cross that boundary.
 *
 * The `RateEvidenceRepository*` types are server-internal records. They carry
 * the snapshot identifier only so ordering ties can be broken deterministically
 * on the server; it is never copied into a DTO.
 */

export type RateEvidenceWindowDays = 7 | 30 | 90;

/**
 * Whether the recorded source configuration changed since the same anchor's
 * previous recorded rate in the corridor. The `unknown_*` states are kept
 * distinct so the page never guesses: details may be missing for this rate,
 * there may be no earlier rate, or the earlier rate may predate recorded
 * source details.
 */
export type RateEvidenceConfigurationChange =
  | "changed"
  | "unchanged"
  | "unknown_not_recorded"
  | "unknown_no_previous_rate"
  | "unknown_previous_not_recorded";

/** Capture-time source details recorded with one rate. */
export type RateEvidenceSourceDetails = Readonly<{
  sourceType: string;
  requestShapeVersion: string;
  /** Full configuration fingerprint, available to copy. */
  configurationFingerprint: string;
  /** Short prefix of the fingerprint shown in the list. */
  configurationFingerprintShort: string;
}>;

/** One recorded rate as sent to the browser. */
export type RateEvidenceRow = Readonly<{
  anchorSlug: string;
  anchorName: string;
  rate: string;
  sourceAmount: string;
  destinationAmount: string;
  fee: string;
  /** ISO instant the rate was captured. */
  capturedAt: string;
  /**
   * ISO instant the source details were stored, or `null` when no source
   * details were recorded for this rate.
   */
  storedAt: string | null;
  /**
   * Recorded source details, or `null` for older rates that predate them.
   * Never filled in from the current configuration.
   */
  sourceDetails: RateEvidenceSourceDetails | null;
  configurationChange: RateEvidenceConfigurationChange;
}>;

export type RateEvidenceResult =
  | Readonly<{
      ok: true;
      corridorSlug: string;
      windowDays: RateEvidenceWindowDays;
      /** ISO instant the window was evaluated at. */
      evaluatedAt: string;
      /** Maximum number of rows shown at once. */
      rowLimit: number;
      /** True when more rates exist in the window than are shown. */
      truncated: boolean;
      /** Newest first. */
      rows: readonly RateEvidenceRow[];
    }>
  | Readonly<{
      ok: false;
      corridorSlug: string;
      windowDays: RateEvidenceWindowDays;
      code: "READ_FAILURE";
    }>;

/** Server-internal provenance fields read for one rate. */
export type RateEvidenceRepositoryProvenance = Readonly<{
  sourceType: string;
  requestShapeVersion: string;
  configurationDigest: string;
  recordedAt: Date;
}>;

/** Server-internal rate record; never sent to the browser as-is. */
export type RateEvidenceRepositoryRate = Readonly<{
  /** Internal ordering tiebreak only; never copied into a DTO. */
  id: string;
  anchorSlug: string;
  anchorName: string;
  rate: string;
  sourceAmount: string;
  destinationAmount: string;
  fee: string;
  capturedAt: Date;
  provenance: RateEvidenceRepositoryProvenance | null;
}>;

/**
 * The oldest displayed rate for one anchor. The previous-rate lookup returns
 * the latest rate recorded before this cutoff for that anchor.
 */
export type RateEvidencePreviousRateCutoff = Readonly<{
  anchorSlug: string;
  capturedAt: Date;
  /** Internal ordering tiebreak only; never copied into a DTO. */
  id: string;
}>;

/**
 * The previous rate for one anchor: its recorded configuration digest, or
 * `null` when that rate exists but has no recorded source details. Anchors
 * with no previous rate are absent from the lookup result entirely.
 */
export type RateEvidencePreviousRate = Readonly<{
  anchorSlug: string;
  configurationDigest: string | null;
}>;

export type RateEvidenceRepository = Readonly<{
  /**
   * Rates for the corridor captured in `[from, to]`, newest first, at most
   * `limit` rows. One query regardless of how many rates exist.
   */
  findRatesInWindow: (
    corridorSlug: string,
    from: Date,
    to: Date,
    limit: number,
  ) => Promise<readonly RateEvidenceRepositoryRate[]>;
  /**
   * The previous rate for each cutoff anchor, in one query regardless of how
   * many anchors or rates are involved.
   */
  findPreviousRates: (
    corridorSlug: string,
    cutoffs: readonly RateEvidencePreviousRateCutoff[],
  ) => Promise<readonly RateEvidencePreviousRate[]>;
}>;
