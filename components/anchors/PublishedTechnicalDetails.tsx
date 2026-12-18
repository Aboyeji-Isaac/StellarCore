import React from "react";
import { formatEvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import type {
  PublicAnchorPublishedDetails,
  PublicAnchorStatus,
} from "@/types/api/anchors";

type Props = Readonly<{
  details: PublicAnchorPublishedDetails | undefined;
  status: PublicAnchorStatus;
}>;

/**
 * Technical details an anchor publishes in its own stellar.toml, as recorded by
 * the last successful sync. Everything the anchor supplied is rendered as plain
 * text (React escapes it); service addresses are selectable text, never links
 * or buttons, and nothing here contacts the anchor or claims a service works.
 */
export function PublishedTechnicalDetails({ details, status }: Props) {
  return (
    <section aria-labelledby="published-details-heading" className="mt-10" data-published-details={details ? "recorded" : "not-recorded"}>
      <p className="eyebrow">Anchor-published</p>
      <h2 id="published-details-heading" className="mt-2 text-xl" style={{ fontFamily: "var(--display)" }}>
        Published technical details
      </h2>

      {details === undefined ? (
        <p className="mt-3 text-sm text-[var(--muted)]">
          These details have not been recorded yet. They appear after this anchor&apos;s next successful
          stellar.toml sync.
        </p>
      ) : (
        <div className="mt-5 min-w-0 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5">
          <p className="text-xs leading-relaxed text-[var(--muted)]">
            This anchor publishes these details in its stellar.toml. StellarCore lists what is published; it has
            not called these services, and listing does not mean they work or are recommended.
          </p>
          <p className="mt-3 text-xs text-[var(--muted)]">
            Recorded <span className="text-[var(--white)]">{formatEvidenceTimestamp(details.recordedAt)}</span> from{" "}
            <a
              href={details.sourceUrl}
              rel="noopener noreferrer"
              className="break-all underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
            >
              {details.sourceUrl}
            </a>
          </p>
          {status === "DOWN" || status === "DEGRADED" ? (
            <p role="note" className="mt-3 text-xs text-[#f3b864]" data-published-details-notice="last-successful-sync">
              The latest sync did not succeed. These details are from the last successful sync and have not been
              checked again since.
            </p>
          ) : null}

          <h3 className="mt-6 text-sm text-[var(--white)]">Network</h3>
          <p className="mt-1 break-words font-mono text-xs text-[var(--muted)]">{details.network}</p>

          <h3 className="mt-6 text-sm text-[var(--white)]">Service addresses</h3>
          {details.services.length === 0 ? (
            <p className="mt-1 text-xs text-[var(--muted)]">No service addresses are published.</p>
          ) : (
            <dl className="mt-2 space-y-3">
              {details.services.map((service) => (
                <div key={service.field} className="min-w-0">
                  <dt className="text-[10px] uppercase tracking-wide text-[var(--muted)]">{service.field}</dt>
                  <dd className="mt-1 min-w-0">
                    <code className="block select-all break-all font-mono text-xs text-[var(--white)]">{service.url}</code>
                  </dd>
                </div>
              ))}
            </dl>
          )}

          <h3 className="mt-6 text-sm text-[var(--white)]">
            Listed assets ({details.assets.length})
          </h3>
          {details.assets.length === 0 ? (
            <p className="mt-1 text-xs text-[var(--muted)]">No assets are listed.</p>
          ) : (
            <ul
              role="region"
              aria-label="Listed assets"
              tabIndex={0}
              className="mt-2 max-h-96 min-w-0 space-y-3 overflow-y-auto pr-2"
            >
              {details.assets.map((asset, index) => (
                <li key={`${asset.code}:${asset.issuer ?? "none"}:${index}`} className="min-w-0">
                  <span className="break-all font-mono text-sm text-[var(--white)]">{asset.code}</span>
                  {asset.issuer ? (
                    <span className="mt-1 block text-xs text-[var(--muted)]">
                      Issuer{" "}
                      <code className="select-all break-all font-mono text-[var(--white)]">{asset.issuer}</code>
                    </span>
                  ) : (
                    <span className="mt-1 block text-xs text-[var(--muted)]">No issuer listed</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
