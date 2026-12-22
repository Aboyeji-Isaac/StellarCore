
import { publicApiErrorResult } from "@/lib/api/errors";
import { API_SECURITY_HEADERS } from "@/lib/security/browserHeaders";
import type { PublicApiErrorCode } from "@/types/api/errors";

export const PUBLIC_API_EXPOSED_HEADERS = Object.freeze([
  "X-Evidence-State",
  "X-Evidence-Generated-At",
  "X-Evidence-Expires-At",
  "X-Evidence-Source-Time",
  "Warning",
] as const);

export const PUBLIC_API_CORS_HEADERS: Readonly<Record<string, string>> =
  Object.freeze({
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers": PUBLIC_API_EXPOSED_HEADERS.join(", "),
  });

export type PublicApiHttpResult = Readonly<{
  status: number;
  body: unknown;
}>;

export function clientDisconnectedResponse(): Response {
  return new Response(null, {
    status: 499,
    headers: {
      ...PUBLIC_API_CORS_HEADERS,
      "Cache-Control": "no-store",
    },
  });
}

export async function respondUnlessRequestAborted(
  request: Request,
  operation: () => Promise<Response>,
): Promise<Response> {
  if (request.signal.aborted) {
    return clientDisconnectedResponse();
  }

  try {
    const response = await operation();

    return request.signal.aborted
      ? clientDisconnectedResponse()
      : response;
  } catch (error) {
    if (request.signal.aborted) {
      return clientDisconnectedResponse();
    }

    throw error;
  }
}

export function publicApiJsonResponse(
  result: PublicApiHttpResult,
  headers: Readonly<Record<string, string>> = {},
): Response {
  const isError = result.status >= 400;
  const mergedHeaders: Record<string, string> = {};

  for (const [key, value] of Object.entries(headers)) {
    const lowerKey = key.toLowerCase();
    if (isError && lowerKey === "cache-control") {
      continue;
    }
    if (
      lowerKey === "access-control-allow-origin" ||
      lowerKey === "access-control-expose-headers" ||
      lowerKey === "access-control-allow-credentials"
    ) {
      continue;
    }

    mergedHeaders[key] = value;
  }

  Object.assign(mergedHeaders, PUBLIC_API_CORS_HEADERS);

  const hasCacheControl = Object.keys(mergedHeaders).some(
    (key) => key.toLowerCase() === "cache-control",
  );

  if (isError || !hasCacheControl) {
    mergedHeaders["Cache-Control"] = "no-store";
  }

  for (const [key, value] of Object.entries(API_SECURITY_HEADERS)) {
    mergedHeaders[key] = value;
  }

  return Response.json(result.body, {
    status: result.status,
    headers: mergedHeaders,
  });
}

export function readQueryParameter(
  parameters: URLSearchParams,
  name: string,
): string | readonly string[] | null {
  const values = parameters.getAll(name);

  if (values.length === 0) {
    return null;
  }

  if (values.length === 1) {
    return values[0]!;
  }

  return Object.freeze(values);
}

export function publicApiErrorResponse<Code extends PublicApiErrorCode>(
  code: Code,
  message: string,
  headers: Readonly<Record<string, string>> = {},
): Response {
  return publicApiJsonResponse(
    publicApiErrorResult(code, message),
    headers,
  );
}

export function publicApiUnexpectedErrorResponse(
  _error?: unknown,
  message: string = "An unexpected error occurred.",
  headers: Readonly<Record<string, string>> = {},
): Response {
  return publicApiErrorResponse(
    "internal_error",
    message,
    headers,
  );
}
