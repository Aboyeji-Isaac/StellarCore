-- Published SEP-24 deposit and withdrawal settings per anchor (#905).
-- Additive only: four nullable columns on "anchors" and no data change.
-- The last valid settings are kept with the time they were read. Every read
-- attempt also records its status and time, so a failed read keeps the saved
-- settings (and their age) and is never shown as "switched off" or zero.

-- AlterTable
ALTER TABLE "anchors"
    ADD COLUMN "published_transfer_settings" JSONB,
    ADD COLUMN "published_transfer_settings_recorded_at" TIMESTAMPTZ(6),
    ADD COLUMN "published_transfer_settings_last_status" TEXT,
    ADD COLUMN "published_transfer_settings_last_attempt_at" TIMESTAMPTZ(6);

-- Saved settings are always a JSON object stored together with their time.
ALTER TABLE "anchors"
    ADD CONSTRAINT "anchors_published_transfer_settings_shape_check"
    CHECK (
        ("published_transfer_settings" IS NULL AND "published_transfer_settings_recorded_at" IS NULL)
        OR (
            "published_transfer_settings" IS NOT NULL
            AND jsonb_typeof("published_transfer_settings") = 'object'
            AND "published_transfer_settings_recorded_at" IS NOT NULL
        )
    );

-- The latest attempt always has a known status and a time.
ALTER TABLE "anchors"
    ADD CONSTRAINT "anchors_published_transfer_settings_attempt_check"
    CHECK (
        ("published_transfer_settings_last_status" IS NULL AND "published_transfer_settings_last_attempt_at" IS NULL)
        OR (
            "published_transfer_settings_last_status" IN (
                'recorded', 'invalid', 'unreachable', 'timeout', 'too_large',
                'authentication_required', 'blocked'
            )
            AND "published_transfer_settings_last_attempt_at" IS NOT NULL
        )
    );
