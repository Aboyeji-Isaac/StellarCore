import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getCorridorApiResult } from "@/lib/api/corridors";
import { resolveDetailRecord, safeDetailPanel } from "@/lib/api/detailPageHelpers";
import { getRatesApiResult } from "@/lib/api/rates";
import { getRateHistoryApiResult } from "@/lib/api/rateHistory";
import type { RatesApiResult } from "@/types/api/rates";
import type { RateHistoryApiResult } from "@/types/api/rateHistory";
import { sharingMetadata } from "@/lib/seo/sharing";
import { CorridorDetailView } from "./CorridorDetailView";
import { readDegradedMetadata } from "@/components/ui/StaleEvidenceNotice";

type Props = Readonly<{ params: Promise<Readonly<{ slug: string }>> }>;

const getCorridorForRequest = cache((slug: string) => getCorridorApiResult(slug));

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  try {
    const result = await getCorridorForRequest(slug);
    if (result.status === 200) {
      const { corridor } = result.body;
      const metadata = sharingMetadata({
        title: `${corridor.sourceAsset} → ${corridor.destinationAsset} — StellarCore`,
        description: `Read-only evidence for the ${corridor.sourceCountry} to ${corridor.destinationCountry} corridor.`,
        path: `/corridors/${slug}`,
      });
      return {
        ...metadata,
        alternates: {
          ...metadata.alternates,
          types: {
            "application/atom+xml": `/corridors/${slug}/feed.xml`,
          },
        },
      };
    }
    if (result.status === 400 || result.status === 404) {
      return { title: "Corridor not found — StellarCore" };
    }
    return { title: "Corridor unavailable — StellarCore" };
  } catch {
    return { title: "Corridor unavailable — StellarCore" };
  }
}

export default async function CorridorPage({ params }: Props) {
  const { slug } = await params;
  const corridorResult = await resolveDetailRecord("corridor", () => getCorridorForRequest(slug));
  if (!corridorResult) notFound();

  const { corridor } = corridorResult.body;
  const ratesFallback: RatesApiResult = {
    status: 500,
    body: { error: { code: "internal_error", message: "Unable to read rates." } },
  };
  const historyFallback: RateHistoryApiResult = {
    status: 500,
    body: { error: { code: "internal_error", message: "Unable to read rate history." } },
  };

  const [ratesResult, historyResult] = await Promise.all([
    safeDetailPanel(() => getRatesApiResult(slug), (result) => result, ratesFallback),
    safeDetailPanel(() => getRateHistoryApiResult(slug), (result) => result, historyFallback),
  ]);

  return (
    <CorridorDetailView
      corridor={corridor}
      degraded={readDegradedMetadata(corridorResult) ?? undefined}
      ratesResult={ratesResult}
      historyResult={historyResult}
    />
  );
}
