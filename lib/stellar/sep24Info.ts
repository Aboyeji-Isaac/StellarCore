import { createEgressFetch, EgressPolicyError } from "@/lib/stellar/outboundEgress";

/**
 * Reads an anchor's public SEP-24 `/info` file (#905): which assets allow
 * deposits and withdrawals, their published limits and fees.
 *
 * - Read-only and unauthenticated. No credentials are sent; a server that asks
 *   for authentication is recorded as such and not attempted further.
 * - Uses the shared outbound egress transport (address safety), a 10-second
 *   time limit, a 100 KB size limit and no redirects, like the SEP-38 client.
 * - Values are kept exactly as the anchor published them (numbers keep their
 *   original text) and are never turned into "switched off" or zero when a
 *   file is missing, invalid or unreachable.
 */
export const SEP24_INFO_TIMEOUT_MS = 10_000;
export const SEP24_INFO_MAX_BYTES = 100_000;
export const SEP24_INFO_MAX_ASSETS = 50;

export type Sep24InfoReadStatus =
  | "recorded"
  | "invalid"
  | "unreachable"
  | "timeout"
  | "too_large"
  | "authentication_required"
  | "blocked";

export type Sep24AssetSettings = Readonly<{
  asset: string;
  enabled: boolean | null;
  minAmount: string | null;
  maxAmount: string | null;
  feeFixed: string | null;
  feePercent: string | null;
  feeMinimum: string | null;
}>;

export type Sep24PublishedSettings = Readonly<{
  infoUrl: string;
  deposit: readonly Sep24AssetSettings[];
  withdraw: readonly Sep24AssetSettings[];
}>;

export type Sep24InfoReadResult =
  | Readonly<{ status: "recorded"; infoUrl: string; settings: Sep24PublishedSettings }>
  | Readonly<{ status: Exclude<Sep24InfoReadStatus, "recorded">; infoUrl: string }>;

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

const ASSET_CODE = /^(?:native|[A-Za-z0-9]{1,12})$/;
const DECIMAL_TEXT = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const NUMBER_FIELDS = [
  ["min_amount", "minAmount"],
  ["max_amount", "maxAmount"],
  ["fee_fixed", "feeFixed"],
  ["fee_percent", "feePercent"],
  ["fee_minimum", "feeMinimum"],
] as const;

/** The `/info` address for a published SEP-24 transfer server, or null when it is not HTTPS. */
export function sep24InfoUrl(transferServer: string): string | null {
  let url: URL;
  try {
    url = new URL(transferServer);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}/info`;
}

/** Parses JSON keeping each number's original text, so 0.10 stays "0.10". */
function parseKeepingNumberText(source: string): unknown {
  return JSON.parse(source, (_key, value, context?: { source?: string }) =>
    typeof value === "number" ? { __number: context?.source ?? String(value) } : value,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decimalText(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  const text = isRecord(value) && typeof value.__number === "string" ? value.__number : typeof value === "string" ? value : undefined;
  if (text === undefined || !DECIMAL_TEXT.test(text)) return undefined;
  return text;
}

function parseDirection(value: unknown): Sep24AssetSettings[] | null {
  if (value === undefined) return [];
  if (!isRecord(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > SEP24_INFO_MAX_ASSETS) return null;
  const settings: Sep24AssetSettings[] = [];
  for (const [asset, raw] of entries.sort(([a], [b]) => a.localeCompare(b, "en"))) {
    if (!ASSET_CODE.test(asset) || !isRecord(raw)) return null;
    const enabled = raw.enabled === undefined ? null : raw.enabled;
    if (enabled !== null && typeof enabled !== "boolean") return null;
    const numbers: Record<string, string | null> = {};
    for (const [field, key] of NUMBER_FIELDS) {
      const text = decimalText(raw[field]);
      if (text === undefined) return null;
      numbers[key] = text;
    }
    settings.push(Object.freeze({
      asset,
      enabled,
      minAmount: numbers.minAmount ?? null,
      maxAmount: numbers.maxAmount ?? null,
      feeFixed: numbers.feeFixed ?? null,
      feePercent: numbers.feePercent ?? null,
      feeMinimum: numbers.feeMinimum ?? null,
    }));
  }
  return settings;
}

/** Validates a SEP-24 `/info` body. Returns null when it is not a usable file. */
export function parseSep24Info(source: string, infoUrl: string): Sep24PublishedSettings | null {
  let raw: unknown;
  try {
    raw = parseKeepingNumberText(source);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  if (raw.deposit === undefined && raw.withdraw === undefined) return null;
  const deposit = parseDirection(raw.deposit);
  const withdraw = parseDirection(raw.withdraw);
  if (!deposit || !withdraw) return null;
  return Object.freeze({ infoUrl, deposit: Object.freeze(deposit), withdraw: Object.freeze(withdraw) });
}

async function readBounded(response: Response): Promise<string | null> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > SEP24_INFO_MAX_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

/** Reads and validates `/info` for one published SEP-24 transfer server. Never throws. */
export async function readSep24Info(
  transferServer: string,
  options: Readonly<{ fetcher?: Fetcher; timeoutMs?: number }> = {},
): Promise<Sep24InfoReadResult | null> {
  const infoUrl = sep24InfoUrl(transferServer);
  if (!infoUrl) return null;
  const fetcher = options.fetcher ?? createEgressFetch();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? SEP24_INFO_TIMEOUT_MS);
  try {
    const response = await fetcher(infoUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      redirect: "manual",
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel().catch(() => undefined);
      return { status: "authentication_required", infoUrl };
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => undefined);
      return { status: "unreachable", infoUrl };
    }
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > SEP24_INFO_MAX_BYTES) {
      await response.body?.cancel().catch(() => undefined);
      return { status: "too_large", infoUrl };
    }
    const contentType = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (contentType !== "application/json") {
      await response.body?.cancel().catch(() => undefined);
      return { status: "invalid", infoUrl };
    }
    const source = await readBounded(response);
    if (source === null) return { status: "too_large", infoUrl };
    const settings = parseSep24Info(source, infoUrl);
    return settings ? { status: "recorded", infoUrl, settings } : { status: "invalid", infoUrl };
  } catch (error) {
    if (error instanceof EgressPolicyError) {
      // Private or mixed addresses are refused by policy; DNS problems are just unreachable.
      const refused = error.code === "DISALLOWED_ADDRESS" || error.code === "MIXED_ADDRESSES";
      return { status: refused ? "blocked" : "unreachable", infoUrl };
    }
    if (controller.signal.aborted) return { status: "timeout", infoUrl };
    return { status: "unreachable", infoUrl };
  } finally {
    clearTimeout(timer);
  }
}
