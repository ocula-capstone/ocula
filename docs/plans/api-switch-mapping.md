# Switching to the real API: Patients and Appointments

Written 1 Dec 2026 from a read of `backend/` on `develop` (controllers, DTOs, views, Prisma schema,
backend `CLAUDE.md`). Not checked against the running staging API: Swagger (`/api/docs`) wins on any
difference. Per `mock-first`, a screen only switches when the user says so.

Backend rules that apply to every call below: lists answer `{ items, total, page, pageSize }`
(`page` from 1, `pageSize` 1 to 100, default 20); errors are `{ error: { code, message, fields? } }`;
timestamps are ISO with offset, Manila time is UTC+8, `date` params are `YYYY-MM-DD` in Manila; phones
are `+639XXXXXXXXX`; money and refraction values are plain numbers.

## Patients

Endpoints: `GET/POST /patients`, `GET/PATCH /patients/:id` (admin, staff, optometrist),
`POST /patients/:id/portal-access` and `/reset-password` (admin, staff), `GET/PATCH /me/patient`.

### Field map (frontend `PatientSummary` to backend `PatientView`)

| Frontend | Backend | Note |
|---|---|---|
| `id` ("P-001284") | `code` | The backend `id` is a uuid. Routes and links must use `id`; show `code`. |
| `name` | `fullName` | |
| `phone` | `phone` | Contact number, not unique. Nullable. |
| `branch` ("Pasay") | `homeBranch` `{id, code, name}` or `null` | Patients are shared across branches; `homeBranch` can be empty. |
| `lastVisit` | none | Needs the latest appointment or exam. Not in `PatientView`. |
| `nextRecall` | none | Recalls have a table but no endpoint yet. |
| `balance` | none | Comes from orders and payments (not built). |
| `visits` | none | A count of appointments; not returned. |
| none | `birthDate`, `sex`, `address`, `occupation`, `companyName`, `notes`, `account` | New fields the screens can use. |

### List filters

| Frontend control | Backend query |
|---|---|
| Search card | `search` (name, email or phone) |
| Branch filter | `homeBranchId` |
| Status filter | no equivalent; `hasAccount` is the nearest |
| Last visit filter, Sort | none; sorting and last visit are not supported server-side |
| Paging (rows per page, pages) | `page`, `pageSize` (max 100) |

### Decisions needed
1. Last visit, visits count, balance and next recall: ask Renz for them on `GET /patients` (or a
   `summary` field), or drop those columns until Billing and Recalls exist.
2. The Branch and Last visit filters and Sort have no server support: ask for them, or hide them.
3. "New patient" form: `CreatePatientDto` needs `fullName`; birth date is optional on the backend but
   required by our decision, so the form enforces it.

## Appointments

Endpoints: `GET /appointments` (admin, staff, optometrist), `GET /appointments/:id`,
`POST /appointments` (staff, admin, patient), `PATCH /appointments/:id/reschedule`,
`POST /appointments/:id/cancel`, `/confirm`, `/check-in`, `/complete`, `/no-show`,
`GET /appointments/slots`, `GET /me/appointments` (patient), `GET/POST/PATCH/DELETE /schedules`.

### Status map

| Frontend | Backend | Action that gets there |
|---|---|---|
| Booked | `pending` or `confirmed` | staff booking is `confirmed`; a patient's online booking is `pending` |
| Waiting | `checked_in` | `POST /:id/check-in` |
| In exam | none | No status and no endpoint. See decision 1. |
| Done | `completed` | `POST /:id/complete` (staff, optometrist) |
| No-show | `no_show` | `POST /:id/no-show` (any time; the frontend's "15 minutes after start" rule is ours) |
| Cancelled | `cancelled` | `POST /:id/cancel` with optional `reason` |

Undo, Restore and Reopen have no endpoints: a cancelled, no-show or completed visit cannot move back.
Only `pending` and `confirmed` visits can be moved, cancelled, checked in or marked no-show.

### Field map (frontend `Appointment` to backend `AppointmentView`)

| Frontend | Backend | Note |
|---|---|---|
| `patient` (name) | `patient.fullName` | `patient` is also `{id, code, phone}`. |
| `patientId` | `patient.id` (uuid) and `patient.code` | |
| `branch` ("PASAY") | `branch.code` | `branch.id` is what requests send (`branchId`). |
| `day` and `time` | `startsAt` (ISO) | Split in Manila time for display; send `startsAt` back. |
| none (30 minutes fixed) | `endsAt` | Length comes from the optometrist's schedule. |
| `service` | `reason` | Free text; no service list on the backend. |
| `doctor` (name or null) | `optometrist` `{id, fullName}` or `null` | |
| `note` | `notes` | |
| `status` | `status` | See the status map. |
| `waitingSince` | none | Wait time has no timestamp; `updatedAt` is not returned. |
| `cancelledBy` | none | Only `cancelReason`. |
| `cancelledOn` | `cancelledAt` | |
| none | `source` (`online`, `walk_in`, `staff`), `createdAt` | |

### Booking and slots
- Free times come from `GET /appointments/slots?branchId&date[&optometristId]` as
  `{optometrist, startsAt, endsAt, available}`. The frontend's fixed 9:00 to 7:30 grid, its
  `VISIT_MINUTES = 30` and its client-side conflict check are replaced by this; the server answers
  409 `slot_taken` when a time is gone.
- "Any doctor": send no `optometristId`; the server picks one with a free slot. Patients cannot
  choose a time without a slot.
- Staff booking: `patientId`, `branchId`, `startsAt`, optional `optometristId`, `source`
  (`staff` or `walk_in`), `reason`, `notes`. Already `confirmed`. A walk-in can leave `startsAt` empty.
- Patient booking: always for themselves; `branchId`, `startsAt`, `reason`. Creates `pending`.
- Errors to show: `slot_taken`, `patient_busy` (the patient already has an overlapping visit),
  `booking_disabled` (403, branch has online booking off), `invalid_status`, `not_found`,
  `validation_failed`.
- Branch: staff and doctors only see their own branches (404 or 403 `branch_forbidden` otherwise);
  admin sees all. Lists take `branchId`, `date` or `from` and `to`, `optometristId`, `patientId`,
  `status`, plus `page` and `pageSize`.

### My appointments (patient)
`GET /me/appointments` returns only the signed-in patient's visits, so matching on name or record id
is not needed. The patient's record id, when needed, is `GET /me/patient`. `AuthUser.patientId`
(added to the mocks on 1 Dec) is mock-only: the real `/auth/me` does not send it.

### Decisions needed
1. **In exam.** Options: show Waiting until Done and drop the "In exam" step; or ask Renz for an
   `in_exam` status and a start-exam endpoint. The exam record (`POST /exams`, linked to the
   appointment) may be enough to infer it.
2. **Instant confirmation.** We decided online bookings confirm at once; the backend makes them
   `pending` until staff press Confirm. Options: staff confirm queue, or ask Renz to confirm online
   bookings automatically.
3. **2-visit cap for patients.** Not in the backend. Keep it in the frontend (a patient can bypass it
   by calling the API) or ask Renz to add it.
4. **Services.** The frontend's service buttons become the `reason` text, so no service-based length
   or reports. Decide whether `reason` is enough.
5. **Undo, Restore, Reopen.** Not possible against the real API (see above). Remove them, or ask Renz
   for reverse transitions.
6. **Cancel by whom.** Keep "Patient asked / Clinic had to / Other" by writing it into `reason`, or
   drop it.
7. **Wait time** ("waiting 12 min"): needs a check-in time from the backend.

## Is the testing backend ready? (probed 1 Dec 2026, no login)

`https://ocula-mu.vercel.app/api`: `health` answers `{status: ok, database: up}`. A 401 means the route
is deployed, a 404 means it is not.

| Deployed (401 without a token) | Not deployed (404) |
|---|---|
| branches, patients, appointments, appointments/slots, me/appointments, me/patient, schedules, exams, me/exams, prescriptions, products, inventory, settings, users, audit-logs | orders, payments, job-orders, recalls, notifications, reports |

`GET /catalog/products` is public and answers 200 with no items, so the testing database has no
products yet. Not checked: logged-in behaviour (no test accounts besides the seeded admin), CORS for
`ocula-testing.vercel.app`, and what data patients and appointments hold.

## Order of work
1. Settle the decisions above with Renz (one message).
2. Patients: replace the mock list and form with `/patients`, server paging and search.
3. Appointments: slots, booking, status actions; then My appointments on `/me/appointments`.
4. Remove each mock handler once its screen has switched.
