import { publicApiJsonResponse, respondUnlessRequestAborted } from "@/lib/api/http";
import { rejectUnknownQueryParameters } from "@/lib/api/queryParameters";
import { getRateLimiter } from "@/lib/api/rateLimiter";
import { getAnchorReputationApiResult } from "@/lib/api/reputation";
import { staleEvidenceHeaders } from "@/lib/api/staleEvidence";
import { withRequestId } from "@/lib/api/requestContext";

export const dynamic = "force-dynamic";

async function handleGet(
  request: Request,
  context: Readonly<{ params: Promise<Readonly<{ slug: string }>> }>,
): Promise<Response> {
  return respondUnlessRequestAborted(request, async () => {
    const decision = await getRateLimiter().check(request, Date.now());
    if (!decision.allowed) return decision.response;

    const rejected = rejectUnknownQueryParameters(
      "reputationDetail",
      new URL(request.url).searchParams,
    );
    if (rejected) return rejected;

    const { slug } = await context.params;
    const result = await getAnchorReputationApiResult(slug, { signal: request.signal });

    return publicApiJsonResponse(
      result,
      staleEvidenceHeaders("degraded" in result ? result.degraded : undefined),
    );
  });
}

export const GET = withRequestId(handleGet);
