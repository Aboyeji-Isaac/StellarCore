import type { PublicApiErrorEnvelope } from "@/types/api/errors";
import type { PublicRatesResponse, RatesApiResult } from "@/types/api/rates";

export const DASHBOARD_RATE_REQUEST_TIMEOUT_MS = 10_000;

const DEFAULT_ERROR_MESSAGE = "Unable to read rates.";
const TIMEOUT_ERROR_MESSAGE = "Rate request timed out.";
const MISMATCH_ERROR_MESSAGE = "Rate response did not match the selected corridor.";

type FetchLike = (input: string, init: { signal: AbortSignal }) => Promise<Response>;

export type DashboardRateLoaderCallbacks = Readonly<{
  onSettled: (corridorSlug: string, result: RatesApiResult) => void;
}>;

export type DashboardRateLoaderOptions = Readonly<{
  callbacks: DashboardRateLoaderCallbacks;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}>;

export type DashboardRateLoader = Readonly<{
  load: (corridorSlug: string) => Promise<void>;
  dispose: () => void;
}>;

function buildErrorResult(
  status: number,
  errorBody: unknown,
  fallbackMessage: string,
): RatesApiResult {
  const parsed = errorBody as Partial<PublicApiErrorEnvelope> | null;
  const message =
    typeof parsed?.error?.message === "string" && parsed.error.message.length > 0
      ? parsed.error.message
      : fallbackMessage;
  const code = parsed?.error?.code;

  if (status === 404 && code === "corridor_not_found") {
    return Object.freeze({
      status: 404,
      body: Object.freeze({ error: Object.freeze({ code: "corridor_not_found", message }) }),
    });
  }

  if (status === 400 && (code === "missing_corridor" || code === "invalid_corridor")) {
    return Object.freeze({
      status: 400,
      body: Object.freeze({ error: Object.freeze({ code, message }) }),
    });
  }

  return Object.freeze({
    status: 500,
    body: Object.freeze({ error: Object.freeze({ code: "internal_error", message }) }),
  });
}

/**
 * Sequences client-side `/api/rates` fetches when switching corridors on the
 * dashboard. Aborts superseded requests and ignores out-of-order or
 * corridor-mismatched payloads so one corridor's rates never appear under another.
 */
export function createDashboardRateLoader(
  options: DashboardRateLoaderOptions,
): DashboardRateLoader {
  const {
    callbacks,
    fetchImpl = (input, init) => fetch(input, init),
    timeoutMs = DASHBOARD_RATE_REQUEST_TIMEOUT_MS,
    setTimer = (callback, ms) => setTimeout(callback, ms),
    clearTimer = (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  } = options;

  let sequence = 0;
  let activeController: AbortController | null = null;
  let disposed = false;

  async function load(corridorSlug: string): Promise<void> {
    if (disposed) return;

    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;
    const requestId = ++sequence;
    const isCurrent = () => !disposed && requestId === sequence;

    let timedOut = false;
    const timer = setTimer(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetchImpl(
        `/api/rates?corridor=${encodeURIComponent(corridorSlug)}`,
        { signal: controller.signal },
      );
      const payload = await response.json().catch(() => null);
      if (!isCurrent()) return;

      if (!response.ok) {
        callbacks.onSettled(
          corridorSlug,
          buildErrorResult(response.status, payload, DEFAULT_ERROR_MESSAGE),
        );
        return;
      }

      const data = payload as PublicRatesResponse | null;
      if (data?.corridor?.slug !== corridorSlug || !Array.isArray(data.observations)) {
        callbacks.onSettled(
          corridorSlug,
          buildErrorResult(500, null, MISMATCH_ERROR_MESSAGE),
        );
        return;
      }

      callbacks.onSettled(
        corridorSlug,
        Object.freeze({ status: 200, body: data }),
      );
    } catch (error) {
      if (!isCurrent()) return;
      if (error instanceof Error && error.name === "AbortError" && !timedOut) {
        return;
      }
      callbacks.onSettled(
        corridorSlug,
        buildErrorResult(
          500,
          null,
          timedOut ? TIMEOUT_ERROR_MESSAGE : DEFAULT_ERROR_MESSAGE,
        ),
      );
    } finally {
      clearTimer(timer);
      if (activeController === controller) {
        activeController = null;
      }
    }
  }

  function dispose() {
    disposed = true;
    activeController?.abort();
    activeController = null;
  }

  return { load, dispose };
}
