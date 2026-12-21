import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Watchlist — StellarCore",
  description: "Save and review anchors and corridors you want to track.",
};

export default function WatchlistLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
