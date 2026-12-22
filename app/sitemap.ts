import type { MetadataRoute } from "next";

import { buildSitemapEntries } from "@/lib/seo/publicPages";

export default function sitemap(): MetadataRoute.Sitemap {
  return buildSitemapEntries().map((entry) => ({ url: entry.url }));
}
