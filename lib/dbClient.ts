import { PrismaPg } from "@prisma/adapter-pg";
import type { Pool } from "pg";

import { PrismaClient } from "@/app/generated/prisma/client";
export type { PrismaClient };
import { assertDatabaseEnvironmentMatchesRuntime } from "@/lib/config/environmentGuardDb";
import { getRuntimeConfig } from "@/lib/config/runtimeConfig";
import { resolveDatabaseTlsPolicyForEnvironment } from "@/lib/database/tlsPolicyRuntime";
import {
  createHardenedPool,
  evictStalePoolConnections,
  handleConnectionError,
  handlePoolError,
  resolveHardenedPoolOptions,
} from "@/lib/db/poolManager";
import {
  postgresStatementTimeoutOption,
  resolvePublicQueryTimeoutMs,
} from "@/lib/db/publicQueryTimeout";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  pool: Pool | undefined;
  publicReadPrisma: PrismaClient | undefined;
  publicReadPool: Pool | undefined;
  prismaEnvironmentVerified: Promise<void> | undefined;
};

const publicQueryTimeoutMs = resolvePublicQueryTimeoutMs();

export function validateDatabaseUrl(connectionString: string | undefined): string {
  if (!connectionString) {
    throw new Error("DATABASE_URL is not defined");
  }

  let protocol: string;

  try {
    protocol = new URL(connectionString).protocol;
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL");
  }

  if (protocol === "prisma:" || protocol === "prisma+postgres:") {
    throw new Error(
      "DATABASE_URL must use postgres:// or postgresql:// with PrismaPg",
    );
  }

  if (protocol !== "postgres:" && protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use postgres:// or postgresql://");
  }

  return connectionString;
}

function initializeDatabaseInstance(postgresOptions?: string): {
  prisma: PrismaClient;
  pool: Pool;
} {
  const runtimeConfig = getRuntimeConfig();
  const connectionString = validateDatabaseUrl(runtimeConfig.databaseUrl);
  const tls = resolveDatabaseTlsPolicyForEnvironment({
    databaseUrl: connectionString,
    environmentId: runtimeConfig.environment,
    environment: process.env,
  });

  if (!tls.resolution.accepted) {
    const { code, message } = tls.resolution.rejection;
    throw new Error(`Database TLS policy failure (${code}): ${message}`);
  }

  if (tls.emergencyBypassActive) {
    console.warn("[stellarcore:database] emergency TLS verification bypass active");
  }

  const pool = createHardenedPool(
    tls.sanitizedConnectionString,
    postgresOptions === undefined
      ? undefined
      : { max: Math.min(5, resolveHardenedPoolOptions().max) },
    tls.resolution.mode === "DISABLED" ? undefined : tls.resolution.sslConfig,
    postgresOptions,
  );

  const adapter = new PrismaPg(pool, {
    onPoolError: (error) => handlePoolError(pool, error),
    onConnectionError: (error) => handleConnectionError(pool, error),
  });

  const prisma = new PrismaClient({ adapter });

  return { prisma, pool };
}

const activeInstance =
  globalForPrisma.prisma && globalForPrisma.pool
    ? { prisma: globalForPrisma.prisma, pool: globalForPrisma.pool }
    : initializeDatabaseInstance();

export const db: PrismaClient = activeInstance.prisma;

/** Returns the underlying hardened pg.Pool used by PrismaPg. */
export function getDatabasePool(): Pool {
  return activeInstance.pool;
}

/** Proactively evicts currently idle pooled connections after a failover signal. */
export function evictStaleConnections(): number {
  return evictStalePoolConnections(activeInstance.pool);
}

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = activeInstance.prisma;
  globalForPrisma.pool = activeInstance.pool;
}

let publicReadInstance:
  | Readonly<{ prisma: PrismaClient; pool: Pool }>
  | undefined =
  globalForPrisma.publicReadPrisma && globalForPrisma.publicReadPool
    ? {
        prisma: globalForPrisma.publicReadPrisma,
        pool: globalForPrisma.publicReadPool,
      }
    : undefined;

/**
 * Returns a separate read pool whose PostgreSQL sessions enforce a server-side
 * statement timeout. Scheduled writes, exports, and migrations keep using db.
 */
export function getPublicReadDatabase(): PrismaClient {
  publicReadInstance ??= initializeDatabaseInstance(
    postgresStatementTimeoutOption(publicQueryTimeoutMs),
  );

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.publicReadPrisma = publicReadInstance.prisma;
    globalForPrisma.publicReadPool = publicReadInstance.pool;
  }

  return publicReadInstance.prisma;
}

export function getPublicReadDatabasePool(): Pool {
  getPublicReadDatabase();
  return publicReadInstance!.pool;
}

/**
 * Environment isolation verification (#143).
 *
 * Callers MUST await `ensureDatabaseEnvironment()` once before the first
 * evidence read or write. It verifies the durable database_environment stamp
 * against the declared runtime identity and fails closed with a bounded,
 * secret-free error on any mismatch, missing stamp, or missing runtime
 * identity. Verification is cached per process after a successful pass.
 */
export async function ensureDatabaseEnvironment(): Promise<void> {
  const pending = globalForPrisma.prismaEnvironmentVerified;
  if (pending) {
    try {
      await pending;
      return;
    } catch (error) {
      if (globalForPrisma.prismaEnvironmentVerified === pending) {
        globalForPrisma.prismaEnvironmentVerified = undefined;
      }
      throw error;
    }
  }

  const verification = (async () => {
    await assertDatabaseEnvironmentMatchesRuntime(db);
  })();
  globalForPrisma.prismaEnvironmentVerified = verification;
  try {
    await verification;
  } catch (error) {
    if (globalForPrisma.prismaEnvironmentVerified === verification) {
      globalForPrisma.prismaEnvironmentVerified = undefined;
    }
    throw error;
  }
}

/** Test hook: clears the cached verification so guard tests can re-run it. */
export function resetDatabaseEnvironmentForTests(): void {
  globalForPrisma.prismaEnvironmentVerified = undefined;
}
