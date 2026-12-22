/**
 * Shared address and validation logic for the compare pages (#802).
 *
 * The choices live in the `a` and `b` query parameters so a comparison can be
 * refreshed, shared and moved through with Back and Forward. Values are only
 * ever checked against the reviewed list; an unknown value is reported, never
 * displayed as a real anchor or corridor.
 */

export type CompareQuery = Readonly<{ a: string; b: string }>;

export const EMPTY_COMPARE_QUERY: CompareQuery = Object.freeze({ a: "", b: "" });

export function parseCompareQuery(search: string): CompareQuery {
  const params = new URLSearchParams(search);
  return Object.freeze({
    a: params.get("a")?.trim() ?? "",
    b: params.get("b")?.trim() ?? "",
  });
}

export function buildCompareUrl(pathname: string, a: string, b: string): string {
  const params = new URLSearchParams();
  if (a) params.set("a", a);
  if (b) params.set("b", b);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** The comparison to show for a query: both values present, otherwise none. */
export function comparisonFromQuery(query: CompareQuery): CompareQuery | null {
  return query.a && query.b ? query : null;
}

export type ComparisonState =
  | Readonly<{ kind: "none" }>
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "list_failed" }>
  | Readonly<{ kind: "same_item" }>
  | Readonly<{ kind: "unknown"; slugs: readonly string[] }>
  | Readonly<{ kind: "ready" }>;

export function classifyComparison(
  comparison: CompareQuery | null,
  list: Readonly<{ loading: boolean; failed: boolean; slugs: readonly string[] }>,
): ComparisonState {
  if (comparison === null) return { kind: "none" };
  if (comparison.a === comparison.b) return { kind: "same_item" };
  // A list that failed or is still loading is never reported as an unknown item.
  if (list.failed) return { kind: "list_failed" };
  if (list.loading) return { kind: "loading" };
  const unknown = [comparison.a, comparison.b].filter((slug) => !list.slugs.includes(slug));
  return unknown.length ? { kind: "unknown", slugs: unknown } : { kind: "ready" };
}

export type CopyResult = "success" | "error";

/** Copies the link, reporting failure when the clipboard is missing or blocked. */
export async function copyCompareLink(
  url: string,
  clipboard: Pick<Clipboard, "writeText"> | undefined,
): Promise<CopyResult> {
  if (!url || !clipboard?.writeText) return "error";
  try {
    await clipboard.writeText(url);
    return "success";
  } catch {
    return "error";
  }
}
