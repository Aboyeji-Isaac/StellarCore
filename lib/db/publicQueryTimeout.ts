export const DEFAULT_PUBLIC_QUERY_TIMEOUT_MS = 5_000;
const MAX_POSTGRES_TIMEOUT_MS = 2_147_483_647;

export function resolvePublicQueryTimeoutMs(
  value: string | undefined = process.env.DB_PUBLIC_QUERY_TIMEOUT_MS,
): number {
  if (value === undefined) return DEFAULT_PUBLIC_QUERY_TIMEOUT_MS;

  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error("DB_PUBLIC_QUERY_TIMEOUT_MS must be a positive integer in milliseconds");
  }

  const timeoutMs = Number(value);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs > MAX_POSTGRES_TIMEOUT_MS) {
    throw new Error("DB_PUBLIC_QUERY_TIMEOUT_MS exceeds PostgreSQL's supported timeout range");
  }

  return timeoutMs;
}

export function postgresStatementTimeoutOption(timeoutMs: number): string {
  if (
    !Number.isSafeInteger(timeoutMs)
    || timeoutMs <= 0
    || timeoutMs > MAX_POSTGRES_TIMEOUT_MS
  ) {
    throw new RangeError("PostgreSQL statement timeout must be a supported positive integer");
  }

  return `-c statement_timeout=${timeoutMs}`;
}
