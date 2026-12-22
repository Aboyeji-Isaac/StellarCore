import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { EXPLORE_GROUPS } from "@/lib/navigation/explorePages";

const APP_ROOT = path.join(process.cwd(), "app");

function readSource(relativePath: string): string {
  return readFileSync(path.join(process.cwd(), relativePath), "utf8");
}

function findPageFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    if (statSync(file).isDirectory()) return findPageFiles(file);
    return name === "page.tsx" ? [file] : [];
  });
}

function routeForPageFile(file: string): string {
  const relative = path.relative(APP_ROOT, file).split(path.sep).slice(0, -1);
  return relative.length === 0 ? "/" : `/${relative.join("/")}`;
}

test("Explore lists every public app page and each listed route exists", () => {
  const listed = EXPLORE_GROUPS.flatMap((group) => group.pages);
  const routeCounts = new Map<string, number>();
  for (const page of listed) {
    const route = page.route ?? page.href;
    routeCounts.set(route, (routeCounts.get(route) ?? 0) + 1);
  }

  const discoveredRoutes = findPageFiles(APP_ROOT).map(routeForPageFile).sort();
  const listedRoutes = [...routeCounts.keys()].sort();
  assert.deepEqual(listedRoutes, discoveredRoutes);
  assert.deepEqual([...routeCounts.entries()].filter(([, count]) => count !== 1), []);
  const existingRoutes = new Set(discoveredRoutes);

  for (const page of listed) {
    assert.ok(existingRoutes.has(page.href), `${page.href} is a navigable route`);
    assert.ok(page.title.trim(), `${page.href} has a title`);
    assert.ok(page.description.trim(), `${page.href} has a description`);
  }
});

test("page descriptions avoid unsupported rate, uptime, and transaction claims", () => {
  const descriptions = EXPLORE_GROUPS.flatMap((group) => group.pages).map((page) => page.description.toLowerCase());
  for (const phrase of ["guaranteed rate", "live uptime", "execute a transfer", "transact now"]) {
    assert.equal(descriptions.some((description) => description.includes(phrase)), false, phrase);
  }
});

test("Explore is linked from the shared header and dashboard", () => {
  const header = readSource("components/ui/ProductHeader.tsx");
  assert.match(header, /<Link href="\/explore"[^>]*>\s*Explore\s*<\/Link>/);
  assert.match(readSource("components/landing/LandingPage.tsx"), /<ProductHeader current="home"/);
  assert.match(readSource("app/dashboard/page.tsx"), /href="\/explore"/);
});

test("the shared header is rendered on the previously headerless pages", () => {
  const pages = [
    "app/compare/anchors/page.tsx",
    "app/compare/corridors/page.tsx",
    "app/watchlist/page.tsx",
    "components/monitoring/MonitoringPageView.tsx",
    "app/exports/directory/page.tsx",
    "app/developers/contracts/page.tsx",
  ];
  for (const page of pages) {
    assert.match(readSource(page), /<ProductHeader current="insights"/, `${page} must render the shared header`);
  }
});
