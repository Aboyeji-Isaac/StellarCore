import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Public API v1 Contract Fixtures — StellarCore",
  description: "Read-only public API v1 contract fixtures for developers.",
};

export default function ContractsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
