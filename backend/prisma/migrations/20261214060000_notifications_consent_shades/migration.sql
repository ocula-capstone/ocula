-- Shades (sunglasses) get their own product category.
ALTER TYPE "ProductCategory" ADD VALUE 'shades';

-- Data privacy consent (RA 10173).
ALTER TABLE "patients" ADD COLUMN "consent_at" TIMESTAMP(3),
ADD COLUMN "consent_version" TEXT,
ADD COLUMN "consent_recorded_by_id" UUID;

ALTER TABLE "patients" ADD CONSTRAINT "patients_consent_recorded_by_id_fkey" FOREIGN KEY ("consent_recorded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
