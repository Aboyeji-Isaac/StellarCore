import { TRANSFER_SEPS } from "@/constants/seps";
import type { PublicAnchorStatus } from "@/types/api/anchors";

export type AnchorStatusPresentation = Readonly<{
  label: string;
  tone: "positive" | "warning" | "negative" | "neutral";
}>;

export function anchorStatusPresentation(status: PublicAnchorStatus): AnchorStatusPresentation {
  switch (status) {
    case "LIVE":
      return { tone: "positive", label: "Synced" };
    case "DEGRADED":
      return { tone: "warning", label: "Sync degraded" };
    case "DOWN":
      return { tone: "negative", label: "Sync failed" };
    case "UNKNOWN":
      return { tone: "neutral", label: "Sync unknown" };
  }
}

export function transferCapable(seps: readonly number[]): boolean {
  return seps.some((sep) =>
    TRANSFER_SEPS.some((transferSep) => transferSep === sep),
  );
}
