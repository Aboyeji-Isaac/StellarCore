import type { StellarSep } from "@/constants/seps";

export const EXPECTED_PUBLIC_NETWORK_PASSPHRASE = "Public Global Stellar Network ; September 2015";

export type AnchorRegistryEntry = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
}>;

export type DiscoveredAnchorEndpoints = Readonly<{
  transferServer?: string;
  transferServerSep24?: string;
  webAuthEndpoint?: string;
  kycServer?: string;
  directPaymentServer?: string;
  anchorQuoteServer?: string;
}>;

export type DiscoveredAnchorAsset = Readonly<{
  code: string;
  issuer?: string;
  status?: string;
  isAssetAnchored?: boolean;
  anchorAssetType?: string;
  anchorAsset?: string;
}>;

/**
 * What an anchor's validated stellar.toml publishes about its services and
 * assets. This is exactly what is saved after a successful sync; nothing is
 * fetched from the anchor to produce it.
 */
export type AnchorPublishedDetails = Readonly<{
  network: string;
  endpoints: DiscoveredAnchorEndpoints;
  assets: readonly Readonly<{ code: string; issuer?: string }>[];
}>;

export type Sep1IgnoredReason =
  | "INVALID_VALUE"
  | "UNSUPPORTED_SCHEME"
  | "MISSING_CODE"
  | "CODE_TEMPLATE"
  | "LINKED_CURRENCY_FILE";

/**
 * One optional field or currency that was dropped from an otherwise valid
 * stellar.toml. It holds only a fixed field name, a position and a reason code,
 * never text supplied by the anchor.
 */
export type Sep1IgnoredItem = Readonly<{
  scope: "FIELD" | "CURRENCY";
  field?: string;
  index?: number;
  reason: Sep1IgnoredReason;
}>;

export type Sep1Data = Readonly<{
  organizationName: string;
  organizationUrl?: string;
  networkPassphrase: string;
  seps: readonly StellarSep[];
  endpoints: DiscoveredAnchorEndpoints;
  signingKey?: string;
  assets: readonly DiscoveredAnchorAsset[];
  /** Bounded list of optional fields or currencies that were ignored. */
  ignored: readonly Sep1IgnoredItem[];
}>;

export type DiscoveredAnchor = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
  tomlUrl: string;
  organizationName: string;
  organizationUrl?: string;
  networkPassphrase: string;
  seps: readonly StellarSep[];
  isTransferCapable: boolean;
  endpoints: DiscoveredAnchorEndpoints;
  signingKey?: string;
  assets: readonly DiscoveredAnchorAsset[];
}>;
