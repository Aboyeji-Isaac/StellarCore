export type PublicAnchorStatus = "LIVE" | "DEGRADED" | "DOWN" | "UNKNOWN";

export type PublicAnchorSummary = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
  status: PublicAnchorStatus;
  seps: readonly number[];
  isTransferCapable: boolean;
  corridorCount: number;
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

export type PublicAnchorDetail = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
  status: PublicAnchorStatus;
  seps: readonly number[];
  isTransferCapable: boolean;
  corridors: readonly PublicAnchorCorridor[];
  /** Absent until a sync has recorded the anchor's published details. */
  publishedDetails?: PublicAnchorPublishedDetails;
}>;

export type PublicAnchorsResponse = Readonly<{
  anchors: readonly PublicAnchorSummary[];
  count: number;
}>;

export type PublicAnchorResponse = Readonly<{
  anchor: PublicAnchorDetail;
}>;

export type AnchorsApiErrorCode =
  | "invalid_anchor_slug"
  | "anchor_not_found"
  | "invalid_pagination"
  | "internal_error";

export type AnchorsApiErrorResponse = Readonly<{
  error: Readonly<{
    code: AnchorsApiErrorCode;
    message: string;
  }>;
}>;

export type AnchorsApiResult =
  | Readonly<{ status: 200; body: PublicAnchorsResponse }>
  | Readonly<{ status: 400 | 500; body: AnchorsApiErrorResponse }>;

export type AnchorApiResult =
  | Readonly<{ status: 200; body: PublicAnchorResponse }>
  | Readonly<{ status: 400 | 404 | 500; body: AnchorsApiErrorResponse }>;
