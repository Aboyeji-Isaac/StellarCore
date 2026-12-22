import React from "react";
import { formatEvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import type {
  PublicAnchorAssetTransferSettings,
  PublicAnchorTransferSettings,
  PublicTransferSettingsReadStatus,
} from "@/types/api/anchors";

type Props = Readonly<{ settings: PublicAnchorTransferSettings | undefined }>;

const READ_PROBLEM: Readonly<Record<Exclude<PublicTransferSettingsReadStatus, "recorded">, string>> = {
  invalid: "the file was not a valid SEP-24 info file",
  unreachable: "the file could not be reached",
  timeout: "the anchor did not answer in time",
  too_large: "the file was larger than StellarCore reads",
  authentication_required: "the anchor requires sign-in to read it, which StellarCore does not do",
  blocked: "the address is not allowed by StellarCore's outbound safety rules",
};

function show(value: string | null): string {
  return value ?? "Not published";
}

function SettingsTable({ caption, rows }: Readonly<{ caption: string; rows: readonly PublicAnchorAssetTransferSettings[] }>) {
  if (rows.length === 0) {
    return <p className="mt-2 text-xs text-[var(--muted)]">No {caption.toLowerCase()} assets are published.</p>;
  }
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left text-xs">
        <caption className="sr-only">{caption} settings published by the anchor</caption>
        <thead className="text-[var(--muted)]">
          <tr>
            <th scope="col" className="py-1 pr-3 font-normal">Asset</th>
            <th scope="col" className="py-1 pr-3 font-normal">Published as</th>
            <th scope="col" className="py-1 pr-3 font-normal">Minimum</th>
            <th scope="col" className="py-1 pr-3 font-normal">Maximum</th>
            <th scope="col" className="py-1 pr-3 font-normal">Fixed fee</th>
            <th scope="col" className="py-1 pr-3 font-normal">Percent fee</th>
            <th scope="col" className="py-1 font-normal">Minimum fee</th>
          </tr>
        </thead>
        <tbody className="font-mono text-[var(--white)]">
          {rows.map((row) => (
            <tr key={row.asset} className="border-t border-[var(--ghost)]">
              <th scope="row" className="py-1 pr-3 font-normal">{row.asset}</th>
              <td className="py-1 pr-3 font-sans">
                {row.enabled === null ? "Not stated" : row.enabled ? "Enabled" : "Switched off"}
              </td>
              <td className="py-1 pr-3">{show(row.minAmount)}</td>
              <td className="py-1 pr-3">{show(row.maxAmount)}</td>
              <td className="py-1 pr-3">{show(row.feeFixed)}</td>
              <td className="py-1 pr-3">{show(row.feePercent)}</td>
              <td className="py-1">{show(row.feeMinimum)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Deposit and withdrawal settings an anchor publishes in its SEP-24 `/info`
 * file (#905). Values are the anchor's own text, rendered as plain text; nothing
 * here starts a deposit or withdrawal, and a failed read never turns saved
 * settings into "switched off".
 */
export function PublishedTransferSettings({ settings }: Props) {
  if (!settings) return null;
  const { latestRead, recorded } = settings;
  const problem = latestRead.status === "recorded" ? null : READ_PROBLEM[latestRead.status];
  return (
    <section aria-labelledby="published-transfer-settings-heading" className="mt-10" data-published-transfer-settings={recorded ? "recorded" : "not-recorded"}>
      <p className="eyebrow">Anchor-published</p>
      <h2 id="published-transfer-settings-heading" className="mt-2 text-xl display-font">
        Published deposit and withdrawal settings
      </h2>
      <div className="mt-5 min-w-0 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5">
        <p className="text-xs leading-relaxed text-[var(--muted)]">
          These are the anchor&apos;s own published SEP-24 settings, shown as written. StellarCore has not tested a
          deposit or withdrawal; they are not quotes, and they are not a recommendation.
        </p>
        {recorded ? (
          <>
            <p className="mt-3 text-xs text-[var(--muted)]">
              Read <span className="text-[var(--white)]">{formatEvidenceTimestamp(recorded.recordedAt)}</span> from{" "}
              <a
                href={recorded.sourceUrl}
                rel="noopener noreferrer"
                className="break-all underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
              >
                {recorded.sourceUrl}
              </a>
            </p>
            {problem ? (
              <p role="note" className="mt-3 text-xs text-[var(--warn)]" data-published-transfer-settings-notice="stale">
                The latest read on {formatEvidenceTimestamp(latestRead.attemptedAt)} did not succeed: {problem}. These
                settings are from the last successful read.
              </p>
            ) : null}
            <h3 className="mt-6 text-sm text-[var(--white)]">Deposit</h3>
            <SettingsTable caption="Deposit" rows={recorded.deposit} />
            <h3 className="mt-6 text-sm text-[var(--white)]">Withdrawal</h3>
            <SettingsTable caption="Withdrawal" rows={recorded.withdraw} />
          </>
        ) : (
          <p className="mt-3 text-xs text-[var(--muted)]" data-published-transfer-settings-notice="none">
            No settings have been recorded yet. The latest read on {formatEvidenceTimestamp(latestRead.attemptedAt)} did
            not succeed: {problem ?? "the saved file could not be shown"}.
          </p>
        )}
      </div>
    </section>
  );
}
