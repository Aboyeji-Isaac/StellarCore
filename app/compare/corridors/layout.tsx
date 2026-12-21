import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Compare Corridors — StellarCore",
  description: "Read-only side-by-side comparison of two reviewed corridors.",
};

export default function CompareCorridorsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
