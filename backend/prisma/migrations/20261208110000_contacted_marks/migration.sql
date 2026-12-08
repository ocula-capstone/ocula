-- "Called" marks for the staff To call list: who called the patient and when.
ALTER TABLE "appointments" ADD COLUMN "last_contacted_at" TIMESTAMP(3),
ADD COLUMN "last_contacted_by_id" UUID;
ALTER TABLE "job_orders" ADD COLUMN "last_contacted_at" TIMESTAMP(3),
ADD COLUMN "last_contacted_by_id" UUID;

ALTER TABLE "appointments" ADD CONSTRAINT "appointments_last_contacted_by_id_fkey" FOREIGN KEY ("last_contacted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "job_orders" ADD CONSTRAINT "job_orders_last_contacted_by_id_fkey" FOREIGN KEY ("last_contacted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
