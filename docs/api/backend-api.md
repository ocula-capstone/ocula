# OCULA backend API — summary for the frontend

Staging: `https://ocula-mu.vercel.app/api` · Full, always-current reference with request/response shapes: **`/api/docs`** (Swagger).
This page is the overview: who can call what, the status flows and the error codes. Last updated Dec 24, 2026.

## Basics

| Topic | Rule |
|---|---|
| Base path | Every route starts with `/api`. |
| Auth | `Authorization: Bearer <accessToken>` on every route except the public ones (marked 🌐). Access tokens last **15 minutes**; get a new pair with `POST /auth/refresh { refreshToken }`. |
| Roles | `admin` (one account), `staff`, `optometrist`, `patient`. A wrong role → **403**. |
| Branches | Staff and optometrists only see and change data for **their own branches**. Another branch's record → **404**; writing to another branch → **403 `branch_forbidden`**. The admin sees everything. Patients, exams and prescriptions are shared across branches. |
| Errors | Always `{ "error": { "code": "snake_case", "message": "Readable text", "fields": { "field": "message" } } }`. `fields` only on validation errors. |
| Validation | **422 `validation_failed`** with `fields`. |
| Not logged in / expired | **401 `unauthorized`**. |
| Too many tries | **429 `too_many_attempts`** with a `Retry-After` header (seconds). |
| Lists | `?page=1&pageSize=20` (max 100) → `{ items, total, page, pageSize }`. `/me/*` lists return plain arrays (except notifications). |
| Money | JSON numbers in pesos, 2 decimals (`4500.5`). |
| Dates & times | Clinic time is **Manila**. Query `date`/`from`/`to` are Manila days `YYYY-MM-DD`. Timestamps are ISO with offset, e.g. `2026-12-08T09:30:00+08:00`. |
| Phones | Send any PH mobile format (`09171234567`, `9171234567`, `639171234567`, `+639171234567`; spaces, dashes, dots and brackets are fine); stored and returned as `+639XXXXXXXXX`. Phone search accepts the same formats. |
| Codes | Patients `P-000123`, orders `OR-000123`, job orders `JO-000123`. Searches accept `P-000123`, `000123` or `123`. |

## Auth & account

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/auth/login` 🌐 | anyone | `{ identifier (email or phone), password, portal?: "patient" \| "clinic", deviceToken? }`. **Patients** → `{ accessToken, refreshToken, user }`. **Clinic accounts** (staff, optometrist, admin) → `{ step: "code", challengeId, expiresIn: 300, sentTo: "m•••@gmail.com" }` and a 6-digit code by email, unless `deviceToken` is a remembered device (then tokens; never for admin). 401 `invalid_credentials` (wrong password, any portal), 403 `account_disabled`, 403 `wrong_portal` (right password, wrong sign-in page; counts toward the lockout), 403 `email_required` (clinic account with no email), 429 `too_many_attempts` after 5 fails/15 min per account or 10 wrong codes/15 min, 503 `mail_unavailable` (the email couldn't be sent, or the server has no mail settings; also on resend). Send `portal` from each sign-in page; leaving it out skips the portal check (old clients). |
| POST | `/auth/login/verify` 🌐 | anyone | `{ challengeId, code, rememberDevice? }` → `{ accessToken, refreshToken, user }`, plus `deviceToken` and `deviceTokenExpiresAt` (30 days) with `rememberDevice` (ignored for admin). Store `deviceToken` on the device and send it with later logins. The code works once and lasts 5 min. 400 `code_invalid` (`fields.code`, message says tries left), 400 `code_expired` (expired, used, or replaced by a newer sign-in: sign in again), 429 `too_many_attempts` (5 wrong codes close the challenge: sign in again), 403 `account_disabled`. |
| POST | `/auth/login/resend` 🌐 | anyone | `{ challengeId }` → a new code (the old one stops working; wrong tries still count), same answer shape as the code step. 30 s between sends (429 `too_many_attempts` + Retry-After), at most 3 resends (then 429: sign in again). 400 `code_expired` once the challenge is used, closed or older than 30 min. |
| POST | `/auth/register` 🌐 | anyone | New **patient** `{ fullName, phone, email?, password, birthDate, sex?, privacyConsent: true, companyId? }` → logged in + patient file. **`/register/company`** sends `companyId` from `GET /catalog/companies` (422 `fields.companyId` if it isn't a listed company); walk-ins leave it out. **`privacyConsent` must be `true`** (422 `fields.privacyConsent` otherwise): the Data Privacy Notice checkbox. 409 `phone_taken` / `email_taken`. 429 after 10 sign-ups/hour per network. |
| POST | `/auth/refresh` 🌐 | anyone | `{ refreshToken }` → new `{ accessToken, refreshToken, expiresIn }`; the old refresh token stops working. **30 s grace:** a token rotated less than 30 s ago may be sent again (lost response, two tabs at once) and gets another new pair in the **same session**; nothing is logged out. Reusing it **after 30 s**, or after logout/password change, → 401 `invalid_refresh_token` and that whole session is logged out. Always store the newest refresh token you receive. |
| POST | `/auth/logout` 🌐 | anyone | `{ refreshToken }`. |
| GET | `/auth/me` | logged in | `{ id, email, phone, fullName, role, mustChangePassword, branches }`. Show a banner when `mustChangePassword` (no forced redirect). |
| POST | `/auth/change-password` | logged in | `{ currentPassword, newPassword }`. Ends your other sessions and forgets remembered devices (password reset, disabling an account and a role change do too). |
| POST | `/auth/forgot-password` 🌐 | anyone | `{ email }` → always 202. Phone-only patients ask staff instead. |
| POST | `/auth/reset-password` 🌐 | anyone | `{ token, newPassword }` from the email link. |

## Admin

| Method | Path | Who | Notes |
|---|---|---|---|
| GET/POST | `/users` | admin | Staff and optometrists. Create returns a one-time `temporaryPassword`. |
| GET/PATCH | `/users/:id` | admin | Edit name, email, phone, role, branches, `isActive`. Email can be changed but not cleared (422 `fields.email`): it gets the sign-in code. |
| POST | `/users/:id/reset-password` | admin | New temporary password. |
| GET | `/branches` | logged in | Includes `onlineBookingEnabled`, `closingTime`. |
| PATCH | `/branches/:id` | admin | Name, address, phone, `onlineBookingEnabled`, `closingTime` (`"17:00"`). |
| GET / PATCH | `/settings` | clinic / admin | Clinic settings (recall interval, low-stock threshold, `travelMinutes` 0–180, default 30…). |
| GET | `/audit-logs` | admin | Who did what. |

## Patients

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/patients` | admin, staff, optometrist | Search name/phone/email/code; `homeBranchId` (one or several ids, comma-separated; files with no home branch are left out — send nothing to include them), `hasAccount`, **`hasCompany`** (`true` = company patients, `false` = walk-ins), **`companyId`**, `companyName` (older screens; matched ignoring case/punctuation). Each item has **`lastVisit`, `visitCount`, `balance`, `nextRecall`** (Manila day of the next open recall, or null). Filters `lastVisit=today\|7d\|30d`, `status=has_balance,overdue_recall,due_today` (one or several, comma-separated; **any** of them matches). Sort `sort=name\|recent\|balance\|next_recall`. |
| POST | `/patients` | admin, staff, optometrist | A file **without** a login (walk-in). Send `privacyConsent: true` when they signed the privacy form. |
| POST | `/patients/:id/consent` | admin, staff | Records that the patient agreed to the Data Privacy Notice (now, current version, you as recorder). Returns the file. |
| GET/PATCH | `/patients/:id` | admin, staff, optometrist | `""` clears a field. Company: send **`companyId`** (from `GET /companies`); `null`/`""` clears it. A typed `companyName` still works: it is matched to the list, and added if missing. |
| GET | `/patients/:id/history` | admin, staff, optometrist | **One call for the patient profile page.** `{ patient, summary, visits, exams, prescriptions, orders, recalls }`. `summary` = `{ visitCount, lastVisit, balance, nextRecall, lastExamAt, currentPrescriptionId }`. Each list is newest first, up to 100, and uses the same item shape as its own endpoint (`/appointments`, `/exams`, `/prescriptions`, `/orders` with payments + job order, `/recalls`). Covers **both branches** (each item has `branch`); exam drafts only from your own branches. Optometrists get `orders: null` and `summary.balance: null`. Every successful read is audit-logged as **`patient.view`** (who and which patient, no record contents), so call it only when someone opens the profile. |
| POST | `/patients/:id/portal-access` | admin, staff | Gives the file a login → one-time `temporaryPassword`. 409 `already_has_account`, `phone_taken`, `email_taken`. |
| POST | `/patients/:id/reset-password` | admin, staff | For patients without email. 409 `no_account`. |
| GET/PATCH | `/me/patient` | patient | Own file (no staff notes). Company: `companyId` from `GET /catalog/companies`; a typed `companyName` must match a listed company (422 "Ask the clinic staff to add it"). |

Every patient file has **`company`**: `{ id, name }` or `null` (walk-in). `companyName` (= `company.name`) stays for older screens.

Every patient file has **`consent`**: `null` (not agreed yet) or `{ at, version, recordedBy: { id, fullName } \| null }`. `recordedBy` is null when the patient agreed online.

## Companies & field work

Companies are a list (not typed text). Names that differ only in case, spaces or punctuation count as the same company ("ACME Corp." = "Acme Corp").

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/catalog/companies?search=acm` 🌐 | anyone | For `/register/company`: up to **5** `[{ id, name }]` containing the text, names starting with it first. 422 under **3 letters**. 429 `too_many_attempts` after 60 searches in 10 minutes per network. |
| GET | `/companies` | admin, staff, optometrist | Paged `{ id, name, patientCount, createdBy, createdAt, updatedAt }`. `search`, `sort=name\|patients` (most patients first). For the Patients page **Company** tab cards and the company pickers. |
| GET | `/companies/:id` | admin, staff, optometrist | One company with `patientCount`. |
| POST | `/companies` | admin, staff | `{ name }`: staff can add a missing company on site. **409 `company_exists`** with **`error.existing = { id, name }`** → offer "Use Acme Corp". |
| PATCH | `/companies/:id` | admin | Rename `{ name }`. 409 `company_exists`. |
| POST | `/companies/:id/merge` | admin | `{ intoId }`: moves this company's patients and field visits to `intoId`, deletes this one, returns the kept company. 422 `fields.intoId` (same or missing company). |
| DELETE | `/companies/:id` | admin | 204. Only with no patients and no field visits: **409 `company_in_use`** (merge it instead). |
| GET | `/field-work/queue?companyId&branchId?&date?` | admin, staff, optometrist | The **Field work** tab. Every patient linked to the company with that day's `queueStatus`: **`registered`** (not checked in) → **`waiting`** (checked in) → **`in_exam`** → **`done`** (exam_done/completed). `{ company, date, counts { registered, waiting, in_exam, done, total }, items [{ patient { id, code, fullName, phone, birthDate, sex, hasAccount }, queueStatus, appointment \| null }] }`. Order: in exam, waiting (by check-in time), registered, done. Default date today; `branchId` default = your branches. |
| POST | `/field-work/check-in` | admin, staff | `{ companyId, patientId, branchId, optometristId? }` → a **checked_in** appointment starting now, `source: "field_visit"`, `company` = the site. A file with no company is linked to it. 409 **`already_checked_in`** (once a day), 409 **`other_company`** (change the file's company first), 403 `branch_forbidden`. |

**Field-work day:** self-registered employees show as `registered`. Staff register people without phones with `POST /patients` + `companyId`, then **Check in**. The exam moves the visit on like any other (`in_exam` when the exam is started, `exam_done` when finalized; exams link with `appointmentId`).

## Schedules & appointments

**Appointment statuses:** `pending → confirmed → checked_in → in_exam → exam_done → completed`, plus `cancelled` and `no_show`.
- Online bookings start **pending** (staff press Confirm); staff bookings start **confirmed**; walk-ins can start **now**.
- **in_exam** and **exam_done** are automatic (see Exams). **Complete only from exam_done.**
- A nightly job (9 PM) marks pending/confirmed visits as **no_show** after each branch's `closingTime`, updates recalls and sends reminders for **tomorrow's** appointments.
- Wrong step → **409 `invalid_status`**.

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/schedules` | clinic | Weekly hours per optometrist + branch. |
| POST/PATCH/DELETE | `/schedules[/:id]` | admin, staff | `{ optometristId, branchId, dayOfWeek 0–6, startTime "09:00", endTime "17:00", slotMinutes 15\|20\|30\|45\|60, isActive }`. 409 `schedule_overlap` only for overlaps **at the same branch**; overlapping hours at the other branch are allowed (e.g. an on-request Pasay morning vs a Taguig day) and whichever is booked first wins. |
| GET | `/schedule-changes?date\|from&to&branchId` | clinic | One-date doctor changes, from today on by default. Item: `{ id, date, branch, optometrist (covers), replaces (away), reason, movedAppointments, createdAt }`. |
| POST | `/schedule-changes` | admin, staff | `{ date, branchId, optometristId, replacesId, reason? }`: on that date the covering doctor gets the away doctor's slots at that branch, and his pending/confirmed visits there move to her (same time; patients get an `appointment_rescheduled` "Doctor changed" notice). 409 `covering_doctor_busy` (nothing moves), 409 `schedule_change_exists`; 422 if the away doctor has no hours there that day or the date is past. |
| DELETE | `/schedule-changes/:id` | admin, staff | Undo (today or later): the hours and the moved visits go back. 409 `replaced_doctor_busy`. |
| GET | `/appointments/slots?branchId&date&optometristId?` | logged in | Each optometrist's slots with `available` (doctor changes for that date applied). **Travel time:** a doctor's visit at one branch makes their slots at the other branch unavailable for `travelMinutes` before and after it (Pasay 9:00–9:30 → Taguig from 10:00). Staff bookings follow the same rule (409 `slot_taken`). Patients get 403 `booking_disabled` if the branch's online booking is off. |
| GET | `/appointments` | clinic | Filters: `date` or `from`/`to`, `branchId`, `optometristId`, `patientId`, **`status=pending,confirmed`** (one or many), **`open=true`** (not completed/cancelled/no-show). Each item has **`source`** (`online`, `walk_in`, `staff`, **`field_visit`**) and **`company`** (`{ id, name }` for field visits, else null). Each item's `patient` has **`hasAccount`** (true = has a login, so the app already reminds them), plus **`lastContactedAt`** and **`contactedBy { id, fullName }`** (null until staff call; always null for patients). |
| GET | `/appointments/:id` | clinic | |
| POST | `/appointments` | patient, staff, admin | Patient: `{ branchId, startsAt, optometristId?, reason? }` into an open slot. Staff: add `patientId`; `source: "walk_in"` may leave out `startsAt`. Errors: `slot_taken`, `patient_busy`, `booking_disabled`, **`too_many_upcoming`** (online patients max 2 upcoming pending/confirmed). |
| PATCH | `/appointments/:id/reschedule` | patient (own), staff, admin | `{ startsAt, optometristId? }`. |
| POST | `/appointments/:id/cancel` | patient (own), staff, admin | `{ reason?, cancelledBy? }` → `cancelReason`, `cancelledBy`. `cancelledBy` = `patient` \| `clinic` \| `other`; staff default `clinic`; a patient cancelling in the app is always `patient`. Older cancels have `cancelledBy: null`. |
| POST | `/appointments/:id/contacted` | staff, admin | "Called" mark for the To call list: sets `lastContactedAt` = now and `contactedBy` = you; returns the appointment. 409 `invalid_status` if completed, cancelled or no-show. |
| POST | `/appointments/:id/confirm` | staff, admin | pending → confirmed. |
| POST | `/appointments/:id/check-in` | staff, admin | Same Manila day only. |
| POST | `/appointments/:id/complete` | staff, admin, optometrist | Only from `exam_done`. |
| POST | `/appointments/:id/no-show` | staff, admin | After the start time. |
| POST | `/appointments/:id/undo-no-show` | admin | The patient did come: `no_show` → **`checked_in`** (Waiting), on any day. 409 `invalid_status` (not a no-show), 409 `patient_busy` (they already have another visit at that time). |
| POST | `/appointments/mark-no-shows` | admin | Runs the nightly no-show job now. |
| GET | `/me/appointments` | patient | `{ upcoming, past }`, no staff notes. |

## Exams & prescriptions

- Staff **and** optometrists at the exam's branch create, edit and finalize exams and upload the photo. Drafts are visible to the admin and to that branch's staff/optometrists; final exams to every clinic user.
- Staff must send **`optometristId`** (exam) / **`prescribedById`** (prescription): an active optometrist at that branch. Optometrists default to themselves.
- The **exam** holds the machine reading; the **prescription** holds the final numbers.
- **Corrections** to final exams and prescriptions are audit-logged as `exam.update` / `prescription.update` with `data: { field: { from, to } }`. (Draft edits log `data: { fields: [...] }`.)
- Starting the exam (`POST /exams` with an `appointmentId`, even with no readings yet) → visit **in_exam**. Saving the final prescription (or finalizing) → exam **final** + visit **exam_done**.
- Refraction (minus-cylinder): sphere ±30 and cylinder −10…0 in 0.25 steps; axis 1–180 required when cylinder ≠ 0; add +0.75…+4.00; PD 50–75; VA ≤ 20 chars.

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/exams` | staff, optometrist | `{ patientId, branchId, appointmentId?, optometristId?, chiefComplaint?, readings… }`. Appointment must be checked in, same patient/branch, one exam each (409 `appointment_has_exam`). |
| GET | `/exams` | clinic | `patientId`, `branchId`, `optometristId`, `status`, `from`/`to`. |
| GET | `/exams/:id` | clinic | Response has `createdBy`, `updatedBy`. |
| PATCH | `/exams/:id` | staff, optometrist; **final: optometrist, admin** | Drafts: staff and optometrists. **Final exams:** optometrists at the exam's branch and the admin; same body, stays final, both spheres must stay filled. Prescriptions already issued keep their own numbers (fix those with `PATCH /prescriptions/:id`). 409 `exam_final` (staff), 403 `branch_forbidden`, 403 `forbidden` (admin on a draft). |
| DELETE | `/exams/:id` | staff, optometrist | Drafts only (409 `exam_final`). The visit goes from `in_exam` back to **`checked_in`** (Waiting), so a new exam can be started. |
| POST | `/exams/:id/finalize` | staff, optometrist | Needs both spheres. Optional `{ createPrescription, type, expiresAt, notes, prescribedById }`. |
| POST | `/exams/:id/image/upload-url` | staff, optometrist | `{ contentType: image/jpeg\|png\|webp }` → `{ path, uploadUrl, … }`. Then `PUT` the file to `uploadUrl` (straight to Supabase), then `PUT /exams/:id/image { path }`. Max 10 MB. |
| GET/DELETE | `/exams/:id/image` | clinic / staff, optometrist | GET → `{ url, expiresIn: 300 }`. 404 `no_image`, 503 `storage_unavailable`. |
| POST | `/prescriptions` | staff, optometrist | **Final Rx for an exam:** `{ examId, prescribedById?, type?, expiresAt?, notes?, final numbers? }` (numbers left out are copied from the exam). **Outside Rx:** `{ patientId, type, numbers… }`. Response: `issuedBy` (typed by), `prescribedBy` (doctor). |
| PATCH | `/prescriptions/:id` | optometrist, admin | Correct a mistake; send only what changes: numbers, `type`, `expiresAt`, `notes`, `prescribedById`. `null` clears a number, `notes` or `expiresAt`; both spheres must stay filled. Does not change the exam. 403 `branch_forbidden` (exam from a branch you don't work at), 404, 422. |
| GET | `/prescriptions[/:id]` | clinic | `patientId`, `examId`. |
| GET | `/me/exams` | patient | Final exams only. |
| GET | `/me/prescriptions` | patient | Newest first, `isExpired`, `prescribedBy` (name), notes. |
| POST | `/exams/:id/ocr` | staff, optometrist | **Reads the attached slip photo** (lensmeter or auto-refractor printout) and fills the **empty** readings: `od/osSphere`, `od/osCylinder` + `od/osAxis` (together), `od/osAdd`, `pd`. **Never overwrites** a typed value. Sets `source: "ocr"`; `ocrRaw` = `{ provider, model, readAt, device, text, od, os, pd, filled[], kept[] }` (prism is only in `ocrRaw` for now). Plus-cylinder slips are converted to minus cylinder. Returns the exam. Errors: 409 `exam_final`; 422 `no_image` (attach a photo first), 422 `ocr_failed` (nothing readable: retake the photo); 503 `ocr_unavailable` (not set up), 503 `ocr_busy` (Gemini busy, slow (no answer in 25 s) or free limit reached, even after a retry and the fallback model: try again later). A slow answer skips the retry and goes to the fallback; the whole read gives up within **50 s**, so the request always answers within Vercel's 60 s. Usually answers in 1–5 s; 502 `ocr_error`. Staff always check the numbers before finalizing. |

## Products & inventory

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/catalog/optometrists` 🌐 | anyone | Public Doctors page: active optometrists `[{ id, fullName, branches[{ id, code, name }] }]`. No phone or email. |
| GET | `/catalog/products` 🌐 | anyone | Public frames/services page: active only, no cost, `availability[{ branch, inStock }]`. `search`, `category`, `branchId` (in stock at that branch; **services and lenses always show**, with `stocked: false` and `availability: []`). |
| GET | `/products[/:id]` | clinic | With stock at your branches. `cost` only for admin and optometrists. **Services and lenses** have `stocked: false`, `stock: []`. |
| POST/PATCH | `/products[/:id]` | admin, **staff**, optometrist | SKU unique (409 `sku_taken`), `isActive:false` to retire. Categories: `frame`, **`shades`**, `lens`, `contact_lens`, `accessory`, `solution`, `service`. Shades keep the same frame details as frames (`frame` object). **`cost`: admin and optometrists only**; staff sending `cost` (even `null`) → 422 `fields.cost`, and staff never get `cost` back. **PATCH `category`** may only switch between `frame` and `shades` (anything else → 422 `fields.category`). |
| GET | `/inventory` | admin, staff, optometrist | `branchId`, `search`, `category`, **`lowStock=true`**. Only stocked products: **services and lenses never show** (lenses are ordered from the lab per job). |
| POST | `/inventory/receive` · `/adjust` · `/transfer` | admin, staff, optometrist | Adjust needs a `reason`. Transfer = from your branch to the other in one step. 409 `insufficient_stock`, `not_stocked` (services and lenses), `product_inactive`. |
| PUT | `/inventory/reorder-level` | admin, staff, optometrist | `{ branchId, productId, reorderLevel }`. |
| GET | `/inventory/movements` | admin, staff, optometrist | Stock history. |

## Orders, payments & job orders

**Order:** `draft → confirmed → completed` (+ `cancelled`). Completed is automatic when fully paid **and** glasses released (or no job order).
**Job order:** `pending → at_lab → ready → released` (+ `cancelled`). Release only with **zero balance**.

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/orders` | admin, staff | `status`, `patientId`, `branchId`, `from`/`to`, `search` (OR number), **`withBalance=true`**, **`paid=true`** (confirmed/completed with nothing owed; `paid=false` = owing). |
| POST | `/orders` | admin, staff | Draft `{ patientId, branchId, items:[{ productId, quantity, lensOptions? }], discount?, discountType?, discountReference?, prescriptionId?, notes? }`. Prices come from the product list. **Typed lines** (e.g. a repair, no product): `{ description, unitPrice, quantity }` with no `productId` (or `productId: null`): `description` 3–120 characters, `unitPrice` > 0 (2 decimals); no stock, no `lensOptions` (422 `items.N.lensOptions`). A product line with `description`/`unitPrice` → 422. Items return **`product: null` + `description`** for typed lines (`description: null` on product lines). **`discountType`** = `senior` \| `pwd` \| `promo` \| `other` (a discount sent without a type is saved as `other`; no discount → `null`); **`discountReference`** = senior/PWD ID no. or promo code. **`lensOptions`** (lens items only, else 422) = any of `single_vision`, `double_vista`, `progressive`, `reading`, `photochromic`, `transition`, `anti_radiation`, `anti_uv`, `blue_cut`: the patient's choice, **no price of its own** (an option that costs extra = a priced product line). Orders return `discountType`, `discountReference`, `items[].lensOptions`, `refunded`, `refunds[]`, `confirmedAt`, `cancelledAt`; **`amountPaid` = paid − refunded**. |
| PATCH | `/orders/:id` | admin, staff | Drafts only (409 `order_not_draft`). Sending `items` replaces the list (typed lines too). Same discount and lens fields as create. |
| POST | `/orders/:id/confirm` | admin, staff | Takes stock out (409 `insufficient_stock`); services, lenses and typed lines have no stock. `{ createJobOrder?, lab?, promisedDate?, notes? }`. |
| POST | `/orders/:id/cancel` | admin, staff | `{ reason, refundMethod?, refundReference? }`. Confirmed orders return stock. If money was kept, send **`refundMethod`** to refund all of it and cancel in one step; without it → 409 `has_payments`. 409 `job_released`. |
| POST | `/orders/:id/refunds` | admin, staff | **Give money back** on a confirmed order: `{ amount, method, reference?, reason }` (reference required for GCash, card, salary deduction). 409 `refund_too_large` (more than was kept), `invalid_status`. Returns the order. |
| POST | `/orders/:id/payments` | admin, staff | `{ amount, method: cash\|gcash\|card\|salary_deduction, reference? }` (reference required for GCash/card; **company or employee no.** for salary deduction). 409 `order_not_confirmed`, `overpayment`. |
| POST | `/orders/:id/job-order` | admin, staff | For a confirmed order without one. 409 `job_order_exists`. |
| GET/PATCH | `/job-orders[/:id]` | admin, staff | Edit `lab`, `promisedDate`, `notes`. List filters: `branchId`, `status`, `search` (JO number), **`releasedFrom`** (Manila date: released on or after it), **`sort=createdAt\|releasedAt`** (`releasedAt` = last released first, not yet released at the end; default `createdAt`, newest first). |
| POST | `/job-orders/:id/status` | admin, staff | `{ status: at_lab\|ready }`. Ready notifies the patient. |
| POST | `/job-orders/:id/contacted` | admin, staff | "Called" mark (e.g. glasses ready): sets `lastContactedAt` and `contactedBy`. 409 `invalid_status` if released or cancelled. Job orders (and orders) also return `patient.hasAccount` and **`patient.phone`** (for the call button); job orders return `lastContactedAt` + `contactedBy` (not shown in `/me/orders`). |
| POST | `/job-orders/:id/release` | admin, staff | 409 `balance_due`. |
| GET | `/me/orders` | patient | Own non-draft orders, payments, balance, job order stage. |

## Recalls (CRM)

A patient is due for a checkup **`recallIntervalMonths` (default 12) after their last final exam**. One open recall per patient; a newer exam replaces it. Statuses: `pending → notified → booked | dismissed`.
- **notified**: the patient got the "Time for your eye checkup" notification (patients with a login, once, when due within `recallWindowDays`), or staff marked that they called.
- **booked**: set automatically when the patient has an upcoming pending/confirmed appointment, or by staff.
- The nightly job keeps recalls up to date; the admin can run it now.

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/recalls` | admin, staff, optometrist | The call list. Default: open (`pending,notified`) and overdue or due within the window. `due=overdue\|today\|upcoming\|all`, `status=pending,notified,…`, `branchId`, `search` (name or phone). Item: `{ id, patient { id, code, fullName, phone, email, hasAccount }, branch, dueDate, daysOverdue, reason, status, lastContactedAt }`. |
| POST | `/recalls/:id/contacted` · `/booked` · `/dismiss` | admin, staff | Dismiss takes `{ reason? }`. Closed recalls → 409 `invalid_status`. `contacted` also sets **`contactedBy { id, fullName }`** (returned on every recall; null for app reminders). **Booking an appointment** (online or by staff) marks the patient's open recall **booked right away**. |
| POST | `/recalls/run` | admin | Update recalls and notify due patients now. |

## Notifications

**For patients:** created when staff **confirm, cancel or reschedule** an appointment, the day **before an appointment** (reminder), when a **checkup is due**, and when **glasses are ready** (email too if the patient has one).

**For staff** (that branch's staff + every admin; in-app only, no email):
- `online_booking`: a patient booked online ("New online booking") or moved their own booking. `data`: `{ appointmentId, patientId, branchId }`.
- `low_stock`: a sale or adjustment just took a product to its reorder level or below (once, not on every sale after). `data`: `{ productId, branchId }`.
- `recalls_due`: nightly summary per branch, "N patients are due for a checkup call on Tue, Dec 15 (M already overdue)". At most once a day per branch. `data`: `{ branchId, date, due, overdue }` (numbers as strings).

The app polls.

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/me/notifications` | logged in | `?unread=true`, paginated. Item: `{ id, type, title, body, data, readAt, createdAt }`. Types: `appointment_confirmed`, `appointment_cancelled`, `appointment_rescheduled`, `appointment_reminder`, `recall_due`, `job_order_ready`, and for staff `online_booking`, `low_stock`, `recalls_due`. `data` has `appointmentId` / `recallId` / `orderId` / `jobOrderId` / `productId` / `branchId`. |
| GET | `/me/notifications/unread-count` | logged in | `{ count }` for the bell. |
| POST | `/me/notifications/:id/read` · `/read-all` | logged in | |

## End-of-day report

One report per branch per day (Manila). **Admin, staff and doctors all see the money** (clinic decision, Dec 10). The nightly job (9 PM) saves today's report for every branch; staff can save it earlier, and saving again replaces it.

Report data: `{ branch, date, visits { total, seen, walkIns, online, fieldVisits, byStatus { pending, confirmed, checked_in, in_exam, exam_done, completed, cancelled, no_show }, unfinished [{ id, startsAt, status, patient { id, code, fullName }, optometrist }] }, exams { finalized, drafts, byOptometrist [{ id, fullName, count }] }, newPatients, ordersConfirmed, jobOrders { pending, atLab, ready, releasedToday, overdue }, stock { movements, low [{ productId, sku, name, quantity, reorderLevel, out }] }, money { sales, discounts, payments, byMethod { cash, gcash, card, salary_deduction } } }`.
- `visits.total` = booked and not cancelled/no-show; `seen` = completed; `unfinished` = still open (staff close or fix these).
- `ordersConfirmed` / `money.sales` = orders **confirmed** that day; `money.payments` = payments **received** that day.
- `jobOrders` and `stock.low` are as of now (not that day).

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/reports/eod/preview?branchId&date?` | admin, staff, optometrist | The day as it is now (default today). Optometrists see only **their own** visits and exams. 422 for a future date. |
| POST | `/reports/eod` | admin, staff | `{ branchId, date? }` → `{ id, branch, date, generatedAt, generatedBy (null = nightly job), data }`. |
| GET | `/reports/eod?branchId&from&to` | admin, staff, optometrist | Saved reports, newest first (up to 90). Each has **`checkedBy { id, fullName }`** and **`checkedAt`** (null until approved). |
| POST | `/reports/eod/:id/check` | admin, staff, optometrist | Approve the saved day (sets `checkedBy`, `checkedAt`). **Saving the day again keeps the approval** (the 9 PM nightly save included); a new day starts unchecked. |
| GET | `/reports/eod/:id` | admin, staff, optometrist | One saved report. |

## Revenue report

`GET /reports/revenue?branchId&date?` — admin, staff, optometrist (403 for patients; other branch 403 `branch_forbidden`; future date 422). Worked out live; PHP.

```
{ reportNo: "EOD-PASAY-20261214", branch { id, code, name }, date, generatedAt, generatedBy: string | null,
  sales { gross, discounts, net, orders, cancelled { count, amount }, refunds { count, amount } },
  items [{ productId, name, category, quantity, unitPrice, amount }],   // one row per product and price, before discounts;
                                                                        // typed lines: productId null, category null, name = description (listed last)
  discountsByType [{ type: senior|pwd|promo|other, count, amount }],     // always all 4
  collections { total, count, byMethod [{ method: cash|gcash|card|salary_deduction, count, amount }] },
  receivables { opening, newCredit, collectedOnEarlier, closing, aging { current, days31to60, days61to90, over90 } } }
```
- `sales` and `items` = orders **confirmed** that day; `cancelled` = orders cancelled that day; `refunds` = money given back that day.
- `collections` = payments received that day on any order.
- `receivables`: `opening`/`closing` = owed at the start/end of the day; `newCredit` = still owed at day's end on today's orders; `collectedOnEarlier` = paid today on older orders; `aging` = the closing balance by days since each order was confirmed (0–30, 31–60, 61–90, 90+).

## Coming next

Additional feature: **frame recommendation**.

## Test accounts (staging)

Demo staff (Pasay) `09170000001`, demo staff (Taguig) `09170000002`, demo doctor `09170000003` (both branches; Mon–Sat 9–5 at Pasay), demo patient `09170000004`; sign in with the phone. Their emails are plus addresses on the team's demo inbox (`DEMO_INBOX`, e.g. `team+demo.staff@gmail.com`), so the sign-in codes for staff and doctors arrive there. The password is shared privately; never commit it.
