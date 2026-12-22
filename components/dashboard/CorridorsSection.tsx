
import Link from "next/link";
import {
  getCorridorsApiResult,
  type CorridorsApiDependencies,
} from "@/lib/api/corridors";
import type { CorridorsApiResult } from "@/types/api/corridors";
import {
  SectionEmpty,
  SectionError,
} from "@/components/dashboard/SectionStates";
import {
  readDegradedMetadata,
  StaleEvidenceNotice,
} from "@/components/ui/StaleEvidenceNotice";

export async function CorridorsSection({
  dependencies,
}: {
  dependencies?: CorridorsApiDependencies;
} = {}) {
  const result = await getCorridorsApiResult(dependencies);

  return <CorridorsSectionView result={result} />;
}

/** Pure render of a corridors API result; contract-tested against canonical fixtures. */
export function CorridorsSectionView({
  result,
}: Readonly<{ result: CorridorsApiResult }>) {
  if (result.status !== 200) {
    return <SectionError message={result.body.error.message} />;
  }

  const { corridors, count } = result.body;
  const degraded = readDegradedMetadata(result);

  if (count === 0) {
    const empty = <SectionEmpty message="No corridors are currently persisted." />;
    return degraded ? (
      <div className="space-y-4">
        <StaleEvidenceNotice metadata={degraded} subject="the corridor directory" />
        {empty}
      </div>
    ) : empty;
  }

  const table = (
    <div className="overflow-x-auto rounded-lg border border-[var(--ghost)]" role="region" aria-label="Reviewed corridors table" tabIndex={0}>
      <table className="w-full min-w-[480px] border-collapse text-left text-sm">
        <caption className="sr-only">Reviewed corridors</caption>
        <thead>
          <tr className="border-b border-[var(--ghost)] text-xs uppercase tracking-wide text-[var(--muted)]">
            <th scope="col" className="px-4 py-3 font-medium">Source</th>
            <th scope="col" className="px-4 py-3 font-medium">Destination</th>
            <th scope="col" className="px-4 py-3 text-right font-medium">Anchors</th>
          </tr>
        </thead>

        <tbody>
          {corridors.map((corridor) => (
            <tr
              key={corridor.slug}
              className="border-b border-[var(--ghost)] last:border-0"
            >
              <th scope="row" className="px-4 py-3 text-[var(--white)] font-normal">
                <Link
                  href={`/corridors/${corridor.slug}`}
                  className="underline underline-offset-4 hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                  passHref={false}
                >
                  {corridor.sourceAsset} · {corridor.sourceCountry}
                </Link>
              </th>

              <td className="px-4 py-3 text-[var(--white)]">
                {corridor.destinationAsset} · {corridor.destinationCountry}
              </td>

              <td className="px-4 py-3 text-right text-[var(--muted)]">
                {corridor.anchorCount}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return degraded ? (
    <div className="space-y-4">
      <StaleEvidenceNotice metadata={degraded} subject="the corridor directory" />
      {table}
    </div>
  ) : table;
}
