/**
 * The Data Privacy Notice (RA 10173) version the patient agrees to.
 * Change it when the notice text changes; older consents keep their version.
 */
export const PRIVACY_NOTICE_VERSION = '2026-12';

/** The columns to set when a patient agrees now. */
export const consentData = (recordedById: string | null) => ({
  consentAt: new Date(),
  consentVersion: PRIVACY_NOTICE_VERSION,
  consentRecordedById: recordedById,
});
