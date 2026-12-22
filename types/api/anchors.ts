import type { StaleEvidenceMetadata } from "@/types/api/staleEvidence";

export type PublicAnchorStatus = "LIVE" | "DEGRADED" | "DOWN" | "UNKNOWN";

export type PublicAnchorSummary = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
  status: PublicAnchorStatus;
  seps: readonly number[];
  isTransferCapable: boolean;
  corridorCount: number;
  /** UTC time of the anchor's last recorded sync result (#775). Not live uptime. */
  lastSyncedAt?: string;
}>;

export type PublicAnchorCorridor = Readonly<{
  slug: string;
  sourceAsset: string;
  sourceCountry: string;
  destinationAsset: string;
  destinationCountry: string;
}>;

export type PublicPublishedServiceField =
  | "TRANSFER_SERVER"
  | "TRANSFER_SERVER_SEP0024"
  | "WEB_AUTH_ENDPOINT"
  | "KYC_SERVER"
  | "DIRECT_PAYMENT_SERVER"
  | "ANCHOR_QUOTE_SERVER";

/**
 * Technical details the anchor publishes in its own stellar.toml, as recorded
 * by the last successful sync. `recordedAt` is when that sync happened; a later
 * failed sync does not change it.
 */
export type PublicAnchorPublishedDetails = Readonly<{
  sourceUrl: string;
  recordedAt: string;
  network: string;
  services: readonly Readonly<{
    field: PublicPublishedServiceField;
    url: string;
  }>[];
  assets: readonly Readonly<{
    code: string;
    issuer: string | null;
  }>[];
}>;

export type PublicTransferSettingsReadStatus =
  | "recorded"
  | "invalid"
  | "unreachable"
  | "timeout"
  | "too_large"
  | "authentication_required"
  | "blocked";

/** One asset's settings exactly as the anchor published them; null where a value is not published. */
export type PublicAnchorAssetTransferSettings = Readonly<{
  asset: string;
  enabled: boolean | null;
  minAmount: string | null;
  maxAmount: string | null;
  feeFixed: string | null;
  feePercent: string | null;
  feeMinimum: string | null;
}>;

/**
 * Deposit and withdrawal settings the anchor publishes in its SEP-24 `/info`
 * file (#905). `recorded` holds the last valid read and its time; `latestRead`
 * is the most recent attempt. A failed read never clears `recorded`.
 * These are the anchor's own published values, not StellarCore measurements.
 */
export type PublicAnchorTransferSettings = Readonly<{
  latestRead: Readonly<{
    status: PublicTransferSettingsReadStatus;
    attemptedAt: string;
  }>;
  recorded: Readonly<{
    sourceUrl: string;
    recordedAt: string;
    deposit: readonly PublicAnchorAssetTransferSettings[];
    withdraw: readonly PublicAnchorAssetTransferSettings[];
  }> | null;
}>;

export type PublicAnchorDetail = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
  status: PublicAnchorStatus;
  seps: readonly number[];
  isTransferCapable: boolean;
  /** UTC time of the anchor's last recorded sync result (#775). Not live uptime. */
  lastSyncedAt?: string;
  corridors: readonly PublicAnchorCorridor[];
  /** Absent until a sync has recorded the anchor's published details. */
  publishedDetails?: PublicAnchorPublishedDetails;
  /** Absent until a sync has tried to read the anchor's SEP-24 `/info` file. */
  publishedTransferSettings?: PublicAnchorTransferSettings;
}>;

export type PublicAnchorsResponse = Readonly<{
  degraded?: StaleEvidenceMetadata;
  anchors: readonly PublicAnchorSummary[];
  count: number;
  total?: number;
}>;

export type PublicAnchorResponse = Readonly<{
  degraded?: StaleEvidenceMetadata;
  anchor: PublicAnchorDetail;
}>;

export type AnchorsApiErrorCode =
  | "invalid_anchor_slug"
  | "anchor_not_found"
  | "invalid_pagination"
  | "internal_error"
  | "service_unavailable";

export type AnchorsApiErrorResponse = Readonly<{
  error: Readonly<{
    code: AnchorsApiErrorCode;
    message: string;
  }>;
}>;

export type AnchorsApiResult =
  | Readonly<{ status: 200; body: PublicAnchorsResponse; degraded?: StaleEvidenceMetadata }>
  | Readonly<{ status: 400 | 500 | 503; body: AnchorsApiErrorResponse }>;

export type AnchorApiResult =
  | Readonly<{ status: 200; body: PublicAnchorResponse; degraded?: StaleEvidenceMetadata }>
  | Readonly<{ status: 400 | 404 | 500 | 503; body: AnchorsApiErrorResponse }>;
