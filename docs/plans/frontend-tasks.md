# OCULA frontend: every task, grouped by area

Written 3 Dec 2026 from a scan of every frontend screen against the backend
(`docs/api/backend-api.md`, Swagger at `ocula-mu.vercel.app/api/docs`), the roadmap, the 27 Nov
backlog note, the code audit (ponytail-audit) and the shortcut ledger (ponytail-debt). Regrouped by
area on 7 Dec 2026.

Deadline: everything done by **31 Dec 2026**. January is data gathering (bug fixes only). Defense
**24 Feb 2027**.

**How to read it:** tasks are grouped by area, so everything connected sits together; within an area
the most important comes first. Task numbers never change (commits and notes refer to them); a new
task gets the next free number. ⏳ = waits on Renz. "Phase" = `docs/plans/frontend-roadmap.md`.
Functionality comes first; UI and design work waits in "Set aside" at the end until the design is
settled (decided 5 Dec 2026).

## Next up (functionality, in order)

1. CRM: #31 Notifications and #75 the "To call" list (#14 and #30 done).
2. Patients: #15 Book from the patient list, #20 New patient form, #21 Walk-in form.
3. Exams: #17 Doctor Exams page, #18 Doctor Schedule page, #19 Outside prescription.
4. Orders and glasses: #32 Billing, #33 Job orders, #34 Inventory.
5. Patient side: #23 dashboard, #24 My records, #28 My orders; then dashboards (#39, #40) and admin.

## 1. Sign-in and accounts

- [x] Login (email or phone), register, forgot and reset password, forced change-password page; role
      guards and the four signed-in shells.
- [x] **1. Two tabs can sign the user out.** The refresh is shared between tabs (`navigator.locks`).
- [x] **2. Signing out in one tab signs out the others** (`storage` event).
- [x] **3. Any code error showed "You're offline".** A failed `fetch` is its own network error.
- [ ] **25. Register: email optional**, matching the backend and our decision.
- [ ] **26. Consent checkbox** on Register and on the staff new-patient form (#20), and a **Privacy
      Policy page** linked from both. Text from the team and adviser (placeholder until supplied).
- [ ] **29. Patients edit their own details** (address, occupation, email) in Settings
      (`PATCH /me/patient`). Settings now says to ask the clinic admin.
- [ ] **64. 30-minute idle logout** for admin, staff and doctors (not patients).
- [ ] **69. Google sign-in and recovery-code reset** (Phase 14). ⏳ Needs Renz's endpoints and the
      Google client ID.

## 2. Patients

- [x] **4. Patient search waits until typing pauses** (about 300 ms).
- [x] **5. Patients list finished** on the real API: search, filters (including Overdue recall and Due
      today), sorts, paging; Last visit and Sort by take several picks, rows grouped by the picks.
- [x] **6. Corporate clients: decided.** A companies table, a company search field, two register
      pages, Patients tabs All / Walk-in / Company, and a Field work tab on Appointments. Design in
      `frontend-roadmap.md` ("Company field work"). ⏳ Building it waits on Renz's companies endpoints.
- [ ] **15. "Book" on the patient list books that patient.** Today it only opens Appointments
      (shortcut in `features/patients/format.ts`); open the booking window with the patient filled in.
- [ ] **20. New patient form** (`POST /patients`): required birth date, consent (#26), optional login
      (`/patients/:id/portal-access`, temporary password shown once). Also unblocks "New patient" in
      the booking window.
- [ ] **21. Walk-in form:** "Add walk-in" creates a patient file and a walk-in visit
      (`source: walk_in`).
- The patient record page is part of CRM: see #14.

## 3. Appointments and booking

- [x] **8. Staff Appointments on the real API** (Phase 2). Statuses: pending → Pending,
      confirmed → Booked, checked_in → Waiting, in_exam → In exam, exam_done → Exam done,
      completed, cancelled, no_show.
      - **Part 1 (3 Dec):** the list and the step buttons (Confirm, Check in, Complete, No-show,
        Cancel with who cancelled), used by Appointments, both dashboards, the end-of-day report and
        the Auto-refractor.
      - **Part 2 (5 Dec, PR #75):** staff Book, Reschedule and Rebook on the free times from
        `/appointments/slots` with a Doctor menu; free-time rows in the one-day list.
- [x] **9. "Needs confirming" group** with a Confirm button for online bookings.
- [x] **10. Cancelling:** no Undo (the backend cannot un-cancel); only Pending and Booked can be
      cancelled; a patient's cancel asks first.
- [x] **11. "Add to recalls" removed** from the ⋯ menu (recalls come from the server), and the
      duplicate "Open records" menu dropped.
- [x] **12. Patient booking and My appointments on the real API** (5 Dec): `POST /appointments`,
      `/me/appointments`, Pending pill, "The clinic will confirm your visit", server errors
      `slot_taken`, `patient_busy`, `booking_disabled`, `too_many_upcoming`.
- [ ] **27. Patient cancel toast wording:** "Your visit was cancelled" for patients.
- [ ] **35. Optometrist schedules** (admin and staff, new screen): each doctor's weekly hours per
      branch and slot length (`/schedules`, `409 schedule_overlap`). Free booking times come from these.
      Also the "Doctor today" picker once Renz adds per-date changes.
- [ ] **36. Branch menu in the booking window for staff and admin** (patients already have one):
      decide whether staff book only at the branch they are working in.
- Appointment reminders ("Appointment tomorrow") are part of CRM: see #31 and #75.

## 4. Exams and prescriptions

- [x] **13. Exams and prescriptions on the Auto-refractor** (6 Dec): Start exam (`POST /exams`) and the
      final prescription (`POST /prescriptions`); visits move to In exam and Exam done by themselves.
      Sphere, cylinder, axis, add and PD; plus cylinder saved in minus form; boxes tidy themselves
      ("1" → +1.00, "-350" → -3.50); each refused number shows under its box. Exams still under
      review from an earlier day stay listed.
- [x] **16. Slip photo** (6 Dec): taken or uploaded on Start exam or later, shown beside the numbers in
      the final prescription.
- [ ] **52. OCR:** the slip photo fills the exam's boxes by itself (staff check them before the final
      prescription), and a photo of a paper prescription opens as a draft exam. ⏳ OCR not built on the
      backend; asked Renz 6 Dec for `POST /exams/:id/ocr` (or reading inside `PUT /exams/:id/image`).
- [ ] **17. Doctor Exams page** (`/doctor/exams`, new): the doctor's drafts and today's final exams,
      open one to edit or finalize (`GET /exams`, `PATCH /exams/:id`, `POST /exams/:id/finalize`).
- [ ] **18. Doctor Schedule page** (`/doctor/schedule`, new): the doctor's own day and week, and
      starting the exam from a checked-in visit.
- [ ] **19. Outside prescription:** staff add a prescription brought from another clinic
      (`POST /prescriptions` with `patientId`), from the patient record page (#14).
- [ ] **24. My records on real data** (patients): final exams and prescriptions (`/me/exams`,
      `/me/prescriptions`), expired prescriptions marked.

## 5. CRM: keeping patients coming back

The backend does the tracking and the messages by itself; the frontend shows them and gives staff
their call lists. Messages go in the app and by email when the patient has one (no SMS: out of
scope). A patient with no login gets no message, so staff phone them (#75).

**Part 1: Recalls (yearly checkups)**

- [x] **30. Recalls on the real API** (Phase 9, done 7 Dec). The server does not close a recall when
      a visit is booked (only its nightly job does), so booking from a recall calls `/booked` itself
      (fixed 8 Dec; a separate Mark booked button is not needed). A patient is due for a checkup
      `recallIntervalMonths` (default 12) after their last final exam; statuses
      pending → notified → booked | dismissed; the nightly job keeps the list up to date and notifies
      patients with a login once when due.
      - **Call list** (`GET /recalls`): due filter (overdue, today, upcoming, all), status, branch,
        search by name or phone; each row shows due date, days overdue, the reason, phone (tap to
        call), whether the patient has a login, and when they were last contacted.
      - **Actions:** Mark contacted (`/contacted`), Book an appointment from the recall (the booking
        window with the patient filled in; saving the visit closes the recall as booked), Dismiss with a reason (`/dismiss`); a closed recall answers 409
        `invalid_status`.
      - **Overdue badge** in the menu, and the staff dashboard's "Overdue recalls" (#39), from the
        server's overdue total.

**Part 2: The patient record (the whole history in one place)**

- [x] **14. Patient record page for staff and doctors** (Phase 1, new): clicking a patient in
      Patients (staff) or Patient records (doctor) opens their own record (`/staff/patients/:id`,
      `/doctor/patients/:id`). Renz's single call `GET /patients/:id/history` (live on staging):
      `{ patient, summary, visits, exams, prescriptions, orders, recalls }`, newest first, up to 100
      each, both branches; optometrists get `orders: null` and `summary.balance: null`. It shows:
      - details and contact, edit for staff (`PATCH /patients/:id`), reset password and give a login
        (`/reset-password`, `/portal-access`);
      - **prescriptions**: current one first, then history, who prescribed, the date, expired ones
        marked, print, and "Add outside prescription" (#19);
      - **exams**: drafts and final exams with their readings; doctors open and finalize from here;
      - **visits**: upcoming and past, with "Book an appointment" for this patient;
      - **orders and balance**: orders, payments and job order stage;
      - **recall**: next checkup date and status, with the Recalls actions (#30).
      Phone layout: the sections stack, prescriptions first.
      - **Part 1 (7 Dec):** the read-only page, opened from a name, row or card in the patient list
        (`api/orders.ts` added for the order conversion).
      - **Part 2 (7 Dec):** the actions: edit details, reset password, give a login, book for this
        patient, the recall buttons, the doctor's finalize link; "Open records" on Appointments
        opens this page.

**Part 3: Reminders and pickup notices**

- [ ] **31. Notifications** (Phase 9): the bell count (`/me/notifications/unread-count`) and the
      notifications page (now a placeholder) for every role: list, unread dot, mark read, read all,
      tap opens the linked visit, recall or order. What the server sends by itself:
      - **Appointment tomorrow** (nightly, to every patient with a visit the next day; "the clinic still
        has to confirm it" when Pending);
      - **Your glasses are ready** (when staff mark a job order Ready, #33; with the balance to settle);
      - **Time for your eye checkup** (recall due, #30), opening booking;
      - appointment **confirmed, cancelled or rescheduled** by staff.
- [ ] **75. "To call" list for patients with no login** (new): the patients the server cannot message.
      The Recalls page becomes the staff's one call list, with three tabs: **Checkups due** (#30),
      **Tomorrow's visits** (`GET /appointments` for tomorrow) and **Glasses ready**
      (`GET /job-orders?status=ready`). Each row: name, phone (tap to call), what it is about, and
      "Mark called". Patients with a login are shown as "Notified in the app" and need no call.
      ⏳ Ask Renz for `patient.hasAccount` on appointments and job orders (recalls already have it) and
      a "called" mark on both; until then every patient is listed and "Mark called" is kept on the
      device for the day.
- [ ] **37. Staff dashboard "Send pickup texts":** no texting (SMS is out of scope). Rename it to
      "View ready orders", opening the ready list (#33 / #75).
- [ ] **38. Settings notification switches** are kept for one visit only and no settings API is
      planned: save them in the browser or remove them.

## 6. Orders, billing, glasses and stock

- [ ] **32. Billing on orders** (Phase 4): new order (patient, prescription, products, discount),
      confirm (takes stock, optional job order), payments (cash, GCash, card with reference,
      partial), balance, cancel, printable receipt (`OR-` number).
- [ ] **33. Job orders on the real API** (Phase 5): Ordered = pending, In lab = at_lab, Ready = ready
      (sends "Your glasses are ready", #31), Picked up = released; edit lab and promised date; "Mark
      picked up" is the real release, blocked while a balance is due (`409 balance_due`); "delayed"
      when the promised date has passed.
- [ ] **34. Inventory on the real API** (Phase 8): stock per branch, low stock, receive, adjust with a
      reason, transfer, reorder level, stock history; the accessory and service categories; product
      create and edit for admin and doctors. Hide the cost price from staff (the API only sends it to
      admin and doctors).
- [ ] **28. Orders and glasses status for patients** (`/me/orders`): balance and job order stage.
- [ ] **51. Frame finder** for patients and staff. ⏳ Frame recommendation not built on the backend.

## 7. Dashboards and reports

- [ ] **39. Staff dashboard on real data:** today's queue, overdue recalls (#30), ready for pickup
      (#33), unpaid balances; Check in and Complete call the real actions.
- [ ] **40. Doctor dashboard on real data:** only the doctor's own visits, exams this week, recent
      patients; stat cards in the staff style.
- [ ] **23. Patient dashboard on real data:** next visit, total visits, last exam, patient ID
      (`/me/patient`, `/me/appointments`, `/me/exams`), latest prescription (`/me/prescriptions`).
- [ ] **22. The staff dashboard's New menu opens the create forms** (new patient, new appointment, new
      bill, new job order, new exam) instead of only opening those screens, once each form exists.
- [ ] **41. EOD report** (Phase 10). ⏳ Not built on the backend yet.
- [ ] **48. Admin Reports overview** across both branches. ⏳ Reports endpoints not built.

## 8. Admin

- [ ] **42. Admin Users** (Phase 11): list by role, create staff or optometrist (temporary password
      shown once), edit branches, deactivate, reset password.
- [ ] **43. Admin Branches:** name, address, phone, online booking on or off, closing time.
- [ ] **44. Admin Settings:** recall interval and window (#30), low-stock threshold (#34)
      (`/settings`).
- [ ] **45. Admin Audit log:** filter by user, entity and date; password resets listed.
- [ ] **46. Admin tools:** "Update recalls now" (`POST /recalls/run`) and "Mark no-shows now"
      (`POST /appointments/mark-no-shows`), for the evaluation and for a missed nightly run.

## 9. Quality and launch

- [ ] **54. Loading, empty and error states on every switched screen** (skeleton while loading, a
      clear empty message, the offline message with Try again), the way Patients does it.
- [ ] **65. The five review-focus tests** (roadmap): wrong branch (switching branch refetches, never
      shows the other branch's rows), money rounding on orders and balances, release blocked while a
      balance is due, Manila time near midnight on the real appointments, "phone already registered"
      on the staff new-patient form.
- [ ] **66. Remove each fake-server handler** once its screen switches; finally the mock switch itself.
- [ ] **63. Content-Security-Policy header** in `frontend/vercel.json` (the refresh token sits in
      `localStorage`; the other security headers already exist).
- [ ] **67. Quality pass for ISO/IEC 25010:** accessibility (contrast, keyboard, focus), performance
      (the 500 kB chunk warning), PWA install and offline reload.
- [ ] **68. Production launch** (Phase 15): production backend and database with backups (Renz),
      production env vars, real admin account and branch details, smoke test, first `develop` → `main`
      promotion about 28 Dec.

## 10. Cleanup (least important)

- [ ] **70. Update `docs/plans/api-switch-mapping.md`** (written 1 Dec, now out of date).
- [ ] **72. CI:** the Node 20 action warning; confirm the branch ruleset's "up to date" rule.
- [ ] **73. Remove the unused `@fontsource-variable/geist` package** (the app uses Inter).
- [ ] **74. Merge the split test files** (`money-short`, `dates-short`, `AuthProvider.*`) into one
      test file per source file, as `CLAUDE.md` asks.

## Set aside: UI and design (after the functionality)

The system's design is still being worked on, so everything that is only looks or layout waits here
until the functionality above is done.

- [x] Shared design pieces: status badges, toasts, page header, calendars, menus and icons (PR #63).
- [ ] **47. Admin dashboard** (placeholder now).
- [ ] **49. Public site** (Phase 12): Home, Services, Frames (`/catalog/products`), Branches, Doctors,
      Book (steps, then register or log in), FAQs, Privacy Policy link (#26). Content from the team.
      ⏳ The Doctors page needs a public optometrists list (no endpoint yet; ask Renz).
- [ ] **50. Page not found** page (placeholder now).
- [ ] **71. Colours:** match the In exam / Exam done pills and dark mode to the Clinical Vision guide;
      update the old auth-page shadow and `docs/design-system.md` hexes.

### Mobile view (phones)

Patients mostly use phones; staff and doctors sometimes do. Every screen must work at 390px wide (and
320px for the smallest phones) with 44px tap targets and no sideways scrolling.

- [ ] **53. Every new or switched screen gets its phone layout** (cards instead of wide tables,
      filters that stack, buttons under the title).
- [ ] **55. Booking window on phones:** full-screen steps, the calendar and time grid at thumb size,
      the Done and Next buttons always visible.
- [ ] **56. Patient dashboard and My records on phones:** the prescription table fits 320px; the
      summary strip stacks.
- [ ] **57. Patient bottom bar:** "My appointments" wraps onto two lines with four tabs; try shorter
      tab labels on phones only (Appointments, Records, Frames) or an icon-first bar.
- [ ] **58. Dropdowns and calendars on phones:** filters and the Date calendar open full width and stay
      on screen; checked at 320px.
- [ ] **59. Staff dashboard on phones:** the four stat cards in two columns read cleanly (long labels
      like "Ready for pickup" wrap onto two lines today).
- [ ] **60. Notifications page on phones:** a full list with the unread dot, tap to open (#31).
- [ ] **61. Staff and doctor phones:** decide whether they keep the slide-out menu or get a bottom bar
      like patients (suggested 27 Nov, not decided).
- [ ] **62. Phone check of every patient screen** before launch, in light and dark mode, plus the PWA
      install on Android and iPhone.

## How this list was checked (3 Dec 2026)

- **Backend:** all 82 routes in `backend/src` were matched to a task. Only `/health` and the nightly-job
  routes (`/cron/*`) have none: they run on the server and never show in the app.
- **Frontend:** every route in `src/app/router.tsx` (including placeholders) and all 13 `shortcut:`
  notes in the code are covered.
- **Documents:** everything still open in `frontend-roadmap.md`, the 27 Nov backlog note and the
  to-do notes is covered, plus every finding of the code audit.

**Not in this list yet, by nature:** feedback from the clinic or the adviser, design changes asked for
along the way, and new backend work. Add them in the area they belong to, with the next free number.

## Questions for Renz

- [x] **7. Send Renz the questions** (sent 3 Dec); settle his answers as they come.

Answered 3 Dec (live on staging):

1. ~~Who cancelled~~: `cancelledBy` (`patient` | `clinic` | `other`) on cancel and on every appointment;
   older cancels show `null`. Staff default is `clinic`; a patient cancelling in the app is `patient`.
5. ~~Several statuses at once~~: `GET /patients?status=has_balance,overdue_recall` matches any of them.
- Patient history in one call: `GET /patients/:id/history` (see #14).

Still open:

2. Undo a cancel: remove it, or add an un-cancel while the time is still free?
3. Services: send the chosen service as `reason`, or add a services list with a length for each?
4. A public optometrists list for the public Doctors page.
6. Companies and field visits: sent 3 Dec (see "Company field work" in `frontend-roadmap.md`).
7. OCR for the slip photo (#52): sent 6 Dec.
8. For the "To call" list (#75): `patient.hasAccount` on appointments and job orders, and a "called" mark on both.
9. Booking a visit (`POST /appointments`) leaves the patient's open recall pending until the nightly job.
   Could the booking close it (as booked) right away? The frontend calls `/recalls/:id/booked` after a
   booking from the Recalls list for now; bookings made elsewhere wait for the night.
