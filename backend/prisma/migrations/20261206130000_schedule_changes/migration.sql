-- Travel time between branches, and one-date doctor changes ("Dr. Daisie covers Dr. Jun at Taguig on this date").
ALTER TABLE "clinic_settings" ADD COLUMN "travel_minutes" INTEGER NOT NULL DEFAULT 30;

CREATE TABLE "schedule_changes" (
    "id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "branch_id" UUID NOT NULL,
    "optometrist_id" UUID NOT NULL,
    "replaces_id" UUID NOT NULL,
    "reason" TEXT,
    "moved_appointment_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "schedule_changes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "schedule_changes_date_branch_id_replaces_id_key" ON "schedule_changes"("date", "branch_id", "replaces_id");
CREATE INDEX "schedule_changes_date_idx" ON "schedule_changes"("date");

ALTER TABLE "schedule_changes" ADD CONSTRAINT "schedule_changes_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "schedule_changes" ADD CONSTRAINT "schedule_changes_optometrist_id_fkey" FOREIGN KEY ("optometrist_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "schedule_changes" ADD CONSTRAINT "schedule_changes_replaces_id_fkey" FOREIGN KEY ("replaces_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "schedule_changes" ADD CONSTRAINT "schedule_changes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
