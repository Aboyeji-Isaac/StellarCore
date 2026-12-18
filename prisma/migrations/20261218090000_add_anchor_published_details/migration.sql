-- Published technical details per anchor (#791). Additive only: two nullable
-- columns on "anchors" and no data change. Existing rows keep NULL, which the
-- public API and anchor page report as "not recorded yet" until the anchor's
-- next successful stellar.toml sync. A failed sync never touches these columns,
-- so the last recorded details stay as they were, with their original
-- recorded-at time.

-- AlterTable
ALTER TABLE "anchors"
    ADD COLUMN "published_details" JSONB,
    ADD COLUMN "published_details_recorded_at" TIMESTAMPTZ(6);

-- A recorded detail set is always a JSON object saved together with its time.
ALTER TABLE "anchors"
    ADD CONSTRAINT "anchors_published_details_shape_check"
    CHECK (
        ("published_details" IS NULL AND "published_details_recorded_at" IS NULL)
        OR (
            "published_details" IS NOT NULL
            AND jsonb_typeof("published_details") = 'object'
            AND "published_details_recorded_at" IS NOT NULL
        )
    );
