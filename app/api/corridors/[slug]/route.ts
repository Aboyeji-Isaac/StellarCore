import { getCorridorApiResult } from "@/lib/api/corridors";
import { publicApiJsonResponse } from "@/lib/api/http";
import { rejectUnknownQueryParameters } from "@/lib/api/queryParameters";
import { getRateLimiter } from "@/lib/api/rateLimiter";

export const dynamic = "force-dynamic";

export async function GET(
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
  return publicApiJsonResponse(await getCorridorApiResult(slug));
}
