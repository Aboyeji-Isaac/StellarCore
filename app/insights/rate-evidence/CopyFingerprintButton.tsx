"use client";

import { useState } from "react";

type Props = Readonly<{
  /** Full configuration fingerprint to copy. */
  fingerprint: string;
}>;

/**
 * Copies the full configuration fingerprint. The full value is also shown in
 * a disclosure next to this button, so it stays available to copy manually
 * when clipboard access is unavailable.
 */
export function CopyFingerprintButton({ fingerprint }: Props) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(fingerprint);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`Copy full configuration fingerprint ${fingerprint}`}
        className="rounded border border-[var(--ghost)] px-2 py-1 text-xs text-[var(--white)] hover:bg-[rgba(255,255,255,0.06)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        Copy full fingerprint
      </button>
      <span aria-live="polite" className="text-xs text-[var(--muted)]">
        {state === "copied"
          ? "Copied."
          : state === "failed"
            ? "Copy failed — open “Full fingerprint” to copy it manually."
            : ""}
      </span>
    </span>
  );
}
