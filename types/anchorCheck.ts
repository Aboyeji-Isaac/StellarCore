export type AnchorCheckOutcome = "SUCCEEDED" | "FAILED" | "NOT_ATTEMPTED";

export type AnchorCheckWriteInput = Readonly<{
  anchorSlug: string;
  checkedAt: Date;
  outcome: AnchorCheckOutcome;
  failureCode: string | null;
  durationMs: number;
}>;

export type AnchorCheckRecord = Readonly<{
  id: string;
  anchorSlug: string;
  checkedAt: string;
  outcome: AnchorCheckOutcome;
  failureCode: string | null;
  durationMs: number;
}>;

export type RecentAnchorChecksResult =
  | Readonly<{ status: "ok"; checks: readonly AnchorCheckRecord[] }>
  | Readonly<{ status: "error" }>;
