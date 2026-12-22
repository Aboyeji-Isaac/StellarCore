import { getScheduledRefreshResponse } from "@/lib/scheduled/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Must equal REFRESH_MAX_DURATION_SECONDS in lib/scheduled/timeBudget.ts (#904).
// Next.js reads route settings statically, so this has to be a literal.
export const maxDuration = 60;

export async function GET(request: Request): Promise<Response> {
  return getScheduledRefreshResponse(request);
}
