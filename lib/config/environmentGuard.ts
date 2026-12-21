export type DatabaseEnvironmentStamp = Readonly<{
  environment: string;
}>;

export type EnvironmentGuardInput = Readonly<{
  runtimeEnvironment?: string;
  databaseEnvironment?: string | null;
  databaseUrl?: string;
}>;

export class SampleDataEnvironmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SampleDataEnvironmentError";
  }
}

export function assertLocalDevelopmentEnvironment(input: EnvironmentGuardInput): void {
  const runtime = input.runtimeEnvironment ?? process.env.NODE_ENV;
  const stamped = input.databaseEnvironment
    ?? process.env.STELLARCORE_DATABASE_ENVIRONMENT
    ?? process.env.DATABASE_ENVIRONMENT;
  const databaseUrl = input.databaseUrl ?? process.env.DATABASE_URL;

  if (runtime !== "development") {
    throw new SampleDataEnvironmentError("Sample data is allowed only in the development runtime.");
  }
  if (stamped !== "development") {
    throw new SampleDataEnvironmentError("The database stamp must be development.");
  }
  if (!databaseUrl || !isLocalPostgresHost(databaseUrl)) {
    throw new SampleDataEnvironmentError("Sample data is allowed only against a local database.");
  }
}

export function isLocalPostgresHost(databaseUrl: string): boolean {
  try {
    const url = new URL(databaseUrl);
    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") return false;
    const host = url.hostname.toLowerCase();
    return host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.endsWith(".localhost") ||
      host === "host.docker.internal";
  } catch {
    return false;
  }
}
