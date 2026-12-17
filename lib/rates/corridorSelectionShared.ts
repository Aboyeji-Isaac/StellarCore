export const DEFAULT_RATE_CORRIDOR_SLUG = "usdc-us-brl-br";

const MAX_DISPLAYED_UNKNOWN_SLUG_LENGTH = 64;

export type ReviewedCorridorOption = Readonly<{
  slug: string;
  label: string;
  sourceAsset: string;
  sourceCountry: string;
  destinationAsset: string;
  destinationCountry: string;
}>;

export type CorridorSelection =
  | Readonly<{
      kind: "selected";
      slug: string;
      corridor: ReviewedCorridorOption;
      isDefault: boolean;
    }>
  | Readonly<{
      kind: "unknown";
      requestedSlug: string;
    }>;

function truncateUnknownSlug(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= MAX_DISPLAYED_UNKNOWN_SLUG_LENGTH) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_DISPLAYED_UNKNOWN_SLUG_LENGTH - 1)}…`;
}

/**
 * Resolves the `corridor` query parameter against a provided list of reviewed
 * corridor options. Empty/absent parameters select the starting USDC → BRL
 * corridor; any unrecognized or repeated value returns `kind: "unknown"` so
 * another corridor's rates are never substituted silently.
 */
export function resolveSelectedCorridorFromOptions(
  options: readonly ReviewedCorridorOption[],
  param: string | readonly string[] | null | undefined,
): CorridorSelection {
  if (param === undefined || param === null || param === "") {
    const fallback = options.find((option) => option.slug === DEFAULT_RATE_CORRIDOR_SLUG);
    if (!fallback) {
      throw new Error(`Missing default corridor "${DEFAULT_RATE_CORRIDOR_SLUG}" in reviewed options.`);
    }
    return Object.freeze({
      kind: "selected",
      slug: fallback.slug,
      corridor: fallback,
      isDefault: true,
    });
  }

  if (Array.isArray(param)) {
    const first = typeof param[0] === "string" ? param[0] : "";
    return Object.freeze({
      kind: "unknown",
      requestedSlug: truncateUnknownSlug(first),
    });
  }

  const candidate = typeof param === "string" ? param : "";
  const option = options.find((entry) => entry.slug === candidate);
  if (!option) {
    return Object.freeze({
      kind: "unknown",
      requestedSlug: truncateUnknownSlug(candidate),
    });
  }

  return Object.freeze({
    kind: "selected",
    slug: option.slug,
    corridor: option,
    isDefault: option.slug === DEFAULT_RATE_CORRIDOR_SLUG,
  });
}

export function readCorridorParamFromSearch(
  search: string,
): string | readonly string[] | undefined {
  const params = new URLSearchParams(search);
  const values = params.getAll("corridor");
  if (values.length === 0) return undefined;
  return values.length === 1 ? values[0] : values;
}

export function buildDashboardCorridorUrl(
  corridorSlug: string,
  currentSearch: string = "",
): string {
  const params = new URLSearchParams(currentSearch);
  params.set("corridor", corridorSlug);
  return `/dashboard?${params.toString()}`;
}

export function isReviewedCorridorEmptyResult(
  status: number,
  errorCode: string | undefined,
): boolean {
  return status === 404 && errorCode === "corridor_not_found";
}
