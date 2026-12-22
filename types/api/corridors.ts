import type { StaleEvidenceMetadata } from "@/types/api/staleEvidence";
import type { PublicAnchorStatus } from "@/types/api/anchors";

export type PublicCorridor = Readonly<{
  slug: string;
  sourceAsset: string;
  sourceCountry: string;
  destinationAsset: string;
  destinationCountry: string;
  anchorCount: number;
}>;

export type PublicCorridorAnchor = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
  status: PublicAnchorStatus;
  seps: readonly number[];
  isTransferCapable: boolean;
}>;

export type PublicCorridorDetail = PublicCorridor & Readonly<{
  anchors: readonly PublicCorridorAnchor[];
}>;

export type PublicCorridorsResponse = Readonly<{
  degraded?: StaleEvidenceMetadata;
  corridors: readonly PublicCorridor[];
  count: number;
  total?: number;
}>;

export type PublicCorridorResponse = Readonly<{
  degraded?: StaleEvidenceMetadata;
  corridor: PublicCorridorDetail;
}>;

export type CorridorApiErrorCode =
  | "invalid_corridor_slug"
  | "corridor_not_found"
  | "internal_error"
  | "service_unavailable";

export type CorridorsApiErrorResponse = Readonly<{
  error: Readonly<{
    code: "invalid_pagination" | "internal_error" | "service_unavailable";
    message: string;
  }>;
}>;

export type CorridorApiErrorResponse = Readonly<{
  error: Readonly<{
    code: CorridorApiErrorCode;
    message: string;
  }>;
}>;

export type CorridorsApiResult =
  | Readonly<{ status: 200; body: PublicCorridorsResponse; degraded?: StaleEvidenceMetadata }>
  | Readonly<{ status: 400 | 500 | 503; body: CorridorsApiErrorResponse }>;

export type CorridorApiResult =
  | Readonly<{ status: 200; body: PublicCorridorResponse; degraded?: StaleEvidenceMetadata }>
  | Readonly<{ status: 400 | 404 | 500 | 503; body: CorridorApiErrorResponse }>;
