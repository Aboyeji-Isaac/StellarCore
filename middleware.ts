import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { clientIp } from "@/lib/api/rateLimiter";
import {
  buildBrowserSecurityHeaders,
  CSP_HEADER,
  CSP_NONCE_HEADER,
  generateCspNonce,
} from "@/lib/security/browserHeaders";

import {
  countPageRequest,
  isRateLimitedPage,
  tooManyRequestsPage,
} from "@/lib/security/pageRateLimit";

export function middleware(request: NextRequest): NextResponse {
  const isDevelopment = process.env.NODE_ENV === "development";
  const nonce = generateCspNonce();
  const browserHeaders = buildBrowserSecurityHeaders(nonce, isDevelopment);

  if (isRateLimitedPage(request.nextUrl.pathname)) {
    const retryAfterSeconds = countPageRequest(clientIp(request), Date.now());
    if (retryAfterSeconds !== null) {
      return new NextResponse(tooManyRequestsPage(nonce), {
        status: 429,
        headers: {
          ...browserHeaders,
          "Cache-Control": "no-store",
          "Content-Type": "text/html; charset=utf-8",
          "Retry-After": String(retryAfterSeconds),
        },
      });
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(CSP_NONCE_HEADER, nonce);
  requestHeaders.set(CSP_HEADER, browserHeaders[CSP_HEADER]!);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  for (const [key, value] of Object.entries(browserHeaders)) {
    response.headers.set(key, value);
  }

  return response;
}

export const config = {
  runtime: "nodejs",
  matcher: [
    {
      source:
        "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    // The entry above skips prefetches, but only a router prefetch that also
    // sends `rsc` is cheap. Any other request with these headers renders the
    // whole page, so it must not skip the page rate limit.
    {
      source:
        "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico)$).*)",
      missing: [{ type: "header", key: "rsc" }],
    },
    {
      source:
        "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico)$).*)",
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
    // A detail page address that looks like an image is still a page.
    "/(anchors|corridors)/(.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico))",
  ],
};
