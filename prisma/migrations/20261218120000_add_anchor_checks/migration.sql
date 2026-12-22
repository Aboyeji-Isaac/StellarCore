-- Append-only history of daily SEP-1 stellar.toml checks (#787).
-- Additive migration only: creates a new enum, table, index, and constraints
-- without modifying existing tables.

-- CreateEnum
CREATE TYPE "anchor_check_outcome" AS ENUM ('SUCCEEDED', 'FAILED', 'NOT_ATTEMPTED');

-- CreateTable
CREATE TABLE "anchor_checks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "anchor_slug" TEXT NOT NULL,
    "checked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "outcome" "anchor_check_outcome" NOT NULL,
    "failure_code" TEXT,
    "duration_ms" INTEGER NOT NULL,

    CONSTRAINT "anchor_checks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "anchor_checks_anchor_slug_checked_at_id_idx"
ON "anchor_checks"("anchor_slug", "checked_at" DESC, "id" DESC);

-- Enforce non-negative duration and outcome/failure_code coherence
ALTER TABLE "anchor_checks"
ADD CONSTRAINT "anchor_checks_duration_ms_nonnegative_chk"
CHECK ("duration_ms" >= 0);

ALTER TABLE "anchor_checks"
ADD CONSTRAINT "anchor_checks_outcome_failure_code_chk"
CHECK (
  ("outcome" = 'SUCCEEDED' AND "failure_code" IS NULL)
  OR
  ("outcome" IN ('FAILED', 'NOT_ATTEMPTED') AND "failure_code" IS NOT NULL AND length(trim("failure_code")) > 0)
);
