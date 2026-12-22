import { getCorridorApiResult } from "@/lib/api/corridors";
import { publicApiJsonResponse } from "@/lib/api/http";
import { rejectUnknownQueryParameters } from "@/lib/api/queryParameters";
import { getRateLimiter } from "@/lib/api/rateLimiter";
import { withRequestId } from "@/lib/api/requestContext";
import { staleEvidenceHeaders } from "@/lib/api/staleEvidence";

export const dynamic = "force-dynamic";

async function handleGet(
  request: Request,
  context: Readonly<{ params: Promise<{ slug: string }> }>,
): Promise<Response> {
  const decision = await getRateLimiter().check(request, Date.now());
  if (!decision.allowed) return decision.response;

  const rejected = rejectUnknownQueryParameters(
    "corridorDetail",
    new URL(request.url).searchParams,
  );
  if (rejected) return rejected;

  const { slug } = await context.params;
  const result = await getCorridorApiResult(slug);
  return publicApiJsonResponse(
    result,
    staleEvidenceHeaders("degraded" in result ? result.degraded : undefined),
  );
}

export const GET = withRequestId(handleGet);
