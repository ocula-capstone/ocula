# Real API coverage: frontend calls against backend routes

Rewritten 21 Dec 2026 from a read of `frontend/src/api/*.ts` and the controllers in `backend/src` on
`origin/develop` (route level only: query params and body fields are in `docs/api/backend-api.md`
and Swagger at `/api/docs`). Replaces the 1 Dec Patients/Appointments field map, which those
screens have since switched past. Updated 24 Dec for backend PR #131 (corrections, undo no-show,
patient.view in the audit log).

Every request goes through `src/api/client.ts` to `VITE_API_URL`/api. The fake server
(`src/mocks/handlers.ts`) only answers in tests and in dev with `VITE_USE_MOCKS=true`; it mirrors the
same routes.

## Screens on the real API

Every route these `api/` files call exists on the backend.

| Screen (route) | `api/` file | Backend routes called |
|---|---|---|
| Login, register, forgot/reset/change password | `auth.ts` | `/auth/*` (all ten) |
| Branch switcher, Branches (admin) | `branches.ts` | `GET /branches`, `PATCH /branches/:id` |
| Appointments, Doctor schedule, My appointments, booking and walk-in | `appointments.ts` | `/appointments` list/create, `slots`, `:id/reschedule`, `:id/cancel`, `:id/contacted`, `:id/confirm`, `check-in`, `complete`, `no-show`, `undo-no-show` (admin), `mark-no-shows`; `GET /me/appointments` |
| Patient records, Patient profile | `patients.ts` | `/patients` list/create, `PATCH /patients/:id`, `:id/history`, `:id/portal-access`, `:id/reset-password` |
| Auto-refractor, exams and prescriptions on the profile | `exams.ts` | `/exams` list/create, `PATCH`/`DELETE /exams/:id` (PATCH on a final exam: optometrist, admin), `:id/image/upload-url`, `PUT`/`GET :id/image`, `:id/ocr`; `POST /prescriptions`, `PATCH /prescriptions/:id` (optometrist, admin) |
| Billing, My orders | `orders.ts` | `/orders` list/create, `GET`/`PATCH /orders/:id`, `:id/confirm`, `:id/cancel`, `:id/payments`, `:id/refunds`; `GET /me/orders` |
| Job orders | `jobOrders.ts` | `GET /job-orders`, `:id/status`, `:id/release`, `:id/contacted` |
| Inventory | `inventory.ts`, `products.ts` | `/inventory`, `movements`, `receive`, `adjust`, `transfer`, `reorder-level`; `/products` list/create, `GET`/`PATCH /products/:id` |
| Recalls | `recalls.ts` | `GET /recalls`, `run`, `:id/contacted`, `:id/booked`, `:id/dismiss` |
| Reports, EOD print | `reports.ts` | `GET /reports/revenue`; `/reports/eod` list/save, `:id/check` |
| Doctor hours | `schedules.ts`, `scheduleChanges.ts`, `catalog.ts` | `/schedules` CRUD; `/schedule-changes` list/create/delete; `GET /catalog/optometrists` |
| Companies (admin) | `companies.ts` | `/companies` list/create, `PATCH`/`DELETE :id`, `:id/merge` |
| Users (admin) | `users.ts` | `/users` list/create, `PATCH /users/:id`, `:id/reset-password` |
| Audit log (admin) | `audit.ts` | `GET /audit-logs` |
| Settings | `settings.ts` | `GET`/`PATCH /settings` |
| Notifications | `notifications.ts` | `/me/notifications`, `unread-count`, `:id/read`, `read-all` |
| Staff, admin and doctor dashboards | reuse the hooks above | |
| Patient dashboard, My records, Settings "Your details" | `patients.ts`, `exams.ts` | `GET/PATCH /me/patient`, `GET /me/exams`, `GET /me/prescriptions` |
| Companies (admin), Patient records Company tab | `companies.ts`, `patients.ts` | `/companies` list/create/rename/merge/remove; `GET /patients?companyId=&hasCompany=` |
| Field work (Appointments tab) | `fieldWork.ts` | `GET /field-work/queue`, `POST /field-work/check-in` |
| Company sign-up (`/register/company`) | `catalog.ts`, `auth.ts` | `GET /catalog/companies`; `POST /auth/register` with `companyId` |
| Public `/doctors`, `/branches` (no sign-in) | `catalog.ts` | `GET /catalog/optometrists` |

## Screens with no server data

| Screen | Data source |
|---|---|
| Frame finder (`/staff/frame-finder`, `/me/frame-finder`) | Local only; no backend route. |
| Home, `/services`, `/privacy` | Static (`/services` lists the booking's `SERVICES`); team text marked as coming soon. |

## Backend routes with no screen

- `GET /prescriptions`, `GET /prescriptions/:id`
- `GET /exams/:id`, `DELETE /exams/:id/image`, `POST /exams/:id/finalize`
- `GET /patients/:id`, `POST /patients/:id/consent`
- `GET /appointments/:id`
- `POST /orders/:id/job-order`, `GET /job-orders/:id`, `PATCH /job-orders/:id`
- `GET /catalog/products` (the public Frames page was removed)
- `GET /reports/eod/preview`, `GET /reports/eod/:id`
- `GET /companies/:id`
- `GET /users/:id`
- `GET /health`, `GET /cron/daily` (infrastructure, not for screens)
