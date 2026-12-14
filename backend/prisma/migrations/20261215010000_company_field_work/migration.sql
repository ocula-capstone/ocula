-- Company field work: companies become a table; patients and field visits link to it.
-- patients.company_name stays for now (the app keeps it equal to the company's name);
-- a later migration drops it.

-- Field visits: checked in on site at a company.
ALTER TYPE "AppointmentSource" ADD VALUE 'field_visit';

-- CreateTable
CREATE TABLE "companies" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "companies_name_key_key" ON "companies"("name_key");
CREATE INDEX "companies_name_idx" ON "companies"("name");

ALTER TABLE "companies" ADD CONSTRAINT "companies_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Patients: link to a company (company_name is kept, see above).
ALTER TABLE "patients" ADD COLUMN "company_id" UUID;

-- Keep existing data: one company per distinct typed name (same name_key rule as the app:
-- lower case, anything but letters and digits becomes one space, trimmed). Of the spellings
-- that share a key, the most used one wins, then the shortest.
INSERT INTO "companies" ("id", "name", "name_key", "created_at", "updated_at")
SELECT gen_random_uuid(), "name", "name_key", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT ON ("name_key") "name", "name_key"
    FROM (
        SELECT btrim(regexp_replace("company_name", '\s+', ' ', 'g')) AS "name",
               btrim(regexp_replace(lower("company_name"), '[^[:alnum:]]+', ' ', 'g')) AS "name_key",
               count(*) AS "uses"
        FROM "patients"
        WHERE "company_name" IS NOT NULL
        GROUP BY 1, 2
    ) AS typed
    WHERE "name_key" <> ''
    ORDER BY "name_key", "uses" DESC, length("name"), "name"
) AS picked;

UPDATE "patients" AS p
SET "company_id" = c."id"
FROM "companies" AS c
WHERE p."company_name" IS NOT NULL
  AND c."name_key" = btrim(regexp_replace(lower(p."company_name"), '[^[:alnum:]]+', ' ', 'g'));

-- Linked files show the company's listed spelling, as the app keeps it from now on.
UPDATE "patients" AS p
SET "company_name" = c."name"
FROM "companies" AS c
WHERE p."company_id" = c."id";

CREATE INDEX "patients_company_id_idx" ON "patients"("company_id");

ALTER TABLE "patients" ADD CONSTRAINT "patients_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Appointments: a field visit records the company that was the site.
ALTER TABLE "appointments" ADD COLUMN "company_id" UUID;

CREATE INDEX "appointments_company_id_starts_at_idx" ON "appointments"("company_id", "starts_at");

ALTER TABLE "appointments" ADD CONSTRAINT "appointments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
