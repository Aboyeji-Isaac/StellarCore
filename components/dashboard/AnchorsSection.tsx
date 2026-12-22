
import Link from "next/link";
import { getAnchorsApiResult, type AnchorsApiDependencies } from "@/lib/api/anchors";
import { advertisedCapabilities } from "@/lib/stellar/advertisedCapabilities";
import { anchorStatusPresentation } from "@/lib/stellar/anchors";
import type { AnchorsApiResult } from "@/types/api/anchors";
import { SEPS } from "@/constants/seps";
import { Badge } from "@/components/dashboard/Badge";
import { EvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import { SectionEmpty, SectionError } from "@/components/dashboard/SectionStates";
import {
  readDegradedMetadata,
  StaleEvidenceNotice,
} from "@/components/ui/StaleEvidenceNotice";


export async function AnchorsSection({
  dependencies,
}: {
  dependencies?: AnchorsApiDependencies;
} = {}) {
  const result = await getAnchorsApiResult(dependencies);

  return <AnchorsSectionView result={result} />;
}

/** Pure render of an anchors API result; contract-tested against canonical fixtures. */
export function AnchorsSectionView({
  result,
}: Readonly<{ result: AnchorsApiResult }>) {
  if (result.status !== 200) {
    return <SectionError message={result.body.error.message} />;
  }

  const { anchors, count } = result.body;
  const degraded = readDegradedMetadata(result);

  if (count === 0) {
    const empty = <SectionEmpty message="No anchors are currently persisted." />;
    return degraded ? (
      <div className="space-y-4">
        <StaleEvidenceNotice metadata={degraded} subject="the anchor directory" />
        {empty}
      </div>
    ) : empty;
  }

  const cards = (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {anchors.map((anchor) => {
        const capabilities = advertisedCapabilities(anchor.seps);
        const hasSep38 = capabilities.some(({ sep }) => sep === SEPS.SEP_38);
        const syncStatus = anchorStatusPresentation(anchor.status);

        return (
          <article
            key={anchor.slug}
            className="rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  className="text-lg text-[var(--white)] display-font"
                >
                  <Link
                    href={`/anchors/${anchor.slug}`}
                    className="underline underline-offset-4 hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
                    passHref={false}
                  >
                    {anchor.name}
                  </Link>
                </h3>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {anchor.homeDomain}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-[var(--muted)]">
                  {anchor.slug}
                </p>
              </div>
              <Badge tone={syncStatus.tone} label={syncStatus.label} />
            </div>

            <dl className="mt-4 flex items-center justify-between border-t border-[var(--ghost)] pt-3 text-xs">
              <div>
                <dt className="uppercase tracking-wide text-[var(--muted)]">
                  Advertised SEPs
                </dt>
                <dd className="mt-1 text-[var(--white)]">
                  {anchor.seps.length > 0 ? anchor.seps.join(", ") : "—"}
                </dd>
              </div>
              <div className="text-right">
                <dt className="uppercase tracking-wide text-[var(--muted)]">
                  Corridors
                </dt>
                <dd className="mt-1 text-[var(--white)]">
                  {anchor.corridorCount}
                </dd>
              </div>
            </dl>

            <div className="mt-4 border-t border-[var(--ghost)] pt-3">
              <dl className="text-xs">
                <dt className="uppercase tracking-wide text-[var(--muted)]">
                  Last recorded sync
                </dt>
                <dd className="mt-1 text-[var(--white)]">
                  <EvidenceTimestamp value={anchor.lastSyncedAt} />
                </dd>
              </dl>
            </div>

            <div className="mt-4 border-t border-[var(--ghost)] pt-3 text-xs">
              <Badge
                tone="neutral"
                label={
                  anchor.isTransferCapable
                    ? "Transfer interface advertised"
                    : "No transfer interface advertised"
                }
              />

              {capabilities.length > 0 ? (
                <ul className="mt-3 space-y-1.5 text-[var(--muted)]">
                  {capabilities.map((capability) => (
                    <li key={capability.sep}>{capability.label}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-[var(--muted)]">
                  No approved SEP capability label is available.
                </p>
              )}

              {hasSep38 ? (
                <p className="mt-3 border-t border-[var(--ghost)] pt-3 text-[var(--muted)]">
                  SEP-38 advertisement does not establish a reviewed
                  indicative-rate source, current freshness, or a firm quote.
                </p>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );

  return degraded ? (
    <div className="space-y-4">
      <StaleEvidenceNotice metadata={degraded} subject="the anchor directory" />
      {cards}
    </div>
  ) : cards;
}
