import { getScheduledAnchorSyncResponse } from "@/lib/scheduled/anchorSyncHttp";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  return getScheduledAnchorSyncResponse(request);
}
