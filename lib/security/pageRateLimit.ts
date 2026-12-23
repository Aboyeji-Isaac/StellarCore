import { createRequestCounter } from "@/lib/api/rateLimiter";

/**
 * Requests one client may make each minute to pages that read the database.
 * Two a second leaves room for quick refreshes and in-site navigation.
 */
export const PAGE_RATE_LIMIT = 120;
export const PAGE_RATE_LIMIT_WINDOW_MS = 60_000;

/**
 * Sections whose pages read the database when requested. A page that sets
 * `dynamic = "force-dynamic"` outside them fails the page rate limit test.
 */
const LIMITED_SECTIONS: ReadonlySet<string> = new Set([
  "anchors",
  "corridors",
  "dashboard",
  "insights",
  "monitoring",
  "status",
]);

/** `/corridors/<slug>/feed.xml` is already counted by the public API limit. */
const CORRIDOR_FEED = /^\/corridors\/[^/]+\/feed\.xml\/?$/;

export function isRateLimitedPage(pathname: string): boolean {
  let path = pathname;
  try {
    // The router matches decoded addresses, so `/%64ashboard` is the dashboard.
    path = decodeURIComponent(pathname);
  } catch {
    // Malformed encoding: fall back to the address as sent.
  }
  if (CORRIDOR_FEED.test(path)) return false;
  return LIMITED_SECTIONS.has(path.split("/").find(Boolean) ?? "");
}

/** Counted per server instance, separately from the public API limit. */
export const countPageRequest = createRequestCounter(
  PAGE_RATE_LIMIT,
  PAGE_RATE_LIMIT_WINDOW_MS,
);

/** A self-contained page: rendering a React page here would cost what the limit saves. */
export function tooManyRequestsPage(nonce: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Too many requests — StellarCore</title>
<style nonce="${nonce}">
:root { color-scheme: dark; }
body { margin: 0; padding: 4rem 1.5rem; background: #080808; color: #f3f3ec; font-family: Arial, Helvetica, sans-serif; line-height: 1.6; }
main { max-width: 40rem; margin: 0 auto; }
h1 { font-family: Georgia, "Times New Roman", serif; font-weight: 400; }
a { color: #41f5c5; }
</style>
</head>
<body>
<main>
<h1>Too many requests</h1>
<p>This page was loaded too often in a short time. Wait a minute, then reload it.</p>
<p><a href="/">Go to the home page</a></p>
</main>
</body>
</html>
`;
}
