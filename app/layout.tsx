import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
import { EARLY_THEME_SCRIPT } from "@/lib/theme/themeChoice";

export const metadata: Metadata = {
  title: "StellarCore — Anchor Intelligence",
  description: "Read-only Stellar anchor, corridor, rate-evidence, and reputation intelligence.",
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
      <body>{children}</body>
    </html>
  );
}