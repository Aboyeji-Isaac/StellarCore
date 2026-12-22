import { handleRateHistoryRequest } from "@/lib/api/requestHandlers";
import { withRequestId } from "@/lib/api/requestContext";

export const dynamic = "force-dynamic";

async function handleGet(request: Request): Promise<Response> {
  return handleRateHistoryRequest(request);
}

export const GET = withRequestId(handleGet);
