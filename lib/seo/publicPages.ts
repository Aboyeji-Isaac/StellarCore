/**
 * The public pages StellarCore lists for search engines.
 *
 * `STATIC_PUBLIC_PAGES` is the reviewed list of static App Router pages
 * in the sitemap. A unit test enumerates every `app/**\/page.tsx` and
 * fails when a page is neither listed here (or expanded from the anchor
 * / corridor registries below) nor deliberately excluded in
 * `EXCLUDED_PUBLIC_PAGES` with a reason, so a new public page can never
 * silently miss the sitemap.
 *
 * The sitemap is built only from this list and the checked-in anchor
 * and corridor registries; it needs no database access.
 */

import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import { getPublicSiteUrl, type SiteEnvironment } from "@/constants/site";

export const STATIC_PUBLIC_PAGES = Object.freeze([
  "/",
  "/about",
  "/compare/anchors",
  "/compare/corridors",
  "/dashboard",
  "/developers/contracts",
  "/developers/explorer",
  "/explore",
  "/exports/directory",
  "/insights/anchor-asset-pairs",
  "/insights/anchor-corridor-matrix",
  "/insights/anchor-sync-status-groups",
  "/insights/corridor-evidence-coverage",
  "/insights/current-freshness-breakdown",
  "/insights/daily-snapshot-inventory",
  "/insights/historical-amount-pairs",
  "/insights/historical-fee-records",
  "/insights/historical-source-counts",
  "/insights/history-capture-offsets",
  "/insights/median-evidence-summary",
  "/insights/median-exclusions",
  "/insights/median-extrema",
  "/insights/observed-rate-range",
  "/insights/rate-changes",
  "/insights/rate-evidence",
  "/insights/rate-history-coverage",
  "/insights/rate-history-table",
  "/insights/rate-observation-breakdown",
  "/insights/rate-source-coverage",
  "/insights/reputation-metric-availability",
  "/insights/reputation-readiness",
  "/insights/reputation-state-distribution",
  "/insights/response-consistency",
  "/insights/reverse-corridor-lookup",
  "/insights/reviewed-corridor-membership-counts",
  "/insights/reviewed-geography",
  "/insights/sep-capability-matrix",
  "/insights/settlement-percentile-inspector",
  "/insights/snapshot-source-overlap",
  "/learn/evidence-states",
  "/learn/reputation-methodology",
  "/learn/stellar-seps",
  "/monitoring",
  "/status",
  "/watchlist",
] as const);

/**
 * Public routes deliberately left out of the sitemap, each with the
 * reason. Dynamic detail routes are expanded from the registries in
 * `publicPagePaths` instead of being listed here.
 */
export const EXCLUDED_PUBLIC_PAGES: Readonly<
  Record<string, string>
> = Object.freeze({});

/** Every sitemap path: static pages plus one entry per reviewed anchor and corridor. */
export function publicPagePaths(): readonly string[] {
  return Object.freeze([
    ...STATIC_PUBLIC_PAGES,
    ...ANCHOR_REGISTRY.map((anchor) => `/anchors/${anchor.slug}`),
    ...CORRIDOR_REGISTRY.map((corridor) => `/corridors/${corridor.slug}`),
  ]);
}

export type SitemapEntry = Readonly<{ url: string }>;

export function buildSitemapEntries(
  env: SiteEnvironment = process.env,
): readonly SitemapEntry[] {
  const siteUrl = getPublicSiteUrl(env);
  return Object.freeze(
    publicPagePaths().map((path) =>
      Object.freeze({ url: path === "/" ? `${siteUrl}/` : `${siteUrl}${path}` }),
    ),
  );
}
