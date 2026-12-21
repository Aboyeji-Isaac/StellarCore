import {
  getAnchorsApiResult,
  type AnchorsApiDependencies,
} from "@/lib/api/anchors";
import {
  getCorridorsApiResult,
  type CorridorsApiDependencies,
} from "@/lib/api/corridors";
import {
  getRateHistoryApiResult,
  type RateHistoryApiDependencies,
} from "@/lib/api/rateHistory";
import {
  getRatesApiResult,
  type RatesApiDependencies,
} from "@/lib/api/rates";
import {
  publicApiJsonResponse,
  readQueryParameter,
  respondUnlessRequestAborted,
} from "@/lib/api/http";
import { readPaginationQuery } from "@/lib/api/pagination";
import { rejectUnknownQueryParameters } from "@/lib/api/queryParameters";
import { getRateLimiter } from "@/lib/api/rateLimiter";
import { staleEvidenceHeaders } from "@/lib/api/staleEvidence";

export async function handleAnchorsRequest(
  request: Request,
  dependencies: AnchorsApiDependencies = {},
): Promise<Response> {
  const decision = await getRateLimiter().check(request, Date.now());
  if (!decision.allowed) return decision.response;

  const searchParams = new URL(request.url).searchParams;
  const rejected = rejectUnknownQueryParameters("anchors", searchParams);
  if (rejected) return rejected;

  return publicApiJsonResponse(
    await getAnchorsApiResult(
      dependencies,
      readPaginationQuery(searchParams),
    ),
  );
}

export async function handleCorridorsRequest(
  request: Request,
  dependencies: CorridorsApiDependencies = {},
): Promise<Response> {
  const decision = await getRateLimiter().check(request, Date.now());
  if (!decision.allowed) return decision.response;

  const searchParams = new URL(request.url).searchParams;
  const rejected = rejectUnknownQueryParameters("corridors", searchParams);
  if (rejected) return rejected;

  return publicApiJsonResponse(
    await getCorridorsApiResult(
      dependencies,
      readPaginationQuery(searchParams),
    ),
  );
}

export async function handleRatesRequest(
  request: Request,
  dependencies: RatesApiDependencies = {},
): Promise<Response> {
  return respondUnlessRequestAborted(request, async () => {
    const decision = await getRateLimiter().check(request, Date.now());
    if (!decision.allowed) return decision.response;

    const evaluatedAt = dependencies.now?.() ?? new Date();
    const searchParams = new URL(request.url).searchParams;
    const rejected = rejectUnknownQueryParameters("rates", searchParams);
    if (rejected) return rejected;

    if (searchParams.getAll("corridor").length > 1) {
      return Response.json(
        {
          error: {
            code: "invalid_query",
            message: "The query parameters are invalid.",
          },
        },
        {
          status: 400,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    const corridor = readQueryParameter(searchParams, "corridor");
    const result = await getRatesApiResult(corridor, {
      ...dependencies,
      now: () => evaluatedAt,
      signal: request.signal,
    });

    return publicApiJsonResponse(
      result,
      staleEvidenceHeaders(
        "degraded" in result ? result.degraded : undefined,
      ),
    );
  });
}

export async function handleRateHistoryRequest(
  request: Request,
  dependencies: RateHistoryApiDependencies = {},
): Promise<Response> {
  return respondUnlessRequestAborted(request, async () => {
    const decision = await getRateLimiter().check(request, Date.now());
    if (!decision.allowed) return decision.response;

    const evaluatedAt = dependencies.now?.() ?? new Date();
    const searchParams = new URL(request.url).searchParams;
    const rejected = rejectUnknownQueryParameters("rateHistory", searchParams);
    if (rejected) return rejected;

    const corridor = readQueryParameter(searchParams, "corridor");
    const days = readQueryParameter(searchParams, "days");

    const result = await getRateHistoryApiResult(corridor, days, {
      ...dependencies,
      now: () => evaluatedAt,
      signal: request.signal,
    });

    return publicApiJsonResponse(
      result,
      staleEvidenceHeaders(
        "degraded" in result ? result.degraded : undefined,
      ),
    );
  });
}
