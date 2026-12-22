CREATE INDEX "transfer_outcomes_corridor_id_recorded_at_idx"
ON "transfer_outcomes"("corridor_id", "recorded_at" DESC);
