/**
 * Sharing (Open Graph / Twitter) metadata for public pages.
 *
 * Sharing text is deliberately timeless: it never includes a rate, a
 * reputation score, or a status, because link previews are cached by
 * other services and would go out of date. Titles and descriptions
 * describe what a page is, never what it currently shows.
 */

import type { Metadata } from "next";

import {
  getPublicSiteUrl,
  isPreviewDeployment,
  type SiteEnvironment,
} from "@/constants/site";

export const SITE_TITLE = "StellarCore — Anchor Intelligence";
export const SITE_DESCRIPTION =
  "Read-only Stellar anchor, corridor, rate-evidence, and reputation intelligence.";
export const SHARING_IMAGE_PATH = "/og-image.svg";

export type SharingMetadataInput = Readonly<{
  title: string;
  description: string;
  path: string;
}>;

export function sharingMetadata(
  input: SharingMetadataInput,
  env: SiteEnvironment = process.env,
): Metadata {
  const siteUrl = getPublicSiteUrl(env);
  const url = input.path === "/" ? `${siteUrl}/` : `${siteUrl}${input.path}`;
  const preview = isPreviewDeployment(env);

  return {
    metadataBase: new URL(siteUrl),
    title: input.title,
    description: input.description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: "StellarCore",
      title: input.title,
      description: input.description,
      url,
      images: [
        {
          url: SHARING_IMAGE_PATH,
          width: 1200,
          height: 630,
          alt: "StellarCore — Anchor Intelligence",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: input.title,
      description: input.description,
      images: [SHARING_IMAGE_PATH],
    },
    robots: preview
      ? { index: false, follow: false }
      : { index: true, follow: true },
  };
}

export function siteSharingMetadata(
  env: SiteEnvironment = process.env,
): Metadata {
  return sharingMetadata(
    { title: SITE_TITLE, description: SITE_DESCRIPTION, path: "/" },
    env,
  );
}
