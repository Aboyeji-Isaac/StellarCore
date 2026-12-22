import { SEPS, type StellarSep } from "@/constants/seps";
import { transferCapable } from "@/lib/stellar/anchors";
import { isValidHomeDomain } from "@/lib/stellar/anchorRegistry";
import { canonicalizeHostname } from "@/lib/stellar/hostnameCanonicalization";
import {
  createEgressFetch,
  EgressPolicyError,
  isDomainLookupFailure,
} from "@/lib/stellar/outboundEgress";
import type {
  AnchorRegistryEntry,
  DiscoveredAnchor,
  DiscoveredAnchorAsset,
  DiscoveredAnchorEndpoints,
  Sep1Data,
  Sep1IgnoredItem,
  Sep1IgnoredReason,
} from "@/types/anchor";
import { parse } from "smol-toml";

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_TOML_BYTES = 100_000;
const MAX_IGNORED_ITEMS = 25;
const SUPPORTED_SEPS = new Set<number>(Object.values(SEPS));

export type Sep1ErrorCode =
  | "INVALID_HOME_DOMAIN"
  | "TIMEOUT"
  | "NETWORK_FAILURE"
  | "DOMAIN_LOOKUP_FAILURE"
  | "EGRESS_POLICY"
  | "HTTP_FAILURE"
  | "RESPONSE_TOO_LARGE"
  | "INVALID_TOML"
  | "INVALID_DATA"
  | "MISSING_REQUIRED_DATA";

export class Sep1DiscoveryError extends Error {
  readonly code: Sep1ErrorCode;
  readonly tomlUrl: string;
  readonly status?: number;

  constructor(
    code: Sep1ErrorCode,
    message: string,
    tomlUrl: string,
    options?: ErrorOptions & { status?: number },
  ) {
    super(message, options);
    this.name = "Sep1DiscoveryError";
    this.code = code;
    this.tomlUrl = tomlUrl;
    this.status = options?.status;
  }
}

export type FetchSep1Options = Readonly<{
  timeoutMs?: number;
  fetcher?: typeof fetch;
}>;

export function buildSep1TomlUrl(homeDomain: string): string {
  if (!isValidHomeDomain(homeDomain)) {
    throw new Sep1DiscoveryError(
      "INVALID_HOME_DOMAIN",
      `Invalid anchor home domain: "${homeDomain}"`,
      homeDomain,
    );
  }

  return `https://${canonicalizeHostname(homeDomain)}/.well-known/stellar.toml`;
}

export function normalizeSeps(seps: Iterable<number>): readonly StellarSep[] {
  const normalized = new Set<StellarSep>();

  for (const sep of seps) {
    if (SUPPORTED_SEPS.has(sep)) {
      normalized.add(sep as StellarSep);
    }
  }

  return Object.freeze([...normalized].sort((left, right) => left - right));
}

export function detectSupportedSeps(
  endpoints: DiscoveredAnchorEndpoints,
): readonly StellarSep[] {
  const detected: number[] = [SEPS.SEP_1];

  if (endpoints.transferServer) detected.push(SEPS.SEP_6);
  if (endpoints.webAuthEndpoint) detected.push(SEPS.SEP_10);
  if (endpoints.transferServerSep24) detected.push(SEPS.SEP_24);
  if (endpoints.directPaymentServer) detected.push(SEPS.SEP_31);
  if (endpoints.anchorQuoteServer) detected.push(SEPS.SEP_38);

  return normalizeSeps(detected);
}

export function parseSep1Toml(
  source: string,
  tomlUrl = "stellar.toml",
): Sep1Data {
  let document: unknown;

  try {
    document = parse(source);
  } catch {
    throw new Sep1DiscoveryError(
      "INVALID_TOML",
      `Invalid SEP-1 TOML at ${tomlUrl}`,
      tomlUrl,
    );
  }

  if (!isRecord(document)) {
    throw new Sep1DiscoveryError(
      "INVALID_DATA",
      `SEP-1 document at ${tomlUrl} is not a TOML table`,
      tomlUrl,
    );
  }

  const ignored = createIgnoredCollector();
  const networkPassphrase = requireString(
    document,
    "NETWORK_PASSPHRASE",
    tomlUrl,
  );
  const documentation = requireRecord(document, "DOCUMENTATION", tomlUrl);
  const organizationName = requireString(
    documentation,
    "ORG_NAME",
    tomlUrl,
  );
  // SEP-1 lists ORG_URL as an informational field, not a service address, so
  // an http:// website is kept for display and only unusable values are ignored.
  const organizationUrl = optionalUrl(
    documentation,
    "ORG_URL",
    ignored,
    { protocols: ["https:", "http:"] },
  );
  const endpoints = parseEndpoints(document, ignored);
  const signingKey = optionalString(document, "SIGNING_KEY", ignored);
  const assets = parseAssets(document.CURRENCIES, ignored);
  const seps = detectSupportedSeps(endpoints);

  return Object.freeze({
    organizationName,
    ...(organizationUrl ? { organizationUrl } : {}),
    networkPassphrase,
    seps,
    endpoints,
    ...(signingKey ? { signingKey } : {}),
    assets,
    ignored: ignored.items(),
  });
}

export async function fetchSep1Toml(
  homeDomain: string,
  options: FetchSep1Options = {},
): Promise<Readonly<{ tomlUrl: string; data: Sep1Data }>> {
  const tomlUrl = buildSep1TomlUrl(homeDomain);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetcher = options.fetcher ?? createEgressFetch();

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Sep1DiscoveryError(
      "INVALID_DATA",
      "SEP-1 timeout must be a positive finite number",
      tomlUrl,
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetcher(tomlUrl, {
      headers: { Accept: "text/plain, application/toml;q=0.9, */*;q=0.1" },
      redirect: "error",
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Sep1DiscoveryError(
        "HTTP_FAILURE",
        `SEP-1 request returned HTTP ${response.status}: ${tomlUrl}`,
        tomlUrl,
        { status: response.status },
      );
    }

    const declaredLength = Number(response.headers.get("content-length"));

    if (Number.isFinite(declaredLength) && declaredLength > MAX_TOML_BYTES) {
      throw responseTooLargeError(tomlUrl);
    }

    const source = await readBoundedBody(response, tomlUrl);

    return Object.freeze({ tomlUrl, data: parseSep1Toml(source, tomlUrl) });
  } catch (cause) {
    if (cause instanceof Sep1DiscoveryError) throw cause;
    if (cause instanceof EgressPolicyError) {
      if (isDomainLookupFailure(cause)) {
        throw new Sep1DiscoveryError(
          "DOMAIN_LOOKUP_FAILURE",
          `SEP-1 domain could not be found: ${tomlUrl}`,
          tomlUrl,
          { cause },
        );
      }
      throw new Sep1DiscoveryError(
        "EGRESS_POLICY",
        "SEP-1 request blocked by outbound network policy",
        tomlUrl,
        { cause },
      );
    }

    if (controller.signal.aborted) {
      throw new Sep1DiscoveryError(
        "TIMEOUT",
        `SEP-1 request timed out after ${timeoutMs}ms: ${tomlUrl}`,
        tomlUrl,
        { cause },
      );
    }

    throw new Sep1DiscoveryError(
      "NETWORK_FAILURE",
      `SEP-1 network request failed: ${tomlUrl}`,
      tomlUrl,
      { cause },
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function discoverAnchor(
  entry: AnchorRegistryEntry,
  options: FetchSep1Options = {},
): Promise<DiscoveredAnchor> {
  const { tomlUrl, data } = await fetchSep1Toml(entry.homeDomain, options);

  return Object.freeze({
    ...entry,
    tomlUrl,
    organizationName: data.organizationName,
    ...(data.organizationUrl ? { organizationUrl: data.organizationUrl } : {}),
    networkPassphrase: data.networkPassphrase,
    seps: data.seps,
    isTransferCapable: transferCapable(data.seps),
    endpoints: data.endpoints,
    ...(data.signingKey ? { signingKey: data.signingKey } : {}),
    assets: data.assets,
  });
}

const ENDPOINT_FIELDS = [
  ["transferServer", "TRANSFER_SERVER"],
  ["transferServerSep24", "TRANSFER_SERVER_SEP0024"],
  ["webAuthEndpoint", "WEB_AUTH_ENDPOINT"],
  ["kycServer", "KYC_SERVER"],
  ["directPaymentServer", "DIRECT_PAYMENT_SERVER"],
  ["anchorQuoteServer", "ANCHOR_QUOTE_SERVER"],
] as const;

/**
 * Service addresses must be HTTPS (SEP-1 "General Information": "uses
 * `https://`"). An address that is empty, malformed or not HTTPS is ignored
 * rather than advertised, and the rest of the file is kept.
 */
function parseEndpoints(
  document: Record<string, unknown>,
  ignored: IgnoredCollector,
): DiscoveredAnchorEndpoints {
  const endpoints: Record<string, string> = {};

  for (const [property, key] of ENDPOINT_FIELDS) {
    const value = optionalUrl(document, key, ignored, { protocols: ["https:"] });
    if (value) endpoints[property] = value;
  }

  return Object.freeze(endpoints) as DiscoveredAnchorEndpoints;
}

/**
 * A `[[CURRENCIES]]` entry is kept when it has a `code`. Entries described only
 * by `code_template` or by a link to their own file (`toml`) are valid SEP-1 but
 * cannot be represented without fetching more data or storing more fields, so
 * they are skipped and reported. Optional currency fields that are empty or of
 * the wrong type are dropped without discarding the currency.
 */
function parseAssets(
  value: unknown,
  ignored: IgnoredCollector,
): readonly DiscoveredAnchorAsset[] {
  if (value === undefined) return Object.freeze([]);

  if (!Array.isArray(value)) {
    ignored.add({ scope: "FIELD", field: "CURRENCIES", reason: "INVALID_VALUE" });
    return Object.freeze([]);
  }

  const assets: DiscoveredAnchorAsset[] = [];

  value.forEach((currency, index) => {
    if (!isRecord(currency)) {
      ignored.add({ scope: "CURRENCY", index, reason: "INVALID_VALUE" });
      return;
    }

    const code = currency.code;
    if (typeof code !== "string" || !code.trim()) {
      const reason: Sep1IgnoredReason =
        typeof currency.toml === "string" && currency.toml.trim()
          ? "LINKED_CURRENCY_FILE"
          : typeof currency.code_template === "string" && currency.code_template.trim()
            ? "CODE_TEMPLATE"
            : "MISSING_CODE";
      ignored.add({ scope: "CURRENCY", index, reason });
      return;
    }

    const scope = ignored.forCurrency(index);
    const issuer = optionalString(currency, "issuer", scope);
    const status = optionalString(currency, "status", scope);
    const isAssetAnchored = optionalBoolean(currency, "is_asset_anchored", scope);
    const anchorAssetType = optionalString(currency, "anchor_asset_type", scope);
    const anchorAsset = optionalString(currency, "anchor_asset", scope);

    assets.push(
      Object.freeze({
        code: code.trim(),
        ...(issuer ? { issuer } : {}),
        ...(status ? { status } : {}),
        ...(isAssetAnchored !== undefined ? { isAssetAnchored } : {}),
        ...(anchorAssetType ? { anchorAssetType } : {}),
        ...(anchorAsset ? { anchorAsset } : {}),
      }),
    );
  });

  return Object.freeze(assets);
}

function requireRecord(
  record: Record<string, unknown>,
  key: string,
  tomlUrl: string,
): Record<string, unknown> {
  const value = record[key];

  if (!isRecord(value)) {
    throw new Sep1DiscoveryError(
      "MISSING_REQUIRED_DATA",
      `Missing required SEP-1 table ${key}: ${tomlUrl}`,
      tomlUrl,
    );
  }

  return value;
}

function requireString(
  record: Record<string, unknown>,
  key: string,
  tomlUrl: string,
): string {
  const value = record[key];

  if (typeof value !== "string" || !value.trim()) {
    throw new Sep1DiscoveryError(
      "MISSING_REQUIRED_DATA",
      `Missing required SEP-1 string ${key}: ${tomlUrl}`,
      tomlUrl,
    );
  }

  return value.trim();
}

type IgnoredCollector = Readonly<{
  add: (item: Sep1IgnoredItem) => void;
  /** A collector whose items are attributed to one currency entry. */
  forCurrency: (index: number) => IgnoredCollector;
  items: () => readonly Sep1IgnoredItem[];
}>;

/**
 * Collects what was ignored. Entries only ever hold fixed field names, numeric
 * positions and reason codes, never text supplied by the anchor, and the list is
 * capped so a hostile file cannot grow it.
 */
function createIgnoredCollector(
  items: Sep1IgnoredItem[] = [],
  currencyIndex?: number,
): IgnoredCollector {
  return Object.freeze({
    add(item: Sep1IgnoredItem) {
      if (items.length >= MAX_IGNORED_ITEMS) return;
      items.push(
        Object.freeze(
          currencyIndex === undefined ? item : { ...item, index: currencyIndex },
        ),
      );
    },
    forCurrency(index: number) {
      return createIgnoredCollector(items, index);
    },
    items() {
      return Object.freeze([...items]);
    },
  });
}

/**
 * Reads an optional string. An absent or blank value means "not provided"; a
 * value of the wrong type is ignored and reported.
 */
function optionalString(
  record: Record<string, unknown>,
  key: string,
  ignored: IgnoredCollector,
): string | undefined {
  const value = record[key];

  if (value === undefined) return undefined;

  if (typeof value !== "string") {
    ignored.add({ scope: "FIELD", field: key, reason: "INVALID_VALUE" });
    return undefined;
  }

  return value.trim() || undefined;
}

function optionalBoolean(
  record: Record<string, unknown>,
  key: string,
  ignored: IgnoredCollector,
): boolean | undefined {
  const value = record[key];

  if (value === undefined) return undefined;

  if (typeof value !== "boolean") {
    ignored.add({ scope: "FIELD", field: key, reason: "INVALID_VALUE" });
    return undefined;
  }

  return value;
}

function optionalUrl(
  record: Record<string, unknown>,
  key: string,
  ignored: IgnoredCollector,
  options: Readonly<{ protocols: readonly string[] }>,
): string | undefined {
  const value = optionalString(record, key, ignored);

  if (!value) return undefined;

  try {
    const url = new URL(value);

    if (!options.protocols.includes(url.protocol)) {
      ignored.add({ scope: "FIELD", field: key, reason: "UNSUPPORTED_SCHEME" });
      return undefined;
    }
    url.hostname = canonicalizeHostname(url.hostname);

    return url.toString();
  } catch {
    ignored.add({ scope: "FIELD", field: key, reason: "INVALID_VALUE" });
    return undefined;
  }
}

async function readBoundedBody(
  response: Response,
  tomlUrl: string,
): Promise<string> {
  if (!response.body) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytesRead = 0;
  let source = "";

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      bytesRead += value.byteLength;

      if (bytesRead > MAX_TOML_BYTES) {
        await reader.cancel();
        throw responseTooLargeError(tomlUrl);
      }

      source += decoder.decode(value, { stream: true });
    }

    return source + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

function responseTooLargeError(tomlUrl: string): Sep1DiscoveryError {
  return new Sep1DiscoveryError(
    "RESPONSE_TOO_LARGE",
    `SEP-1 response exceeds ${MAX_TOML_BYTES} bytes: ${tomlUrl}`,
    tomlUrl,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
