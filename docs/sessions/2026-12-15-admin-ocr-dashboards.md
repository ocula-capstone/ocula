# 15 Dec 2026: dashboards, admin, OCR, two-step exams, and all admin tasks

**Next step:** ~~sign-in code~~ (built, not committed: code step on `/login`, remember device,
resend; fake server code `123456`; split pages: `/login` patients, `/clinic/login` staff,
doctors and admin, `portal` sent, `wrong_portal` shown; landing footer link; committed `6e154ad`),
~~Companies page~~ (`/admin/companies`: list, add, rename, merge, remove; click a row for its
patients; `940e501`), ~~Patient records Walk-in / Company tabs~~ (opens on Walk-in, Company column +
filter, search covers both; staff, doctor, admin; 575 tests), then run the check (mattpocock `code-review`) on `chore/admin-check` and open **one PR**
into `develop`. Merge only when the user says so.

## Merged into `develop` today

- **#97** Inventory (#34), frame repairs, Others lines, Job orders redesign ("Processing" column).
- **#102** #75 recall caller name, #39 staff dashboard, #40 doctor dashboard, #42 admin Users +
  admin Patients + App login filter, #52 Read the slip. Whole-codebase check, 2 re-checks.
- **#104** Start exam in two steps (patient + doctor first, then Exam readings: Take photo is
  read at once, or type; Save readings = `PATCH /exams/:id`). Card button "Readings".
- **#105** #43 Branches page; matched Renz's `4eeed70` (typed lines as "Others" in the revenue
  report; Picked up column asks `releasedFrom` + `sort=releasedAt`).

## Not pushed: `chore/admin-check` (one PR for all admin work)

All admin branches combined (conflicts only in `mocks/handlers.ts` and the task list; all kept).
Gates: lint, build, **567 tests** pass. Contents:
- **Doctors in** (Branches): one daily dropdown, *Both doctors* or one doctor; the other's booked
  visits move at each branch (`/schedule-changes`); refused branches listed with the clash times
  and **Open Appointments**; *Both doctors* undoes. Reviewed.
- **#35 Doctor hours** (`/admin/doctor-hours`, staff too): weekly hours, add/edit/remove.
- **#44 Clinic settings** (Settings, admin only). **#45 Audit log** (+ Open links). **#46/#47**
  admin dashboard + Tools + **Collected today**. **#64** idle sign-out (30 min; not patients).
- **#36** branch menu in staff/admin booking. **Appointments for the admin.**
- **#78/#79**: **Checked** bar (per branch and day) + one **Reports** page for admin, staff and
  doctors with **Recent days** (EOD reports page folded in). **#48 dropped.**
- One-time password wording follows the setting (only new staff accounts; resets always change).
- Not yet reviewed: everything after Doctors in.

Old branches already in it (delete after the merge): `feature/doctor-in`, `doctor-hours`,
`admin-settings`, `admin-audit-log`, `admin-dashboard`.

## Decisions (keep)

- Exams: Start exam first, fields after; visit **In exam on Start** (Renz did it, `50893e0`).
  Phone only for slip photos (`capture`); own "Take photo" button (browser said "Choose file").
- Slip reading fills only empty boxes; cylinder + axis together; marks "From slip".
- Only **two doctors** (Jun, Daisie): "Doctors in" is one choice per day; no "Only", no "covers
  for" wording; a dropdown, not a switcher.
- EOD sheet is **not printed**, so **Checked by** is the day's check.
- App login filter on Patients: staff and admin, not doctors. Role names from `nav.ts`
  `ROLE_LABEL` ("Clinic staff", "Administrator").
- Travel time (Settings) = gap a doctor needs between the two branches (default 30 min).

## Renz

- Sent (15 Dec): lens unstocked, staff products, typed lines, shades move, `releasedFrom`,
  refresh grace, OCR `maxDuration`, patient last sign-in (question 30). Done since: In exam on
  start (31), `4eeed70` items, refresh grace.
- **To send, question 32:** the 9 PM nightly EOD save clears `checkedBy`; a re-save must keep an
  existing check.
- **New on develop, not handled by us (urgent):** `6caf647` + `3e7c8e5` clinic sign-in: staff,
  doctors and admin get `{ step: "code", challengeId, sentTo }` after the password and must
  verify a 6-digit emailed code (`POST /auth/login/verify`, `/login/resend`, remember device 30
  days, never for admin; errors `wrong_portal`, `email_required`, `code_invalid`, `code_expired`,
  `too_many_attempts`, `mail_unavailable`; `portal: "patient" | "clinic"`). Without it clinic
  accounts cannot sign in on staging.

## Still open

- Sign-in code (above). Companies page (suggestion 2: list, add, rename, merge, remove).
  #6 field work. #23/#24 patient side on real data. #25, #27, #29, #54, #65, #67, phone checks
  #53–62, launch #68 (~28 Dec). #80 privacy text (team). #51 frame finder (Renz).

## Gotchas found

- `crypto.randomUUID` fails on plain http (phone on the dev server): use `lib/randomId.ts`.
- Phone testing: `npm run dev -- --host`, open the Network address; the fake server never really
  reads a slip; real OCR needs a checked-in patient on the testing site.
- Fake server keeps lists for a test file (`forgetMockData()` when a test changes samples).
- Python `cd ..` from `frontend/` lands in the repo root: run npm/npx from `frontend/`.
