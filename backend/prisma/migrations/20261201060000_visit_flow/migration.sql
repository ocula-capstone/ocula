-- Visit flow: two new appointment statuses between check-in and completed.
ALTER TYPE "AppointmentStatus" ADD VALUE 'in_exam' AFTER 'checked_in';
ALTER TYPE "AppointmentStatus" ADD VALUE 'exam_done' AFTER 'in_exam';

-- Who typed / last edited an exam (staff can enter exams now).
ALTER TABLE "eye_exams" ADD COLUMN "created_by_id" UUID;
ALTER TABLE "eye_exams" ADD COLUMN "updated_by_id" UUID;
ALTER TABLE "eye_exams" ADD CONSTRAINT "eye_exams_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "eye_exams" ADD CONSTRAINT "eye_exams_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Existing exams were typed by their optometrist.
UPDATE "eye_exams" SET "created_by_id" = "optometrist_id", "updated_by_id" = "optometrist_id";

-- The optometrist named on a prescription ("Prescribed by Dr. _"); issued_by_id stays "typed by".
ALTER TABLE "prescriptions" ADD COLUMN "prescribed_by_id" UUID;
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_prescribed_by_id_fkey" FOREIGN KEY ("prescribed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Existing prescriptions from an exam were signed by the exam's optometrist; others by whoever issued them.
UPDATE "prescriptions" p SET "prescribed_by_id" = e."optometrist_id" FROM "eye_exams" e WHERE p."exam_id" = e."id";
