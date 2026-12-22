import type { PublicApiHttpResult } from "@/lib/api/http";

/**
 * Health check for uptime monitors (#906).
 *
 * One trivial query with a short time limit. The response says only whether
 * the app can reach its database: no version, host, database name, error text
 * or timings.
 */
export const HEALTH_CHECK_TIMEOUT_MS = 2_000;

export type HealthBody = Readonly<{ status: "ok" | "unavailable" }>;

export type HealthDependencies = Readonly<{
  ping?: () => Promise<unknown>;
  timeoutMs?: number;
}>;

async function defaultPing(): Promise<unknown> {
  const { db } = await import("@/lib/dbClient");
  return db.$queryRaw`SELECT 1`;
}

export async function getHealthResult(
  dependencies: HealthDependencies = {},
): Promise<PublicApiHttpResult & { body: HealthBody }> {
  const ping = dependencies.ping ?? defaultPing;
  const timeoutMs = dependencies.timeoutMs ?? HEALTH_CHECK_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });

  try {
    const outcome = await Promise.race([ping().then(() => "ok" as const), timeout]);
    if (outcome === "ok") return { status: 200, body: { status: "ok" } };
  } catch {
    // Any failure means unavailable; its details are never returned.
  } finally {
    if (timer) clearTimeout(timer);
  }
  return { status: 503, body: { status: "unavailable" } };
}
