import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Directory Export — StellarCore",
  description: "Export reviewed anchor and corridor directories as CSV.",
};

export default function DirectoryExportLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
