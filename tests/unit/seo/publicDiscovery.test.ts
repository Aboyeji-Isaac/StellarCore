import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { ANCHOR_REGISTRY } from "@/constants/anchors";
import { CORRIDOR_REGISTRY } from "@/constants/corridors";
import {
  getPublicSiteUrl,
  isPreviewDeployment,
} from "@/constants/site";
import {
  buildSitemapEntries,
  EXCLUDED_PUBLIC_PAGES,
  publicPagePaths,
  STATIC_PUBLIC_PAGES,
} from "@/lib/seo/publicPages";
import {
  sharingMetadata,
  siteSharingMetadata,
} from "@/lib/seo/sharing";

const APP_DIR = new URL("../../../app/", import.meta.url).pathname;

function pageRoutes(dir: string, prefix = ""): string[] {
  const routes: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      routes.push(...pageRoutes(join(dir, entry.name), `${prefix}/${entry.name}`));
    } else if (entry.name === "page.tsx") {
      routes.push(prefix === "" ? "/" : prefix);
    }
  }
  return routes;
}

test("every public page is in the sitemap or deliberately excluded", () => {
  const listed = new Set<string>(publicPagePaths());
  const dynamicExpansions = new Set([
    ...ANCHOR_REGISTRY.map(() => "/anchors/[slug]"),
    ...CORRIDOR_REGISTRY.map(() => "/corridors/[slug]"),
  ]);

  for (const route of pageRoutes(APP_DIR)) {
    if (route.includes("[")) {
      assert.ok(
        dynamicExpansions.has(route),
        `${route} must expand from a registry or be excluded`,
      );
      continue;
    }
    assert.ok(
      listed.has(route) || route in EXCLUDED_PUBLIC_PAGES,
      `${route} is a public page missing from the sitemap list; ` +
        "add it to STATIC_PUBLIC_PAGES or EXCLUDED_PUBLIC_PAGES with a reason",
    );
  }

  // The new rate-evidence page (#819) is listed from the start.
  assert.ok(STATIC_PUBLIC_PAGES.includes("/insights/rate-evidence"));
});

test("sitemap lists only existing pages with full HTTPS addresses", () => {
  const entries = buildSitemapEntries({});
  const paths = publicPagePaths();

  assert.equal(entries.length, paths.length);
  assert.equal(new Set(entries.map((entry) => entry.url)).size, entries.length);
  for (const entry of entries) {
    const url = new URL(entry.url);
    assert.equal(url.protocol, "https:");
    assert.ok(paths.includes(url.pathname === "/" ? "/" : url.pathname));
  }
  for (const anchor of ANCHOR_REGISTRY) {
    assert.ok(entries.some((entry) => entry.url.endsWith(`/anchors/${anchor.slug}`)));
  }
  for (const corridor of CORRIDOR_REGISTRY) {
    assert.ok(
      entries.some((entry) => entry.url.endsWith(`/corridors/${corridor.slug}`)),
    );
  }
  assert.deepEqual(
    sitemap().map((entry) => entry.url),
    entries.map((entry) => entry.url),
  );
});

test("the public site address is defined in one place and stays HTTPS", () => {
  // Missing NEXT_PUBLIC_SITE_URL falls back to the live production address,
  // so canonical, sitemap, and robots URLs never name another domain.
  assert.equal(getPublicSiteUrl({}), "https://stellarcore-chi.vercel.app");
  assert.equal(
    getPublicSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://example.com/some/path" }),
    "https://example.com",
  );
  assert.equal(
    getPublicSiteUrl({ NEXT_PUBLIC_SITE_URL: "http://example.com" }),
    "https://stellarcore-chi.vercel.app",
  );
  assert.equal(
    getPublicSiteUrl({ NEXT_PUBLIC_SITE_URL: "not a url" }),
    "https://stellarcore-chi.vercel.app",
  );
});

test("robots links the sitemap and excludes the API", () => {
  const result = robots();
  assert.deepEqual(result.rules, {
    userAgent: "*",
    allow: "/",
    disallow: "/api/",
  });
  assert.equal(result.sitemap, `${getPublicSiteUrl()}/sitemap.xml`);
});

test("preview deployments ask search engines not to index", () => {
  assert.equal(isPreviewDeployment({ VERCEL_ENV: "preview" }), true);
  assert.equal(
    isPreviewDeployment({ STELLARCORE_ENVIRONMENT: "preview" }),
    true,
  );
  assert.equal(isPreviewDeployment({ VERCEL_ENV: "production" }), false);
  assert.equal(isPreviewDeployment({}), false);

  const preview = siteSharingMetadata({ VERCEL_ENV: "preview" });
  assert.deepEqual(preview.robots, { index: false, follow: false });

  const production = siteSharingMetadata({ VERCEL_ENV: "production" });
  assert.deepEqual(production.robots, { index: true, follow: true });
});

test("home sharing details carry title, description, and image", () => {
  const metadata = siteSharingMetadata({});
  assert.equal(metadata.title, "StellarCore — Anchor Intelligence");
  assert.match(String(metadata.description), /anchor, corridor/);
  assert.equal(metadata.openGraph?.title, metadata.title);
  assert.equal(
    (metadata.twitter as { card?: string } | undefined)?.card,
    "summary_large_image",
  );
  const images = metadata.openGraph?.images;
  assert.ok(Array.isArray(images) && images.length === 1);
  assert.ok(existsSync(new URL("../../../public/og-image.svg", import.meta.url)));
});

test("anchor and corridor sharing text never includes rate, score, or status", () => {
  const anchor = sharingMetadata(
    {
      title: "Zeam — StellarCore",
      description: "Read-only anchor detail for Zeam (zeam.money).",
      path: "/anchors/zeam",
    },
    {},
  );
  const corridor = sharingMetadata(
    {
      title: "USDC → BRL — StellarCore",
      description: "Read-only evidence for the US to BR corridor.",
      path: "/corridors/usdc-us-brl-br",
    },
    {},
  );

  for (const metadata of [anchor, corridor]) {
    const text = JSON.stringify(metadata);
    assert.doesNotMatch(text, /\brate\b|\bscore\b|\bstatus\b|\bmedian\b/i);
    assert.equal(metadata.openGraph?.title, metadata.title);
    assert.equal(metadata.twitter?.description, metadata.description);
  }
  assert.equal(
    anchor.alternates?.canonical,
    "https://stellarcore-chi.vercel.app/anchors/zeam",
  );
  assert.equal(
    corridor.alternates?.canonical,
    "https://stellarcore-chi.vercel.app/corridors/usdc-us-brl-br",
  );
});

test("middleware security headers are unchanged by discovery metadata", () => {
  const middleware = readFileSync(
    new URL("../../../middleware.ts", import.meta.url),
    "utf8",
  );
  assert.match(middleware, /buildBrowserSecurityHeaders/);
  assert.match(middleware, /robots\.txt\|sitemap\.xml/);
});
