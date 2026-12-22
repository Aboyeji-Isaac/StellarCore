import type { Metadata } from "next";
import { headers } from "next/headers";
import { ProductFooter } from "@/components/ui/ProductFooter";
import "./globals.css";
import { EARLY_THEME_SCRIPT } from "@/lib/theme/themeChoice";

import { siteSharingMetadata } from "@/lib/seo/sharing";

export const metadata: Metadata = {
  ...siteSharingMetadata(),
  icons: { icon: [{ url: "/favicon.ico", type: "image/svg+xml" }] },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Nonce-based CSP requires request-time rendering so Next.js can read the
  // middleware-provided CSP/x-nonce request headers and nonce framework output.
  const requestHeaders = await headers();
  const nonce = requestHeaders.get("x-nonce") ?? "";

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: EARLY_THEME_SCRIPT,
          }}
        />
      </head>
      <body>
        {children}
        <ProductFooter />
      </body>
    </html>
  );
}