import { Metadata } from "next";
import { getAnchorsApiResult } from "@/lib/api/anchors";
import { MonitoringPageView } from "@/components/monitoring/MonitoringPageView";
import { ProductHeader } from "@/components/ui/ProductHeader";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Monitoring — StellarCore",
  description:
    "Persisted anchor synchronization status. These statuses reflect the last SEP-1 synchronization result, not real-time endpoint health.",
};

export default async function MonitoringPage() {
  const result = await getAnchorsApiResult();
  return (
    <>
      <ProductHeader current="insights" />
      <MonitoringPageView result={result} />
    </>
  );
}
