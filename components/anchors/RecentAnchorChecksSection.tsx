import React from "react";

import { EvidenceTimestamp } from "@/components/ui/EvidenceTimestamp";
import type {
  AnchorCheckOutcome,
  AnchorCheckRecord,
  RecentAnchorChecksResult,
} from "@/types/anchorCheck";

type Props = Readonly<{
  result: RecentAnchorChecksResult;
}>;

export function formatRecentChecksSummary(
  checks: readonly AnchorCheckRecord[],
): string {
  const total = checks.length;
  const succeeded = checks.filter(
    (check) => check.outcome === "SUCCEEDED",
  ).length;
  const notAttempted = checks.filter(
    (check) => check.outcome === "NOT_ATTEMPTED",
  ).length;

  const base = `${succeeded} of the last ${total} ${total === 1 ? "check" : "checks"} succeeded`;

  if (notAttempted > 0) {
    return `${base} (${notAttempted} not attempted due to network policy)`;
  }

  return base;
}

export function RecentAnchorChecksSection({ result }: Props) {
  return (
    <section aria-labelledby="recent-checks-heading" className="mt-10">
      <p className="eyebrow">SEP-1 check history</p>
      <h2
        id="recent-checks-heading"
        className="mt-2 text-xl display-font"
      >
        Recent checks
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
        These are checks of the public{" "}
        <code className="font-mono text-xs text-[var(--white)]">
          stellar.toml
        </code>{" "}
        file, not proof of uptime or successful payments.
      </p>

      {result.status === "error" ? (
        <div
          data-recent-checks-state="error"
          className="mt-5 rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[var(--surface)] p-5"
        >
          <p className="text-sm text-[var(--danger)]">
            Unable to load recent checks.
          </p>
          <p className="mt-2 text-xs text-[var(--muted)]">
            Reload this page to try again. Other anchor details remain
            available.
          </p>
        </div>
      ) : result.checks.length === 0 ? (
        <div
          data-recent-checks-state="empty"
          className="mt-5 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
        >
          <p className="text-sm text-[var(--muted)]">
            No checks have been recorded for this anchor yet.
          </p>
        </div>
      ) : (
        <div
          data-recent-checks-state="ready"
          className="mt-5 rounded-lg border border-[var(--ghost)] bg-[var(--surface)] p-5"
        >
          <p className="text-sm font-medium text-[var(--white)]">
            {formatRecentChecksSummary(result.checks)}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Showing the last {result.checks.length}{" "}
            {result.checks.length === 1 ? "result" : "results"}, newest first.
          </p>

          <div
            role="region"
            aria-label="Recent stellar.toml checks"
            tabIndex={0}
            className="mt-4 overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
          >
            <table className="w-full min-w-[32rem] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--ghost)] text-[10px] uppercase tracking-wider text-[var(--muted)]">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Checked at
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Result
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Detail
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    Duration
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ghost)]">
                {result.checks.map((check) => {
                  const outcome = outcomePresentation(check.outcome);
                  return (
                    <tr key={check.id}>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-[var(--white)] whitespace-nowrap">
                        <EvidenceTimestamp value={check.checkedAt} />
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[0.65rem] font-medium uppercase tracking-wide whitespace-nowrap ${TONE_CLASSES[outcome.tone]}`}
                        >
                          {outcome.label}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-[var(--muted)]">
                        {check.outcome === "SUCCEEDED" ? (
                          <span aria-label="No failure">—</span>
                        ) : check.outcome === "NOT_ATTEMPTED" ? (
                          <span>
                            Blocked by network policy (
                            <code className="font-mono text-[11px] text-[var(--white)]">
                              {check.failureCode ?? "EGRESS_POLICY"}
                            </code>
                            )
                          </span>
                        ) : (
                          <code className="font-mono text-[11px] text-[var(--danger)]">
                            {check.failureCode ?? "UNEXPECTED_ERROR"}
                          </code>
                        )}
                      </td>
                      <td className="py-2.5 text-right font-mono text-[11px] text-[var(--muted)] whitespace-nowrap">
                        {check.durationMs} ms
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

type BadgeTone = "positive" | "negative" | "neutral";

const TONE_CLASSES: Record<BadgeTone, string> = {
  positive:
    "bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] text-[var(--accent)] border-[color-mix(in_srgb,var(--accent)_45%,transparent)]",
  negative:
    "bg-[color-mix(in_srgb,var(--danger)_14%,transparent)] text-[var(--danger)] border-[color-mix(in_srgb,var(--danger)_40%,transparent)]",
  neutral:
    "bg-[var(--ghost)] text-[var(--muted)] border-[color-mix(in_srgb,var(--line-base)_14%,transparent)]",
};

function outcomePresentation(outcome: AnchorCheckOutcome): Readonly<{
  tone: BadgeTone;
  label: string;
}> {
  switch (outcome) {
    case "SUCCEEDED":
      return { tone: "positive", label: "Succeeded" };
    case "FAILED":
      return { tone: "negative", label: "Failed" };
    case "NOT_ATTEMPTED":
      return { tone: "neutral", label: "Not attempted" };
  }
}
