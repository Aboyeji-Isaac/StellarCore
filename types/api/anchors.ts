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
}>;

export type PublicAnchorCorridor = Readonly<{
  slug: string;
  sourceAsset: string;
  sourceCountry: string;
  destinationAsset: string;
  destinationCountry: string;
}>;

export type PublicAnchorDetail = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
  status: PublicAnchorStatus;
  seps: readonly number[];
  isTransferCapable: boolean;
  corridors: readonly PublicAnchorCorridor[];
}>;

export type PublicAnchorsResponse = Readonly<{
  degraded?: StaleEvidenceMetadata;
  anchors: readonly PublicAnchorSummary[];
  count: number;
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
