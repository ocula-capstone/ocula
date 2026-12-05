# 3–5 Dec 2026: frontend cleanup, tab logins, and staff Appointments on the real API (part 1)

**Next step:** commit #8 part 1 (uncommitted on `feature/staff-appointments-api`), then build
**#8 part 2** (staff booking and reschedule on the server's free slots) and **#12** (patient booking
and My appointments on the server). See [[frontend-tasks]].

## Merged into `develop`

- **PR #71** company field work design (docs). **#72** recall filters. **#73** Patients Status filter
  takes several choices.
- **PR #74** frontend cleanup:
  - files moved to the folder they belong in; tests named after the file they test; dead code removed
  - deep review fixes, each with a test
  - **per-account tab logins:** tabs on the same account share one login and sign out together;
    different accounts in different tabs never mix (`features/auth/saved-login.ts`). New account-menu
    item "Sign in with another account" (this tab only). A 403 says the account can't open this, with
    no Try again. Everyone on the testing site logs in once after this shipped.

## Not committed yet: #8 part 1 (branch `feature/staff-appointments-api`)

- Staff screens read visits from `GET /appointments` (every page) and send Confirm, Check in,
  Complete, No-show and Cancel (with who cancelled) to the server: Appointments, both dashboards, the
  end-of-day report, the Auto-refractor. Code: `api/appointments.ts`, `features/appointments/useVisits.ts`.
- **#9 done:** Pending visits sit under "Needs confirming" with a Confirm button.
- **#10 staff side done:** no Undo on cancel; only Pending and Booked can be cancelled.
- A 409 (someone else moved the visit) shows "That visit has changed… The list was refreshed".
- Book, Reschedule and Rebook say "coming in the next update"; open-slot rows are hidden until part 2.
- The Auto-refractor demo no longer moves the visit (the real server does it when an exam is saved).
- Tests run the dev fake server (`src/test/fake-server.ts`), so they go through the real API code.
- 435 tests, lint, Prettier and build pass. Not yet tried in a browser against staging.

## Why a patient booking did not show as Pending at the desk

The patient booking form and My appointments still use the old in-memory list (task #12), so a
patient booking never reaches the server. To test Confirm on staging now, create a Pending visit with
Swagger (`/api/docs`: log in as a patient, then `POST /appointments`) or ask Renz for test bookings.

## Testing

- `frontend/.env.development.local`: `VITE_USE_MOCKS=false` uses Renz's staging server (sign in with a
  staging account); `true` uses the fake data (`staff@ocula.test` / `password123`), which resets on
  reload. Restart `npm run dev` after changing it.

## Still to send Renz

- Several `homeBranchId` values on `GET /patients` (so "both branches" excludes patients with none).
- Does the backend accept `639…` without the `+`?
- `nextRecall` ignores booked recalls: intended?
- Still open: undo a cancel, a services list, a public optometrists list.
- Small backend cleanups from the code review (phone stripping in two ways, date helpers outside
  `clinic-time.ts`, unused `/cron/no-shows`, `backend/CLAUDE.md` error shape out of date).
