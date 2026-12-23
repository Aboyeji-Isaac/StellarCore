import { BackupCheckError } from "@/lib/backup/failure";
import type { LocalPostgresServer } from "@/types/backup";

/**
 * The complete set of accepted hosts. `localhost` is pinned to the IPv4
 * loopback address instead of being resolved, so a hosts file or DNS entry
 * cannot send the restore to another machine.
 */
const LOCAL_HOSTS: ReadonlyMap<string, LocalPostgresServer["host"]> = new Map([
  ["localhost", "127.0.0.1"],
  ["127.0.0.1", "127.0.0.1"],
  ["[::1]", "::1"],
]);

/**
 * Parses the address of the local PostgreSQL server the check may use. There
 * is deliberately no override for the local-only rule. Query parameters are
 * refused because libpq-style options such as `host` can replace the address
 * that was just checked.
 */
export function parseLocalServer(value: string | undefined): LocalPostgresServer {
  if (!value?.trim()) throw new BackupCheckError("SERVER_URL_MISSING");

  let url: URL;
  let user: string;
  let password: string;
  let database: string;
  try {
    url = new URL(value.trim());
    user = decodeURIComponent(url.username);
    password = decodeURIComponent(url.password);
    database = decodeURIComponent(url.pathname.slice(1));
  } catch {
    throw new BackupCheckError("SERVER_URL_INVALID");
  }

  if (
    (url.protocol !== "postgresql:" && url.protocol !== "postgres:") ||
    !url.hostname || !user || url.search || url.hash
  ) {
    throw new BackupCheckError("SERVER_URL_INVALID");
  }

  const host = LOCAL_HOSTS.get(url.hostname.toLowerCase());
  if (!host) throw new BackupCheckError("SERVER_NOT_LOCAL");

  return Object.freeze({
    host,
    port: url.port ? Number(url.port) : 5432,
    user,
    password: password || undefined,
    maintenanceDatabase: database || "postgres",
  });
}
