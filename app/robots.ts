import type { MetadataRoute } from "next";

import { getPublicSiteUrl, isPreviewDeployment } from "@/constants/site";

export default function robots(): MetadataRoute.Robots {
  if (isPreviewDeployment()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }

  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${getPublicSiteUrl()}/sitemap.xml`,
  };
}
