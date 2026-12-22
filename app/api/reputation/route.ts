import { publicApiJsonResponse, respondUnlessRequestAborted } from "@/lib/api/http";
import { rejectUnknownQueryParameters } from "@/lib/api/queryParameters";
import { getRateLimiter } from "@/lib/api/rateLimiter";
import { getReputationApiResult } from "@/lib/api/reputation";
import { staleEvidenceHeaders } from "@/lib/api/staleEvidence";
import { withRequestId } from "@/lib/api/requestContext";

export const dynamic = "force-dynamic";

async function handleGet(request: Request): Promise<Response> {
  return respondUnlessRequestAborted(request, async () => {
    const decision = await getRateLimiter().check(request, Date.now());
    if (!decision.allowed) return decision.response;

    const rejected = rejectUnknownQueryParameters(
      "reputation",
      new URL(request.url).searchParams,
    );
    if (rejected) return rejected;

    const result = await getReputationApiResult({ signal: request.signal });

    return publicApiJsonResponse(
      result,
      staleEvidenceHeaders("degraded" in result ? result.degraded : undefined),
    );
  });
}

export const GET = withRequestId(handleGet);
