import type {
  AnchorPublishedDetails,
  DiscoveredAnchor,
  DiscoveredAnchorEndpoints,
} from "@/types/anchor";
import type {
  PublicAnchorPublishedDetails,
  PublicPublishedServiceField,
} from "@/types/api/anchors";

/** Public service field names, in display order, mapped to the stored keys. */
const SERVICE_FIELDS = [
  ["TRANSFER_SERVER", "transferServer"],
  ["TRANSFER_SERVER_SEP0024", "transferServerSep24"],
  ["WEB_AUTH_ENDPOINT", "webAuthEndpoint"],
  ["KYC_SERVER", "kycServer"],
  ["DIRECT_PAYMENT_SERVER", "directPaymentServer"],
  ["ANCHOR_QUOTE_SERVER", "anchorQuoteServer"],
] as const satisfies readonly (readonly [
  PublicPublishedServiceField,
  keyof DiscoveredAnchorEndpoints,
])[];

/**
 * What a successful sync saves: only values the SEP-1 parser already
 * validated (HTTPS service addresses, listed asset codes and issuers, network).
 */
export function toPublishedDetails(
  anchor: Pick<DiscoveredAnchor, "networkPassphrase" | "endpoints" | "assets">,
): AnchorPublishedDetails {
  return Object.freeze({
    network: anchor.networkPassphrase,
    endpoints: anchor.endpoints,
    assets: Object.freeze(
      anchor.assets.map((asset) =>
        Object.freeze({
          code: asset.code,
          ...(asset.issuer ? { issuer: asset.issuer } : {}),
        }),
      ),
    ),
  });
}

/**
 * Turns the stored JSON into the public shape. The stored value is re-checked
 * rather than trusted: anything that is not exactly the saved shape yields
 * `null`, which reads as "not recorded yet", never a partial or guessed record.
 */
export function serializePublishedDetails(
  record: Readonly<{ sourceUrl: string; recordedAt: Date; details: unknown }>,
): PublicAnchorPublishedDetails | null {
  const details = record.details;
  if (!isRecord(details)) return null;
  if (typeof details.network !== "string" || !details.network) return null;
  if (!isRecord(details.endpoints) || !Array.isArray(details.assets)) return null;
  if (!Number.isFinite(record.recordedAt.getTime())) return null;
  if (!isHttpsUrl(record.sourceUrl)) return null;

  const services: Array<PublicAnchorPublishedDetails["services"][number]> = [];
  for (const [field, key] of SERVICE_FIELDS) {
    const value = details.endpoints[key];
    if (value === undefined) continue;
    if (typeof value !== "string" || !isHttpsUrl(value)) return null;
    services.push(Object.freeze({ field, url: value }));
  }

  const assets: Array<PublicAnchorPublishedDetails["assets"][number]> = [];
  for (const asset of details.assets) {
    if (!isRecord(asset) || typeof asset.code !== "string" || !asset.code) return null;
    if (asset.issuer !== undefined && (typeof asset.issuer !== "string" || !asset.issuer)) {
      return null;
    }
    assets.push(
      Object.freeze({
        code: asset.code,
        issuer: typeof asset.issuer === "string" ? asset.issuer : null,
      }),
    );
  }

  return Object.freeze({
    sourceUrl: record.sourceUrl,
    recordedAt: record.recordedAt.toISOString(),
    network: details.network,
    services: Object.freeze(services),
    assets: Object.freeze(assets),
  });
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
