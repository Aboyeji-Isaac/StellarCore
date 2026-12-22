import type {
  PublicAnchorAssetTransferSettings,
  PublicAnchorTransferSettings,
  PublicTransferSettingsReadStatus,
} from "@/types/api/anchors";

/**
 * Turns saved SEP-24 `/info` results (#905) into the public shape, checking the
 * stored JSON again. A saved value that does not match is dropped (`recorded:
 * null`) rather than shown in part.
 */
const STATUSES: ReadonlySet<string> = new Set<PublicTransferSettingsReadStatus>([
  "recorded",
  "invalid",
  "unreachable",
  "timeout",
  "too_large",
  "authentication_required",
  "blocked",
]);
const DECIMAL_TEXT = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const ASSET_CODE = /^(?:native|[A-Za-z0-9]{1,12})$/;
const NUMBER_KEYS = ["minAmount", "maxAmount", "feeFixed", "feePercent", "feeMinimum"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validDate(value: Date | null): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}

function serializeAssets(value: unknown): PublicAnchorAssetTransferSettings[] | null {
  if (!Array.isArray(value)) return null;
  const assets: PublicAnchorAssetTransferSettings[] = [];
  for (const raw of value) {
    if (!isRecord(raw) || typeof raw.asset !== "string" || !ASSET_CODE.test(raw.asset)) return null;
    if (raw.enabled !== null && typeof raw.enabled !== "boolean") return null;
    const numbers: Partial<Record<(typeof NUMBER_KEYS)[number], string | null>> = {};
    for (const key of NUMBER_KEYS) {
      const text = raw[key];
      if (text !== null && (typeof text !== "string" || !DECIMAL_TEXT.test(text))) return null;
      numbers[key] = text;
    }
    assets.push(Object.freeze({
      asset: raw.asset,
      enabled: raw.enabled,
      minAmount: numbers.minAmount ?? null,
      maxAmount: numbers.maxAmount ?? null,
      feeFixed: numbers.feeFixed ?? null,
      feePercent: numbers.feePercent ?? null,
      feeMinimum: numbers.feeMinimum ?? null,
    }));
  }
  return assets;
}

function serializeRecorded(
  settings: unknown,
  recordedAt: Date | null,
): PublicAnchorTransferSettings["recorded"] {
  if (!validDate(recordedAt) || !isRecord(settings)) return null;
  if (typeof settings.infoUrl !== "string") return null;
  let url: URL;
  try {
    url = new URL(settings.infoUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const deposit = serializeAssets(settings.deposit);
  const withdraw = serializeAssets(settings.withdraw);
  if (!deposit || !withdraw) return null;
  return Object.freeze({
    sourceUrl: settings.infoUrl,
    recordedAt: recordedAt.toISOString(),
    deposit: Object.freeze(deposit),
    withdraw: Object.freeze(withdraw),
  });
}

export function serializeTransferSettings(
  record: Readonly<{ lastStatus: string; attemptedAt: Date; recordedAt: Date | null; settings: unknown }>,
): PublicAnchorTransferSettings | null {
  if (!STATUSES.has(record.lastStatus) || !validDate(record.attemptedAt)) return null;
  return Object.freeze({
    latestRead: Object.freeze({
      status: record.lastStatus as PublicTransferSettingsReadStatus,
      attemptedAt: record.attemptedAt.toISOString(),
    }),
    recorded: record.settings == null ? null : serializeRecorded(record.settings, record.recordedAt),
  });
}
