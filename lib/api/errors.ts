import { currentRequestId, generateRequestId } from "@/lib/api/requestContext";
import {
  createStructuredLogger,
  type StructuredLogger,
} from "@/lib/scheduled/structuredLog";
import {
  PUBLIC_API_ERROR_STATUS_BY_CODE,
  type PublicApiErrorCode,
  type PublicApiErrorEnvelope,
  type PublicApiErrorResult,
} from "@/types/api/errors";

export const REQUEST_ID_HEADER = "X-Request-Id";

const SAFE_ERROR_CODE_PATTERN = /^[A-Z0-9_]{1,32}$/;

export { generateRequestId } from "@/lib/api/requestContext";

export function safeErrorDescription(error: unknown): string {
  if (!(error instanceof Error)) {
    return "Non-error failure";
  }

  const safeName = /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(error.name)
    ? error.name
    : "Error";
  const maybeCode = (error as { code?: unknown }).code;
  if (typeof maybeCode === "string" && SAFE_ERROR_CODE_PATTERN.test(maybeCode)) {
    return `${safeName} (${maybeCode})`;
  }

  return safeName;
}

export function publicApiErrorEnvelope<Code extends PublicApiErrorCode>(
  code: Code,
  message: string,
): PublicApiErrorEnvelope<Code> {
  return Object.freeze({ error: Object.freeze({ code, message }) });
}

export function publicApiErrorResult<Code extends PublicApiErrorCode>(
  code: Code,
  message: string,
): PublicApiErrorResult<Code> {
  return Object.freeze({
    status: PUBLIC_API_ERROR_STATUS_BY_CODE[code],
    body: publicApiErrorEnvelope(code, message),
  });
}

export type PublicApiErrorReporter = (
  error: unknown,
  context: Readonly<{
    operation: string;
    code: PublicApiErrorCode;
    requestId?: string;
    route?: string;
  }>,
) => void;

const publicApiLogger = createStructuredLogger("public-api");

export function createPublicApiErrorReporter(
  logger: StructuredLogger = publicApiLogger,
): PublicApiErrorReporter {
  return (error, context) => {
    logger.error("public_api_request_failed", {
      requestId: context.requestId ?? currentRequestId() ?? generateRequestId(),
      operation: context.operation,
      ...(context.route ? { route: context.route } : {}),
      code: context.code,
      description: safeErrorDescription(error),
    });
  };
}

export const consolePublicApiErrorReporter: PublicApiErrorReporter =
  createPublicApiErrorReporter();
