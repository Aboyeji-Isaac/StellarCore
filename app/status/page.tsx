import type { Metadata } from "next";
import { loadDataStatus } from "@/lib/status/dataStatus";
import { StatusView } from "./StatusView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Data status — StellarCore",
  description:
    "When StellarCore last recorded rates, reputation evaluations and anchor sync times, with age and overdue state.",
};

export default async function StatusPage() {
  const report = await loadDataStatus();
  return <StatusView report={report} />;
}
