/**
 * The single definition of StellarCore's public site address.
 *
 * Sitemap, robots, canonical, and sharing metadata all derive their
 * absolute URLs from here so they can never disagree. Deployments set
 * `NEXT_PUBLIC_SITE_URL` to their public HTTPS origin; the fallback is
 * the production site address.
 */

const FALLBACK_SITE_URL = "https://stellarcore-chi.vercel.app";

export type SiteEnvironment = Readonly<
  Record<string, string | undefined>
>;

export function getPublicSiteUrl(
  env: SiteEnvironment = process.env,
): string {
  const configured = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:") {
        return url.origin;
      }
    } catch {
      // Fall through to the production address rather than publishing a
      // malformed or non-HTTPS address in the sitemap.
    }
  }
  return FALLBACK_SITE_URL;
}

export const PUBLIC_SITE_URL = getPublicSiteUrl();

/**
 * Preview deployments must ask search engines not to index them. The
 * runtime environment identity is `preview` on Vercel preview deploys
 * (via `VERCEL_ENV`) or when explicitly stamped with
 * `STELLARCORE_ENVIRONMENT=preview`.
 */
export function isPreviewDeployment(
  env: SiteEnvironment = process.env,
): boolean {
  return (
    env.STELLARCORE_ENVIRONMENT?.trim() === "preview" ||
    env.VERCEL_ENV?.trim() === "preview"
  );
}
