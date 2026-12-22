import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Compare Anchors — StellarCore",
  description: "Read-only side-by-side comparison of two reviewed anchors.",
};

export default function CompareAnchorsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
