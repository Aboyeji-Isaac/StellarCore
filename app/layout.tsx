import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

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
            __html: `(function(){try{var key="stellarcore-theme";var stored=null;try{stored=localStorage.getItem(key);}catch(e){stored=null;}var choice=stored==="light"||stored==="dark"||stored==="device"?stored:"device";var root=document.documentElement;if(choice==="light"){root.setAttribute("data-theme","light");}else if(choice==="dark"){root.setAttribute("data-theme","dark");}else{root.removeAttribute("data-theme");}}catch(e){}})();`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}