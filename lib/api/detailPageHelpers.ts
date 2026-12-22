export type DetailResourceKind = "anchor" | "corridor";

export class DetailRecordLoadError extends Error {
  readonly resource: DetailResourceKind;
  readonly status: number;

  constructor(resource: DetailResourceKind, status: number) {
    super(`Unable to load ${resource} detail.`);
    this.name = "DetailRecordLoadError";
    this.resource = resource;
    this.status = status;
  }
}

/**
 * Resolves the primary detail record for an anchor or corridor page.
 * Returns `null` for 400/404 so the route calls `notFound()`, and throws
 * `DetailRecordLoadError` for 5xx responses so Next.js emits a 500 status
 * and renders the route error boundary.
 */
export async function resolveDetailRecord<TResult extends Readonly<{ status: number }>>(
  resource: DetailResourceKind,
  load: () => Promise<TResult>,
): Promise<Extract<TResult, Readonly<{ status: 200 }>> | null> {
  const result = await load();
  if (result.status === 404 || result.status === 400) {
    return null;
  }
  if (result.status !== 200) {
    throw new DetailRecordLoadError(resource, result.status);
  }
  return result as Extract<TResult, Readonly<{ status: 200 }>>;
}

export async function safeDetailPanel<TResult, TValue>(
  load: () => Promise<TResult>,
  mapResult: (result: TResult) => TValue,
  fallback: TValue,
): Promise<TValue> {
  try {
    return mapResult(await load());
  } catch {
    return fallback;
  }
}
