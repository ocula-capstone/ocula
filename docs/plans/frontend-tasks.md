# OCULA frontend: every task, ranked by priority

Written 3 Dec 2026 from a scan of every frontend screen against the backend
(`docs/api/backend-api.md`, Swagger at `ocula-mu.vercel.app/api/docs`), the roadmap, the 27 Nov
backlog note, the code audit (ponytail-audit) and the shortcut ledger (ponytail-debt).

Deadline: everything done by **31 Dec 2026**. January is data gathering (bug fixes only). Defense
**24 Feb 2027**.

**How to read it:** one list, numbered from most important (1) to least important. The groups only
explain why a task sits where it does. ⏳ = waits on Renz. "Phase" = `docs/plans/frontend-roadmap.md`.
Functionality comes first; UI and design work waits in "Set aside" at the end until the design is
settled (decided 5 Dec 2026).

## Done

- [x] Auth: login (email or phone), register, forgot and reset password, forced change-password page
- [x] Role guards and the four signed-in shells (staff, doctor, patient, admin), one layout for all
- [x] Patients list on the real API: search, filters, sort, paging (PR #62)
- [x] Shared design: status badges, toasts, page header, calendars, menus and icons (PR #63)
- [x] Mock-backed screens: Appointments (staff and patient), booking window, Recalls, Billing, Job
      orders, Inventory, Auto-refractor, Settings, staff / doctor / patient dashboards, EOD report

## A. Bugs real users would hit now (small, do first)

- [x] **1. Two tabs can sign the user out.** A refresh token works once; two tabs refreshing at the
      same moment reuse one and the backend ends the whole session. Share the refresh between tabs
      (`navigator.locks`, read the saved token inside the lock). `features/auth/AuthProvider.tsx`
- [x] **2. Signing out in one tab leaves other tabs usable** for up to 15 minutes (shared front-desk
      computers). Sign the other tabs out when the saved token is removed (`storage` event).
- [x] **3. Any code error shows "You're offline".** Make a failed `fetch` its own network error in
      `api()`; show "Something went wrong" for everything else. `api/client.ts`, `EmptyState`
- [x] **4. Patient search sends a request on every key press.** Wait about 300 ms after typing stops.

## B. Core clinic flow on the real API (the demo spine)

- [x] **5. Patients: finish it.** Bring back the Overdue recall and Due today filters and the Next
      recall sort (`status=overdue_recall|due_today`, `sort=next_recall`); remove the shortcut comment.
- [x] **6. Corporate clients: decided.** A real companies table, a company search field, two register
      pages, Patients tabs All / Walk-in / Company, and a Field work tab on Appointments. Design is in
      `frontend-roadmap.md` ("Company field work"). ⏳ Building it waits on Renz's companies endpoints.
- [x] **7. Send Renz the questions** (sent, including the companies and field-visit asks). Settle his
      answers as they come. See the end of this file.
- [x] **8. Staff Appointments on the real API** (Phase 2). Statuses: pending → Pending,
      confirmed → Booked, checked_in → Waiting, in_exam → In exam, exam_done → Exam done,
      completed, cancelled, no_show.
      - **Part 1 done (3 Dec):** the list (`GET /appointments`, every page), Confirm, Check in,
        Complete, No-show and Cancel (with who cancelled) on the server, used by Appointments, both
        dashboards, the end-of-day report and the Auto-refractor. Booking buttons say "coming next".
      - **Part 2 done (5 Dec, PR #75):** staff Book, Reschedule and Rebook on the free times from
        `/appointments/slots` with a Doctor menu; free-time rows in the one-day list.
- [x] **9. Pending → Confirm step:** a "Needs confirming" group with a Confirm button for online bookings (done with #8 part 1).
- [x] **10. Cancelling, once Appointments switches:** staff side done with #8 part 1 (no Undo; only Pending and Booked can be cancelled). Patient side done with #12 (5 Dec): no Undo; cancel asks first.
- [x] **11. Appointments ⋯ "Add to recalls"** removed (5 Dec): recalls are made by the backend after a
      final exam, and a missed visit's main button is Rebook.
- [x] **12. Patient booking and My appointments on the real API** (done 5 Dec) (`POST /appointments`,
      `/me/appointments`): Pending pill, "The clinic will confirm your visit" wording, server errors
      `slot_taken`, `patient_busy`, `booking_disabled`, `too_many_upcoming`.
- [x] **13. Exams and prescriptions** (Phase 3, done 6 Dec): Auto-refractor saves real readings (`POST /exams`) and
      the final prescription (`POST /prescriptions` or finalize); visits move to In exam and Exam done
      by themselves. Remove the "Demo only" buttons. The forms follow the backend's rules: sphere ±30
      and cylinder −10 to 0 in 0.25 steps, axis 1–180 when there is a cylinder, add +0.75 to +4.00,
      PD 50–75.
- [ ] **14. CRM part 2: patient record page for staff and doctors** (Phase 1, new): clicking a patient in Patients
      (staff) or Patient records (doctor) opens that patient's own record (`/staff/patients/:id`,
      `/doctor/patients/:id`) instead of searching the list. It shows:
      - details and contact (`GET /patients/:id`), edit for staff (`PATCH /patients/:id`), reset
        password and give a login (`/reset-password`, `/portal-access`);
      - **prescriptions**: current one first, then history, with who prescribed, the date, expired ones
        marked, and print (`GET /prescriptions?patientId=`), plus "Add outside prescription";
      - **exams**: drafts and final exams with their readings (`GET /exams?patientId=`); doctors can
        open and finalize from here;
      - **visits**: upcoming and past appointments, with "Book an appointment" for this patient
        (`GET /appointments?patientId=`);
      - **orders and balance**: orders, payments and job order stage (`GET /orders?patientId=`);
      - recall: next checkup date and status.
      Use Renz's single call `GET /patients/:id/history` (live on staging, 3 Dec): `{ patient, summary,
      visits, exams, prescriptions, orders, recalls }`, newest first, up to 100 each, both branches;
      optometrists get `orders: null` and `summary.balance: null`. Phone layout: the sections stack, prescriptions first.
- [ ] **15. "Book" on the patient list books that patient.** Today it only opens Appointments
      (shortcut in `features/patients/format.ts`); open the booking window with the patient filled in.
- [x] **16. Exam photo upload** (done 6 Dec with #13) on Auto-refractor ("New scan"): upload the slip photo
      (`/exams/:id/image/upload-url`, then `PUT`), show it beside the readings; "Verify and save" saves
      the checked readings.
- [ ] **17. Doctor Exams page** (`/doctor/exams`, new): the doctor's drafts and today's final exams,
      open one to edit or finalize (`GET /exams`, `PATCH /exams/:id`, `POST /exams/:id/finalize`).
- [ ] **18. Doctor Schedule page** (`/doctor/schedule`, new): the doctor's own day and week, and
      starting the exam from a checked-in visit.
- [ ] **19. Outside prescription:** staff add a prescription brought from another clinic
      (`POST /prescriptions` with `patientId`), from the patient record page.
- [ ] **20. New patient form** (`POST /patients`): required birth date, consent, optional login
      (`/patients/:id/portal-access`, temporary password shown once).
- [ ] **21. Walk-in form:** "Add walk-in" creates a patient file and a walk-in visit
      (`source: walk_in`).

- [ ] **22. The staff dashboard's New menu opens the create forms** (new patient, new appointment, new
      bill, new job order, new scan) instead of only opening those screens, once each form exists.
## C. What patients see

- [ ] **23. Patient dashboard on real data:** next visit, total visits, last exam, patient ID
      (`/me/patient`, `/me/appointments`, `/me/exams`), latest prescription (`/me/prescriptions`).
- [ ] **24. My records on real data:** final exams and prescriptions, expired prescriptions marked.
- [ ] **25. Register: email optional**, matching the backend and our decision.
- [ ] **26. Consent checkbox** on Register and on the staff new-patient form, and a **Privacy Policy
      page** linked from both. Text from the team and adviser (placeholder until supplied).
- [ ] **27. Patient cancel toast wording:** "Your visit was cancelled" for patients.
- [ ] **28. Orders and glasses status for patients** (`/me/orders`): balance and job order stage.

- [ ] **29. Patients can edit their own details** (address, occupation, email) in Settings
      (`PATCH /me/patient`). Settings now says to ask the clinic admin.
## D. Daily staff work

- [ ] **30. CRM part 1: Recalls on the real API** (Phase 9). The backend's CRM: a patient is due
      for a checkup `recallIntervalMonths` (default 12) after their last final exam; statuses
      pending → notified → booked | dismissed; the nightly job keeps the list up to date and notifies
      patients with a login once when due.
      - **Call list** (`GET /recalls`): due filter (overdue, today, upcoming, all), status, branch,
        search by name or phone; each row shows due date, days overdue, the reason, phone (tap to
        call), whether the patient has a login, and when they were last contacted.
      - **Actions:** Mark contacted (`/contacted`, after a call or message), Book an appointment from
        the recall (opens the booking window with the patient; the server marks it booked by itself
        once a visit is booked), Mark booked, Dismiss with a reason (`/dismiss`); a closed recall
        answers 409 `invalid_status`.
      - **Overdue badge** in the menu and the staff dashboard's "Overdue recalls" from the same list.
      - **Patient side:** the "Time for your eye checkup" notification opens booking (with #31).
- [ ] **31. Notifications** (Phase 9): bell count from `/me/notifications/unread-count`; the
      notifications page (now a placeholder) for every role: list, unread dot, mark read, read all, tap
      opens the linked visit, recall or order. Types: confirmed, cancelled, rescheduled, reminder,
      recall due, glasses ready.
- [ ] **32. Billing redesign on orders** (Phase 4): new order (patient, prescription, products,
      discount), confirm (takes stock, optional job order), payments (cash, GCash, card with reference,
      partial), balance, cancel, printable receipt (`OR-` number).
- [ ] **33. Job orders on the real API** (Phase 5): Ordered = pending, In lab = at_lab, Ready = ready,
      Picked up = released; edit lab and promised date; "Mark picked up" becomes the real release,
      blocked while a balance is due (`409 balance_due`); "delayed" when the promised date has passed.
- [ ] **34. Inventory on the real API** (Phase 8): stock per branch, low stock, receive, adjust with a
      reason, transfer, reorder level, stock history; add the accessory and service categories; product
      create and edit for admin and doctors. Hide the cost price from staff (the API only sends it to
      admin and doctors).
- [ ] **35. Optometrist schedules** (admin and staff, new screen): each doctor's weekly hours per branch
      and slot length (`/schedules`, `409 schedule_overlap`). Free booking times come from these.
- [ ] **36. Branch menu in the booking window for staff and admin** (patients already have one): decide
      whether staff book only at the branch they are working in.
- [ ] **37. Staff dashboard "Send pickup texts":** no texting is planned (SMS is out of scope). Rename it
      to "View ready orders".
- [ ] **38. Settings notification switches** are kept for one visit only and no settings API is planned:
      save them in the browser or remove them.

## E. Dashboards and reports

- [ ] **39. Staff dashboard on real data:** today's queue, overdue recalls, ready for pickup, unpaid
      balances; Check in and Complete call the real actions.
- [ ] **40. Doctor dashboard on real data:** only the doctor's own visits (the API has the optometrist
      on each visit), exams this week, recent patients; stat cards in the staff style.
- [ ] **41. EOD report** (Phase 10). ⏳ Not built on the backend yet.

## F. Admin and public site

- [ ] **42. Admin Users** (Phase 11): list by role, create staff or optometrist (temporary password
      shown once), edit branches, deactivate, reset password.
- [ ] **43. Admin Branches:** name, address, phone, online booking on or off, closing time.
- [ ] **44. Admin Settings:** recall interval, recall window, low-stock threshold (`/settings`).
- [ ] **45. Admin Audit log:** filter by user, entity and date; password resets listed.
- [ ] **46. Admin tools:** "Update recalls now" (`POST /recalls/run`) and "Mark no-shows now"
      (`POST /appointments/mark-no-shows`), for the evaluation and for a missed nightly run.
- [ ] **48. Admin Reports overview** across both branches. ⏳ Reports endpoints not built.
- [ ] **51. Frame finder** for patients and staff. ⏳ Frame recommendation not built on the backend.
- [ ] **52. OCR upload** (Phase 7): photo of a paper prescription opens as a draft exam to check.
      Also: the Auto-refractor slip photo fills the exam's boxes by itself (staff check them before
      the final prescription). ⏳ OCR not built on the backend; asked Renz 6 Dec for
      `POST /exams/:id/ocr` (or reading inside `PUT /exams/:id/image`). The photo is already saved.

## H. Security, quality and launch

- [ ] **54. Loading, empty and error states on every switched screen** (skeleton while loading,
      a clear empty message, the offline message with Try again), the way Patients does it.
- [ ] **63. Content-Security-Policy header** in `frontend/vercel.json` (the refresh token sits in
      `localStorage`; the other security headers already exist).
- [ ] **64. 30-minute idle logout** for admin, staff and doctors (not patients).
- [ ] **65. The five review-focus tests** (roadmap): wrong branch (switching branch refetches, never
      shows the other branch's rows), money rounding on orders and balances, release blocked while a
      balance is due, Manila time near midnight on the real appointments, "phone already registered" on
      the staff new-patient form.
- [ ] **66. Remove each fake-server handler** once its screen switches; finally the mock switch itself.
- [ ] **67. Quality pass for ISO/IEC 25010:** accessibility (contrast, keyboard, focus), performance
      (the 500 kB chunk warning), PWA install and offline reload.
- [ ] **68. Production launch** (Phase 15): production backend and database with backups (Renz),
      production env vars, real admin account and branch details, smoke test, first `develop` → `main`
      promotion about 28 Dec.
- [ ] **69. Google sign-in and recovery-code reset** (Phase 14). ⏳ Needs Renz's endpoints and the
      Google client ID.

## I. Cleanup (least important)

- [ ] **70. Update `docs/plans/api-switch-mapping.md`** (written 1 Dec, now out of date).
- [ ] **72. CI:** the Node 20 action warning; confirm the branch ruleset's "up to date" rule.
- [ ] **73. Remove the unused `@fontsource-variable/geist` package** (the app uses Inter).
- [ ] **74. Merge the split test files** (`money-short`, `dates-short`, `AuthProvider.*`) into one test
      file per source file, as `CLAUDE.md` asks.

## Set aside: UI and design (after the functionality)

The system's design is still being worked on, so everything that is only looks or layout waits
here until the functionality above is done. Numbers are kept so references still match.

- [ ] **47. Admin dashboard** (placeholder now).
- [ ] **49. Public site** (Phase 12): Home, Services, Frames (`/catalog/products`), Branches, Doctors,
      Book (steps, then register or log in), FAQs, Privacy Policy link. Content from the team.
      ⏳ The Doctors page needs a public optometrists list (no endpoint yet; ask Renz).
- [ ] **50. Page not found** page (placeholder now).
- [ ] **71. Colours:** match the In exam / Exam done pills and dark mode to the Clinical Vision guide;
      update the old auth-page shadow and `docs/design-system.md` hexes.

### Mobile view (phones)

Patients mostly use phones; staff and doctors sometimes do. Every screen must work at 390px wide (and
320px for the smallest phones) with 44px tap targets and no sideways scrolling.

- [ ] **53. Every new or switched screen gets its phone layout in the same round** (cards instead of
      wide tables, filters that stack, buttons under the title).
- [ ] **55. Booking window on phones:** full-screen steps, the calendar and time grid at thumb size, the
      Done and Next buttons always visible.
- [ ] **56. Patient dashboard and My records on phones:** the prescription table fits 320px; the summary
      strip stacks.
- [ ] **57. Patient bottom bar:** "My appointments" wraps onto two lines with four tabs; try shorter tab
      labels on phones only (Appointments, Records, Frames) or an icon-first bar.
- [ ] **58. Dropdowns and calendars on phones:** filters and the Date calendar open full width and stay
      on screen; checked at 320px.
- [ ] **59. Staff dashboard on phones:** the four stat cards in two columns read cleanly (long labels
      like "Ready for pickup" wrap onto two lines today).
- [ ] **60. Notifications page on phones:** a full list with the unread dot, tap to open.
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
along the way, and new backend work (such as Renz's patient history endpoint). Add them here when they
come up, at the place their priority calls for, and renumber.

## Questions for Renz

Answered 3 Dec (live on staging):

1. ~~Who cancelled~~: `cancelledBy` (`patient` | `clinic` | `other`) on cancel and on every appointment;
   older cancels show `null`. Staff default is `clinic`; a patient cancelling in the app is `patient`.
5. ~~Several statuses at once~~: `GET /patients?status=has_balance,overdue_recall` matches any of them,
   so the Patients Status filter can become multi-select now. (Sort stays single: a list has one order;
   Last visit ranges overlap.)
- Patient history in one call: `GET /patients/:id/history` (see #14).

Still open:

2. Undo a cancel: remove it, or add an un-cancel while the time is still free?
3. Services: send the chosen service as `reason`, or add a services list with a length for each?
4. A public optometrists list for the public Doctors page.
6. Companies and field visits: sent 3 Dec (see "Company field work" in `frontend-roadmap.md`).
