# 3 Dec 2026: Company patients and field work decisions

**Next step:** push `docs/field-work-design`, then start task #8 (staff Appointments on the real API)
in [[frontend-tasks]]. Building company features waits on Renz's companies endpoints.

## What we decided (full text: "Company field work" in [[frontend-roadmap]])

- **Company is a link to a companies table**, not typed text. Admin manages the list; staff can add a
  missing company on site (duplicate check); admin merges duplicates later.
- **Two register pages, one shared form:** `/register` (walk-ins, no company) and `/register/company`
  (company required, search after 3 letters, max 5 names). Not found: "Ask the clinic staff to add your
  company", register as walk-in, staff fix it later.
- **Staff forms:** same company search on new patient and the record page, plus "same company as the
  last patient".
- **Patients page tabs:** All / Walk-in / Company (company cards with counts, then the patient list).
- **Field work is a tab on Appointments:** pick a company, see its queue for today (Registered, Waiting,
  In exam, Done). Check-in creates a same-day `field_visit` appointment with the company as the site.
- **Poster/QR** points to `/register/company`; no per-company QR codes.

## Asks for Renz (sent)

Companies table and patient link; public company search (3+ letters, max 5, rate-limited); admin company
endpoints; patients filter `hasCompany` / `companyId`; companies with patient counts; field-visit
check-in creates the appointment. Added after: `/auth/register` accepts `companyId`; optional queue
endpoint with each patient's appointment status for a company and day.

## Still open

- Clinic owner: do registered employees who never showed up count in that day's queue?
- Does registering on site check the patient in at once, or wait for the Check in button?
- How an appointment stores a company as its site (needs a company field on appointments).
