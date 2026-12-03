-- Who cancelled an appointment: the patient, the clinic or someone else.
-- Older cancelled rows stay empty because it was not recorded then.
CREATE TYPE "CancelledBy" AS ENUM ('patient', 'clinic', 'other');
ALTER TABLE "appointments" ADD COLUMN "cancelled_by" "CancelledBy";
