import { AnchorStatus } from "@/app/generated/prisma/enums";
import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { recordAnchorCheck } from "@/lib/stellar/anchorCheckRepository";
import {
  discoverAnchor as discoverRegistryAnchor,
  Sep1DiscoveryError,
  type Sep1ErrorCode,
} from "@/lib/stellar/sep1";
import { toPublishedDetails } from "@/lib/stellar/anchorPublishedDetails";
import { saveAnchorTransferSettings } from "@/lib/stellar/anchorTransferSettings";
import { readSep24Info, type Sep24InfoReadResult } from "@/lib/stellar/sep24Info";
import { EXPECTED_PUBLIC_NETWORK_PASSPHRASE } from "@/types/anchor";
import type {
  AnchorRegistryEntry,
  DiscoveredAnchor,
} from "@/types/anchor";
import type { AnchorCheckWriteInput } from "@/types/anchorCheck";

export type PersistedAnchor = Readonly<{
  slug: string;
  name: string;
  homeDomain: string;
  tomlUrl: string;
  seps: readonly number[];
  isTransferCapable: boolean;
  status: AnchorStatus;
}>;

export type AnchorSyncFailureCode =
  | Sep1ErrorCode
  | "PERSISTENCE_FAILURE"
  | "STALE_WRITE_REJECTED"
  | "UNEXPECTED_ERROR"
  | "UNEXPECTED_NETWORK";

export type AnchorSyncFailure = Readonly<{
  slug: string;
  phase: "DISCOVERY" | "PERSISTENCE";
  code: AnchorSyncFailureCode;
  statusUpdate: "MARKED_DOWN" | "NOT_FOUND" | "FAILED" | "STALE" | "NOT_ATTEMPTED";
}>;

export type AnchorSyncResult = Readonly<{
  totalAttempted: number;
  succeeded: number;
  failed: number;
  successfulSlugs: readonly string[];
  failures: readonly AnchorSyncFailure[];
}>;

export type AnchorSyncDependencies = Readonly<{
  discover: (entry: AnchorRegistryEntry) => Promise<DiscoveredAnchor>;
  allocateOrder: () => Promise<bigint>;
  persist: (anchor: DiscoveredAnchor, order: bigint) => Promise<PersistedAnchor | null>;
  markDown: (slug: string, order: bigint) => Promise<"MARKED_DOWN" | "NOT_FOUND" | "STALE">;
  recordCheck?: (record: AnchorCheckWriteInput) => Promise<void>;
  /** Reads a published SEP-24 /info file (#905). Omitted: not read. */
  readTransferSettings?: (transferServer: string) => Promise<Sep24InfoReadResult | null>;
  saveTransferSettings?: (slug: string, result: Sep24InfoReadResult, attemptedAt: Date) => Promise<void>;
  now?: () => Date;
  nowMs?: () => number;
}>;

const ANCHOR_SELECT = {
  slug: true,
  name: true,
  homeDomain: true,
  tomlUrl: true,
  seps: true,
  isTransferCapable: true,
  status: true,
} as const;

export async function persistDiscoveredAnchor(
  anchor: DiscoveredAnchor,
  order: bigint,
): Promise<PersistedAnchor | null> {
  const { db } = await import("@/lib/dbClient");
  const publishedDetails = JSON.stringify(toPublishedDetails(anchor));
  const affected = await db.$executeRaw`
    INSERT INTO anchors (slug, name, home_domain, toml_url, seps, is_transfer_capable, status, last_sync_order, published_details, published_details_recorded_at)
    VALUES (${anchor.slug}, ${anchor.name}, ${anchor.homeDomain}, ${anchor.tomlUrl}, ${[...anchor.seps]}, ${anchor.isTransferCapable}, 'LIVE'::anchor_status, ${order}, ${publishedDetails}::jsonb, CURRENT_TIMESTAMP)
    ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, home_domain = EXCLUDED.home_domain,
      toml_url = EXCLUDED.toml_url, seps = EXCLUDED.seps, is_transfer_capable = EXCLUDED.is_transfer_capable,
      status = EXCLUDED.status, last_sync_order = EXCLUDED.last_sync_order,
      published_details = EXCLUDED.published_details, published_details_recorded_at = EXCLUDED.published_details_recorded_at,
      updated_at = CURRENT_TIMESTAMP
    WHERE anchors.last_sync_order < EXCLUDED.last_sync_order
  `;
  if (affected === 0) return null;
  const persisted = await db.anchor.findUniqueOrThrow({ where: { slug: anchor.slug }, select: ANCHOR_SELECT });
  return freezePersistedAnchor(persisted);
}

export async function allocateAnchorSyncOrder(): Promise<bigint> {
  const { db } = await import("@/lib/dbClient");
  const rows = await db.$queryRaw<[{ order: bigint }]>`SELECT nextval('anchor_sync_order_seq') AS order`;
  return rows[0]!.order;
}

export async function markAnchorDownIfExists(slug: string, order: bigint): Promise<"MARKED_DOWN" | "NOT_FOUND" | "STALE"> {
  const { db } = await import("@/lib/dbClient");
  const result = await db.anchor.updateMany({
    where: { slug, lastSyncOrder: { lt: order } },
    data: { status: AnchorStatus.DOWN, lastSyncOrder: order },
  });

  if (result.count > 0) return "MARKED_DOWN";
  return await db.anchor.findUnique({ where: { slug }, select: { slug: true } }) ? "STALE" : "NOT_FOUND";
}

export async function syncAnchorRegistry(
  entries: readonly AnchorRegistryEntry[] = ANCHOR_REGISTRY,
  dependencies: AnchorSyncDependencies = DEFAULT_SYNC_DEPENDENCIES,
): Promise<AnchorSyncResult> {
  const order = await dependencies.allocateOrder();
  const now = dependencies.now ?? (() => new Date());
  const nowMs = dependencies.nowMs ?? (() => performance.now());
  const successfulSlugs: string[] = [];
  const failures: AnchorSyncFailure[] = [];

  for (const entry of entries) {
    const checkedAt = now();
    const startedAtMs = nowMs();
    let discovered: DiscoveredAnchor;

    try {
      discovered = await dependencies.discover(entry);
    } catch (error) {
      const durationMs = elapsedMs(startedAtMs, nowMs());
      const code = classifyDiscoveryFailure(error);
      const isBlockedByPolicy = code === "EGRESS_POLICY";
      await safelyRecordCheck(dependencies.recordCheck, {
        anchorSlug: entry.slug,
        checkedAt,
        outcome: isBlockedByPolicy ? "NOT_ATTEMPTED" : "FAILED",
        failureCode: code,
        durationMs,
      });
      failures.push(
        Object.freeze({
          slug: entry.slug,
          phase: "DISCOVERY",
          code,
          statusUpdate: isBlockedByPolicy
            ? "NOT_ATTEMPTED"
            : await safelyMarkDown(entry.slug, order, dependencies.markDown),
        }),
      );
      continue;
    }

    const durationMs = elapsedMs(startedAtMs, nowMs());
    const network = typeof discovered.networkPassphrase === "string"
      ? discovered.networkPassphrase.trim()
      : "";
    if (network !== EXPECTED_PUBLIC_NETWORK_PASSPHRASE) {
      // A test-network (or unknown) stellar.toml is refused before anything
      // is saved, and recorded in the check history like any failed sync.
      await safelyRecordCheck(dependencies.recordCheck, {
        anchorSlug: entry.slug,
        checkedAt,
        outcome: "FAILED",
        failureCode: "UNEXPECTED_NETWORK",
        durationMs,
      });
      failures.push(
        Object.freeze({
          slug: entry.slug,
          phase: "DISCOVERY",
          code: "UNEXPECTED_NETWORK",
          statusUpdate: await safelyMarkDown(entry.slug, order, dependencies.markDown),
        }),
      );
      continue;
    }
    if (discovered.networkPassphrase !== network) {
      discovered = Object.freeze({ ...discovered, networkPassphrase: network });
    }

    try {
      const persisted = await dependencies.persist(discovered, order);
      if (persisted) {
        successfulSlugs.push(entry.slug);
        await safelyRecordTransferSettings(dependencies, discovered, now);
      }
      else failures.push(Object.freeze({ slug: entry.slug, phase: "PERSISTENCE", code: "STALE_WRITE_REJECTED", statusUpdate: "NOT_ATTEMPTED" }));
    } catch {
      failures.push(
        Object.freeze({
          slug: entry.slug,
          phase: "PERSISTENCE",
          code: "PERSISTENCE_FAILURE",
          statusUpdate: "NOT_ATTEMPTED",
        }),
      );
    }

    await safelyRecordCheck(dependencies.recordCheck, {
      anchorSlug: entry.slug,
      checkedAt,
      outcome: "SUCCEEDED",
      failureCode: null,
      durationMs,
    });
  }

  return Object.freeze({
    totalAttempted: entries.length,
    succeeded: successfulSlugs.length,
    failed: failures.length,
    successfulSlugs: Object.freeze(successfulSlugs),
    failures: Object.freeze(failures),
  });
}

const DEFAULT_SYNC_DEPENDENCIES = Object.freeze({
  discover: discoverRegistryAnchor,
  allocateOrder: allocateAnchorSyncOrder,
  persist: persistDiscoveredAnchor,
  markDown: markAnchorDownIfExists,
  recordCheck: recordAnchorCheck,
  readTransferSettings: (server: string) => readSep24Info(server),
  saveTransferSettings: saveAnchorTransferSettings,
  now: () => new Date(),
  nowMs: () => performance.now(),
}) satisfies AnchorSyncDependencies;

function elapsedMs(startedAtMs: number, endedAtMs: number): number {
  const delta = endedAtMs - startedAtMs;
  if (!Number.isFinite(delta) || delta <= 0) return 0;
  return Math.round(delta);
}

async function safelyRecordCheck(
  recordCheck: AnchorSyncDependencies["recordCheck"],
  input: AnchorCheckWriteInput,
): Promise<void> {
  if (!recordCheck) return;
  try {
    await recordCheck(Object.freeze(input));
  } catch {
    // Failing to persist a check history row must never stop or alter anchor sync.
  }
}

function classifyDiscoveryFailure(error: unknown): AnchorSyncFailureCode {
  return error instanceof Sep1DiscoveryError ? error.code : "UNEXPECTED_ERROR";
}

async function safelyMarkDown(
  slug: string,
  order: bigint,
  markDown: AnchorSyncDependencies["markDown"],
): Promise<AnchorSyncFailure["statusUpdate"]> {
  try {
    return await markDown(slug, order);
  } catch {
    return "FAILED";
  }
}

function freezePersistedAnchor(anchor: {
  slug: string;
  name: string;
  homeDomain: string;
  tomlUrl: string;
  seps: number[];
  isTransferCapable: boolean;
  status: AnchorStatus;
}): PersistedAnchor {
  return Object.freeze({
    ...anchor,
    seps: Object.freeze([...anchor.seps]),
  });
}

/**
 * Reads and saves the anchor's published SEP-24 settings after a successful
 * sync. Never throws: a failure here does not change the anchor's sync result.
 */
async function safelyRecordTransferSettings(
  dependencies: AnchorSyncDependencies,
  anchor: DiscoveredAnchor,
  now: () => Date,
): Promise<void> {
  const { readTransferSettings, saveTransferSettings } = dependencies;
  if (!readTransferSettings || !saveTransferSettings) return;
  try {
    const server = anchor.endpoints?.transferServerSep24;
    if (!server) return;
    const result = await readTransferSettings(server);
    if (result) await saveTransferSettings(anchor.slug, result, now());
  } catch {
    // Recording published settings is best effort; sync results are unaffected.
  }
}
