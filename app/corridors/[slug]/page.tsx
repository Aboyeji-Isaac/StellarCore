import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getCorridorApiResult } from "@/lib/api/corridors";
import { getRatesApiResult } from "@/lib/api/rates";
import { getRateHistoryApiResult } from "@/lib/api/rateHistory";
import { CorridorDetailView, CorridorPageError } from "./CorridorDetailView";
import { publicApiErrorResult } from "@/lib/api/errors";
import type { RatesApiResult } from "@/types/api/rates";
import type { RateHistoryApiResult } from "@/types/api/rateHistory";

type Props = Readonly<{ params: Promise<Readonly<{ slug: string }>> }>;

const getCorridorForRequest = cache((slug: string) => getCorridorApiResult(slug));

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const result = await getCorridorForRequest(slug);
  if (result.status === 200) {
    const { corridor } = result.body;
    return {
      title: `${corridor.sourceAsset} → ${corridor.destinationAsset} — StellarCore`,
      description: `Read-only evidence for the ${corridor.sourceCountry} to ${corridor.destinationCountry} corridor.`,
      alternates: {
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
}

export default async function CorridorPage({ params }: Props) {
  const { slug } = await params;
  const corridorResult = await getCorridorForRequest(slug);
  if (corridorResult.status === 404 || corridorResult.status === 400) notFound();
  if (corridorResult.status !== 200) {
    return <CorridorPageError message={corridorResult.body.error.message} />;
  }

  const { corridor } = corridorResult.body;
  const [ratesRead, historyRead] = await Promise.allSettled([
    getRatesApiResult(slug),
    getRateHistoryApiResult(slug),
  ]);
  const ratesResult: RatesApiResult = ratesRead.status === "fulfilled"
    ? ratesRead.value
    : publicApiErrorResult("internal_error", "Unable to load rate evidence.");
  const historyResult: RateHistoryApiResult = historyRead.status === "fulfilled"
    ? historyRead.value
    : publicApiErrorResult("internal_error", "Unable to load rate history.");

  return (
    <CorridorDetailView
      corridor={corridor}
      ratesResult={ratesResult}
      historyResult={historyResult}
    />
  );
}
