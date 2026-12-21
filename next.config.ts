import type { NextConfig } from "next";

import { API_SECURITY_HEADERS } from "./lib/security/browserHeaders";

const apiSecurityHeaderEntries = Object.entries(API_SECURITY_HEADERS).map(
  ([key, value]) => ({ key, value }),
);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: apiSecurityHeaderEntries,
      },
    ];
  },
};

export default nextConfig;
