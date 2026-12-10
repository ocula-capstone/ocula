-- Who called the patient about a recall, and who approved (checked) a day's EOD report.
ALTER TABLE "recalls" ADD COLUMN "last_contacted_by_id" UUID;
ALTER TABLE "eod_reports" ADD COLUMN "checked_by_id" UUID,
ADD COLUMN "checked_at" TIMESTAMP(3);

ALTER TABLE "recalls" ADD CONSTRAINT "recalls_last_contacted_by_id_fkey" FOREIGN KEY ("last_contacted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "eod_reports" ADD CONSTRAINT "eod_reports_checked_by_id_fkey" FOREIGN KEY ("checked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
