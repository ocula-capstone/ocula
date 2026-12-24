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

Updated 8 Dec 2026 after Renz's backend updates (To call marks, EOD report, OCR, real clinic hours;
all on `develop`, checked against `backend/src`). One task per branch and PR into `develop`.
**9 Dec: the user says every endpoint is ready to switch**, so each remaining screen goes straight to
the real API (with its fake-server route for tests and demo mode).

1. **#31 Notifications** (where we left off before the updates).
2. Set aside until #31 is done (user, 8 Dec): **#75 "To call" list** with #37 and #76 (the Glasses
   ready tab's call link waits on question 10), then **#41 EOD report**.
3. Patients: #15 Book from the patient list, #20 New patient form, #21 Walk-in form.
4. Exams: #17 Doctor Exams page, #18 Doctor Schedule page, #19 Outside prescription.
5. Orders and glasses: #32 Billing, #33 Job orders, #34 Inventory.
6. Patient side: #23 dashboard, #24 My records, #28 My orders; then dashboards (#39, #40) and admin.
7. **#52 OCR** (backend live 9 Dec; auto-refractor printouts only: question 13).

New on `develop` 14 Dec (#88): `patient.phone` on orders and job orders (call button, #33),
`contactedBy` on recalls, booking closes the open recall, EOD approve (`POST /reports/eod/:id/check`,
doctors may list saved days; #41) and the public `GET /catalog/optometrists` (the `/doctors` page).

## 1. Sign-in and accounts

- [x] Login (email or phone), register, forgot and reset password, forced change-password page; role
      guards and the four signed-in shells.
- [x] **1. Two tabs can sign the user out.** The refresh is shared between tabs (`navigator.locks`).
- [x] **2. Signing out in one tab signs out the others** (`storage` event).
- [x] **3. Any code error showed "You're offline".** A failed `fetch` is its own network error.
- [x] **25. Register: email optional**, matching the backend and our decision.
- [x] **26. Consent checkbox** on Register and on the staff new-patient form (#20), and a **Privacy
      Policy page** linked from both. Text from the team and adviser (placeholder until supplied).
      Register done 14 Dec: required box, sends `privacyConsent: true` (Renz's next merge requires
      it), links to `/privacy` (placeholder page). 15 Dec, the user: consent is only the required
      Register box; New patient and the patient record show nothing about it. The notice's text is
      #80.
- [ ] **80. Data Privacy Notice text** on `/privacy` (a placeholder now; Register's required box links
      to it, #26). ⏳ The user gets the text from the team and adviser (what is collected, why, who
      sees it, how long it is kept, the patient's rights under the Data Privacy Act), reviewed by
      the clinic; never written by us. Then: a page with the text, and its version.
- [x] **29. Patients edit their own details** (done 21 Dec: address and occupation; email waits on
      Renz, `PATCH /me/patient` takes no email) in Settings
      (`PATCH /me/patient`). Settings now says to ask the clinic admin.
- [x] **64. 30-minute idle logout** for admin, staff and doctors (not patients). Done 15 Dec: no
      click, key, scroll or touch for 30 minutes (shared across tabs) signs out; the login page says why.
- [ ] **69. Google sign-in and recovery-code reset** (Phase 14). ⏳ Needs Renz's endpoints and the
      Google client ID.

## 2. Patients

- [x] **4. Patient search waits until typing pauses** (about 300 ms).
- [x] **5. Patients list finished** on the real API: search, filters (including Overdue recall and Due
      today), sorts, paging; Last visit and Sort by take several picks, rows grouped by the picks.
- [x] **6. Corporate clients** (done 19 Dec). A companies table, a company search field, two register
      pages, Patients tabs Walk-in / Company, and a Field work tab on Appointments. Design in
      `frontend-roadmap.md` ("Company field work"). Admin Companies page (list, add, rename, merge,
      remove, each company's patients); Walk-in / Company tabs; Field work tab (company queue, Check
      in, Register patient, Copy sign-up link); `/register/company` (linked from `/register`).
- [x] **15. "Book" on the patient list books that patient** (9 Dec): the table's and cards' Book
      button opens the booking window with the patient filled in, as on the patient record.
- [x] **20. New patient form** (9 Dec): "New patient" on Patients (staff) opens the form (the same
      fields as Edit details, birth date required); saving creates the file at the staff's branch and
      opens the record, where Give app login and Book already are. Left for later: the consent
      checkbox (#26: no server field yet, question 21; text from the team) and "New patient" inside the
      booking window.
- [x] **21. Walk-in form** (9 Dec): "Add walk-in" on the staff dashboard picks the patient (or opens a
      new file through New patient), the reason and, if wanted, today's doctor; saving books a walk-in
      for now (`source: walk_in`) and checks them in, so they show as Waiting in today's queue.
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
- [x] **27. Patient cancel toast wording:** "Your visit was cancelled" for patients.
- [x] **35. Optometrist schedules** (done 15 Dec: admin Doctor hours page, `/admin/doctor-hours`, add, edit and remove each doctor's weekly hours per branch; plus Doctors in on Branches) (admin and staff, new screen): each doctor's weekly hours per
      branch and slot length (`/schedules`, `409 schedule_overlap`). Free booking times come from these.
      Also the "Doctor today" picker once Renz adds per-date changes.
      15 Dec: **Doctor in** on the admin Branches page (one-day changes, `/schedule-changes`): each
      scheduled doctor's hours that day and a Doctor in menu; picking the other doctor asks, moves the
      booked visits (409 `covering_doctor_busy` shows the clash times), Undo puts them back.
- [x] **36. Branch menu in the booking window for staff and admin** (done 15 Dec: shown to anyone working at both branches, starting on the current one) (patients already have one):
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
- [x] **52. OCR:** (done 15 Dec: "Read the slip" on the Final prescription window, beside the
      photo; the filled boxes say "From slip"; a number typed meanwhile stays; busy or 504 says try
      again later. Reading a paper prescription as a draft exam is not built.) the slip photo fills the exam's boxes by itself (staff check them before the final
      prescription), and a photo of a paper prescription opens as a draft exam. Backend done 8 Dec:
      `POST /exams/:id/ocr` (staff, doctor) on a draft with a photo fills only the **empty** boxes
      (never overwrites; cylinder and axis together; plus cylinder turned to minus), sets
      `source: "ocr"` and returns the exam with `ocrRaw { device, text, filled[], kept[], ... }`.
      The slip is the **auto-refractor printout only** (question 13, 8 Dec). Live on staging 9 Dec
      (usually 1–5 s, question 12). Renz: also show `ocrRaw.text` beside the form. Steps:
      - `api/exams.ts`: `readSlip(examId)`; replace the `shortcut:` comment that says the photo is only
        kept.
      - "Read the slip" after a photo is attached, "Reading the slip…" while it runs (button disabled).
      - Mark the boxes in `ocrRaw.filled` in `ReadingFields` (like "Changed") so staff check them; a
        readable slip with nothing new to fill says so.
      - Errors: `ocr_busy` and a 504 → "Google is busy. Try again later, or type the numbers.";
        `ocr_failed` → "The slip could not be read. Retake the photo."; `no_image` → "Add the slip
        photo first."; `exam_final` → "This exam is already final."; `ocr_unavailable`, `ocr_error`
        through `errorMessage`.
      - Fake server route with each error and a delay; tests: fills only empty boxes, `ocr_busy`
        message, loading state.
- [x] **17. Doctor Exams page:** covered by the Auto-refractor page, renamed **Eye exams** and moved
      into the staff Clinic group (open drafts from any day plus today's exams; the final
      prescription finalizes). Saving a draft without finishing (`PATCH /exams/:id`) is left out.
- [x] **18. Doctor Schedule page** (`/doctor/schedule`, "My schedule"): the doctor's own visits plus
      any-doctor ones, today or the next 7 days, and Start exam on a checked-in visit. The dashboard
      now shows only the doctor's own day too. A Whole branch tab shows every doctor's day, to
      cover a colleague's patient. The doctor menu has the staff groups (Clinic, Operations, Tools).
- [x] **19. Outside prescription:** staff and doctors add a prescription brought from another
      clinic (`POST /prescriptions` with `patientId`) from the patient record's Prescriptions card:
      the numbers, glasses or contact lenses, and the expiry when written on it.
- [x] **24. My records on real data** (patients): final exams and prescriptions (`/me/exams`,
      `/me/prescriptions`), expired prescriptions marked. Done 21 Dec: the record's Prescriptions
      card (Expired badge from the server's `isExpired`), then each exam with its diagnosis.
- [x] **Backend PR #131 screens** (done 24 Dec): Edit on final exams and prescriptions for doctors
      and the admin (patient record; finished exam cards for doctors), sending only what changed to
      `PATCH /exams/:id` and `PATCH /prescriptions/:id`; Delete draft on every draft (the visit goes
      back to Waiting); Undo no-show for the admin in a no-show visit's menu; "Viewed a patient
      record" (`patient.view`) in the Audit log with its own filter. Review fixes (24 Dec): the
      window also corrects an exam's VA, complaint, diagnosis and advice and a prescription's notes
      and doctor; Save stays off until something changed; no Edit outside the doctor's branches;
      Start exam lists earlier days' checked-in visits; the audit log shows each correction's
      before → after. Backend asks: dedupe `patient.view` (every history read is logged, e.g. a new
      order from Billing reads it too); put the patient id on `exam.update` / `prescription.update`
      entries so they can link to the record.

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

- [x] **31. Notifications** (Phase 9): the bell count (`/me/notifications/unread-count`) and the
      notifications page (now a placeholder) for every role: list, unread dot, mark read, read all,
      tap opens the linked visit, recall or order. What the server sends by itself:
      - **Appointment tomorrow** (nightly, to every patient with a visit the next day; "the clinic still
        has to confirm it" when Pending);
      - **Your glasses are ready** (when staff mark a job order Ready, #33; with the balance to settle);
      - **Time for your eye checkup** (recall due, #30), opening booking;
      - appointment **confirmed, cancelled or rescheduled** by staff.
      **Checked 8 Dec:** the server sends these to patients only. The user wants staff notified too:
      **low stock**, **appointments** (e.g. a new online booking to confirm) and **recalls** (due).
      15 Dec (backend #91): staff get **New online booking** (opens Appointments), **Low stock**
      (Inventory; admins their own) and **Recalls to call** (Recalls); patients' **Your glasses are
      ready** opens My orders.
- [x] **75. "To call" list for patients with no login** (done in PR #85; the recalls tab names who
      called since 15 Dec): the patients the server cannot message.
      The Recalls page becomes the staff's one call list, with three tabs: **Checkups due** (#30),
      **Tomorrow's visits** (`GET /appointments` for tomorrow) and **Glasses ready**
      (`GET /job-orders?status=ready`). Each row: name, phone (tap to call), what it is about, and
      "Mark called". Patients with a login are shown as "Notified in the app" and need no call.
      Backend done 8 Dec: `patient.hasAccount` on appointments, orders and job orders;
      `lastContactedAt` + `contactedBy { id, fullName }` on appointments and job orders;
      `POST /appointments/:id/contacted` and `POST /job-orders/:id/contacted` (staff, admin; no body;
      return the item; 409 `invalid_status` when the visit is closed or the job order released or
      cancelled). The "called" mark is saved on the server for every computer (no on-device fallback).
      Steps, one at a time:
      1. **Tomorrow's visits:** `api/appointments.ts` carries `phone`, `hasAccount`, `lastContactedOn`
         (Manila day) and `contactedBy` (name) into `Appointment`; `markAppointmentContacted(id)`; a
         list for tomorrow with `open=true`. Fake server: the fields and `/contacted` with its 409.
      2. **The tabs:** Recalls page with `FilterTabs` (Checkups due, Tomorrow's visits, Glasses ready);
         rows in the `RecallActions` look; one wording helper in `recalls/format.ts`
         ("Called Mon by Rica", "Notified in the app"). Buttons disabled while sending; a 409 shows a
         toast and refreshes the list; invalidate `['appointments']` after a mark.
      3. **Glasses ready:** `listJobOrders({ status, branchId })` and `markJobOrderContacted(id)` in
         `api/orders.ts`; fake server `GET /job-orders` and its `/contacted`. Call link added 14 Dec
         (`patient.phone`, #88).
      4. Tests: the conversion (hasAccount, contactedBy), the 409, the "Notified in the app" row.
- [x] **37. Staff dashboard "Send pickup texts"** (done 9 Dec, now "View ready orders"): no texting (SMS is out of scope). Rename it to
      "View ready orders", opening the Glasses ready tab (#75).
- [x] **76. Fake server hours match staging** (9 Dec): added Dr. Jun at Taguig Tue/Thu 3:30–5:00 PM (Renz's
      seed of 8 Dec). The other rows already match.
- [x] **38. Settings notification switches** are kept for one visit only and no settings API is
      planned: save them in the browser or remove them. (done 21 Dec: removed; they controlled
      nothing and no settings API is planned)

## 6. Orders, billing, glasses and stock

- [x] **32. Billing on orders** (Phase 4): new order (patient, prescription, products, discount),
      confirm (takes stock, optional job order), payments (cash, GCash, card with reference,
      partial), balance, cancel, printable receipt (`OR-` number). Done 10 Dec: the list (Unpaid,
      Today, search), the order window with payments and cancel, and New order (confirmed on save,
      frame and lenses picked
      separately, lens options, own frame, discount type with 20% for seniors and PWDs, down payment;
      job order made when a frame (in the Frame step) or lenses are picked: the lab cuts the lenses to fit the frame; plain shades are handed over at once, no job order). The receipt prints from
      the order window ("Order receipt", not a BIR official receipt). 14 Dec: any order found by its
      number (server search), orders opened and New order started from the patient record, Confirm
      on a draft left over when stock was short, the senior/PWD 20% follows the items, and a Paid tab
      (confirmed with nothing owed, and completed). The promised pickup day was dropped (not used).
      Billing pack on the real API (14 Dec, backend #89): salary deduction (company or employee
      no.), discount type and ID or promo code, lens type and options on the lens item, the Paid
      tab on `paid=true`, refunds (part, with a reason) and cancel refunding all that was kept;
      shown on the order window and the receipt. Order notes keep only "Own frame".
- [x] **33. Job orders on the real API** (Phase 5): Ordered = pending, In lab = at_lab, Ready =
      ready (sends "Your glasses are ready", #31), Picked up = released; "Mark picked up" is the
      real release, blocked while a balance is due (`409 balance_due`). Done 14 Dec: one button per
      card (Send to lab, Mark ready, Picked up), Call on Ready cards; no lab or notes window (the
      lab is another company: the board only tracks where the glasses are); Picked up on a card that
      owes opens its order's payment and hands the glasses over once paid in full. No promised date
      and no in-house (Ordered to Ready) button: not used by the clinic. The Glasses ready tab (#75)
      has its call link too. Left: the staff dashboard and EOD page still count the demo job orders
      (#39, #41).
- [x] **34. Inventory on the real API** (Phase 8): stock per branch, low stock, receive, adjust with a
      reason, transfer, reorder level, stock history; the accessory and service categories; product
      create and edit for admin and doctors. Hide the cost price from staff (the API only sends it to
      admin and doctors). Done 15 Dec: stock list (status in words, restock panel, category tabs
      with Shades, search); Update stock window (receive, count with a reason, transfer, reorder
      level, history); Add item and edit or retire (staff too, by the user's decision; cost for
      admins and doctors only). Lenses are not kept in stock (made for each order): no Lenses tab,
      price-list entries only, "made to order" in New order. ⏳ Renz: `lens` unstocked, staff on
      `POST/PATCH /products`, and moving the shades filed as frames (PATCH cannot change a
      category).
- [x] **77. Lens type picker** (new, 8 Dec): the patient chooses the kind of lens, e.g.
      photochromic, transition, double vista (bifocal), reading, anti-radiation, anti-UV and the
      other UV kinds. **Not stock:** it is only the patient's choice, saved on the lens item of the
      order (#32, `lensOptions`, no price of its own) and shown on the order window and receipt.
      Not on the job order: job orders only track where the glasses are (the lab is another
      company). Done 14 Dec.
- [x] **28. Orders and glasses status for patients** (`/me/orders`, "My orders"): each order's
      items, total, paid and balance, a glasses tracker (where the glasses are), and the receipt.
- [ ] **51. Frame finder** for patients and staff. ⏳ Frame recommendation not built on the backend.
      Agreed 10 Dec: the patient taps "Save to my picks" on frames they like (nothing is bought:
      frames need fitting, lenses a prescription); staff see "Patient's picks" at the top of the
      Frame model dropdown in New order (#32), confirm the fit and save. Needs question 25.

## 7. Dashboards and reports

- [x] **39. Staff dashboard on real data:** today's queue, overdue recalls (#30), ready for pickup
      (#33), unpaid balances; Check in and Complete call the real actions. Done 15 Dec: Ready for
      pickup, Unpaid balances and Needs attention (low stock, oldest owed) use the same lists as Job
      orders, Billing and Inventory; "Clinic open until" is the branch's `closingTime`.
- [x] **40. Doctor dashboard on real data:** only the doctor's own visits, exams this week, recent
      patients; stat cards in the staff style. Done 15 Dec: Examinations = the doctor's final exams
      Sunday to today (`GET /exams?optometristId&status=final&from&to`, its total); Total records =
      every patient file; Recent patients = `GET /patients?sort=recent`, five.
- [x] **23. Patient dashboard on real data:** next visit, total visits, last exam, patient ID
      (`/me/patient`, `/me/appointments`, `/me/exams`), latest prescription (`/me/prescriptions`).
      Done 21 Dec: Total visits = final exams on record (`/me/appointments` keeps only 50 past).
- [x] **22. The staff dashboard's New menu opens the create forms** (new patient, new appointment, new
      bill, new job order, new exam) instead of only opening those screens, once each form exists.
      New job order opens New order (a job order comes from an order with glasses).
- [x] **41. EOD report** (Phase 10). **9 Dec, replaced by the end-of-day revenue report** (design from
      the design terminal): one report for admin, staff and doctors (not patients): summary cards, sales
      by category and by item, discounts by type (senior / PWD separate for BIR), collections by
      method, sales-to-collections, receivables with aging, cancellations and refunds, sign-off. Admin:
      Reports page with branch and date; staff and doctors: the dashboard's EOD report button opens it in
      a preview, then Print or save PDF. On the real `GET /reports/revenue` since 14 Dec (backend
      #89, worked out live; refunds as count and amount, salary deduction in collections). The earlier notes below are history. **9 Dec, the user:** the report shows only **revenue, the patients
      who visited, job orders and stocks**, for admin, staff and doctors (revenue waits on question 16),
      and prints or saves as a **one-page PDF** with its own layout. Then (same day): no EOD page or menu
      item; the dashboard's **EOD report** button prints today's report straight away (a report sheet
      with letterhead, tables, signatures). Done 9 Dec. Saving reports and past days are not used.
      Backend done 8 Dec:
      - `GET /reports/eod/preview?branchId&date?` (admin, staff, doctor): the day as it is now; doctors
        see only their own visits and exams; 422 under `date` for a future day.
      - `POST /reports/eod { branchId, date? }` (admin, staff): saving again replaces it; the nightly
        job saves every branch at 9 PM (`generatedBy: null`).
      - `GET /reports/eod?branchId&from&to` (newest first, up to 90) and `GET /reports/eod/:id`.
      - Data: `visits { total, seen, walkIns, online, byStatus, unfinished[] }`, `exams { finalized,
        drafts, byOptometrist[] }`, `newPatients`, `ordersConfirmed`, `jobOrders { pending, atLab,
        ready, releasedToday, overdue }`, `stock { movements, low[] }`, `money` (**null except for the
        admin**). `seen` = completed only; job orders and low stock are as of now, not that day.
      Steps:
      1. New `api/reports.ts` (preview, save, list, get; Manila time for `unfinished[].startsAt`).
      2. `EodReportPage`: the preview query keyed by branch and date replaces the demo job orders and
         stock and the hand-filtered visits. "Patients seen" = `seen` of `total`; "Needs attention" =
         `unfinished` (a visit left at Exam done is not seen until staff complete it); job orders by
         stage; Restock = `stock.low` (`out` = none left); exams per doctor. Walk-ins and online do not
         add up to the total (staff bookings are neither): show them on their own.
      3. Staff: **Save report** for today only (past days would mix in today's stock), "Saved at
         6:12 PM" or "Saved by the nightly job"; **Past reports** list; browser print.
      4. Doctors: preview only, worded "Your visits today"; no Save or Past reports (403).
      5. No money block when `money` is null. Date picker blocks future days.
      6. Fake server: the four routes, `money: null` for staff and doctor. Tests: no money for staff,
         no Save for doctors, unfinished list, future day refused.
- [x] **78. "Checked" approval on the EOD report** (done 15 Dec: Checked bar on the EOD report window and Reports, per branch and day; staff do not print the sheet, so this is the check. ⏳ Renz: the 9 PM save must keep an existing check, question 32) (new, 9 Dec): the person who checks the day presses
      **Checked**; the server saves who and when, so every sheet printed or saved after that, by anyone,
      shows "Checked by: Dr. Jun, 6:12 PM" instead of the blank signature line. ⏳ Question 17 for Renz.
- [x] **79. EOD reports archive** (done 15 Dec: one Reports page for staff, doctors and the admin: branch and day, the Checked bar and the sheet, and Recent days, the last 30 with who checked each) (new, 9 Dec): the "EOD reports" menu item comes back as the list of
      saved reports (`GET /reports/eod?branchId&from&to`, the nightly 9 PM save and manual saves),
      newest first, each marked "Checked by … " or "Not checked yet", with **Print** (that day's sheet,
      `GET /reports/eod/:id`; its patients from that day's appointments) and **Check** (#78). The
      dashboard button still prints today straight away. Staff and doctors both see it and may check
      (user, 9 Dec); today the list is admin and staff only (403 for doctors): question 18 for Renz.
- [x] ~~**48. Admin Reports overview**~~ (dropped 15 Dec by the user: the Reports page already shows each branch's revenue report) (9 Dec: the admin's Reports page is now the revenue report, #41) across both branches: the EOD reports with `money` (sales,
      discounts, payments by cash, GCash and card), admin only (#41 endpoints).

## 8. Admin

- [x] **42. Admin Users** (Phase 11): list by role, create staff or optometrist (temporary password
      shown once), edit branches, deactivate, reset password. Done 15 Dec on `/users`: role tabs and search;
      New user (name, email, mobile, staff or optometrist, branches) shows the one-time password
      once; Edit; Reset password; Disable or Enable with Undo. The admin account has no actions
      (the server lets only its name, email and phone change). Patient logins are on the patient file,
      not `/users`: the admin menu has **Patients** (the staff list and record), where the admin
      edits a file, gives an app login and resets its password; booking and billing stay staff's.
- [x] **43. Admin Branches:** name, address, phone, online booking on or off, closing time.
      Done 15 Dec on `/admin/branches`: each branch's details, booking and closing time; Edit saves
      them (`PATCH /branches/:id`).
- [x] **44. Admin Settings:** recall interval and window (#30), low-stock threshold (#34)
      (`/settings`). Done 15 Dec: a Clinic settings panel on Settings, admin only: checkup reminder
      (6/12/24 months), call-list window (days), default low-stock level, one-time password change,
      travel time between branches.
- [x] **45. Admin Audit log:** filter by user, entity and date; password resets listed. Done 15 Dec
      on `/admin/audit-log` (`GET /audit-logs`): what (action groups, both password resets), who, days;
      each entry in words, System for nightly jobs; pages of 50.
- [x] **46. Admin tools:** (done 15 Dec on the admin dashboard, each asks first and says what it did) "Update recalls now" (`POST /recalls/run`) and "Mark no-shows now"
      (`POST /appointments/mark-no-shows`), for the evaluation and for a missed nightly run.

## 9. Quality and launch

- [x] **54. Loading, empty and error states on every switched screen** (skeleton while loading, a
      clear empty message, the offline message with Try again), the way Patients does it.
- [x] **65. The five review-focus tests** (roadmap): wrong branch (switching branch refetches, never
      shows the other branch's rows), money rounding on orders and balances, release blocked while a
      balance is due, Manila time near midnight on the real appointments, "phone already registered"
      on the staff new-patient form.
- [ ] **66. Remove each fake-server handler** once its screen switches; finally the mock switch itself.
- [x] **63. Content-Security-Policy header** in `frontend/vercel.json` (the refresh token sits in
      `localStorage`; the other security headers already exist). (done 21 Dec: scripts and styles
      from the app only (no inline, no eval; zod set to jitless), Google Fonts, images incl. `data:`,
      `blob:` and `*.supabase.co`, API calls to the app, `ocula-mu.vercel.app` and `*.supabase.co`
      (slip uploads), workers and manifest from the app; no frames, plugins, other form targets or
      base. Checked by serving the build with the header in Chromium: public pages, a mock-server
      sign-in and staff pages, with no CSP violations; Inter, `sw.js`, `mockServiceWorker.js` and
      the manifest load. Add the production API origin to `connect-src` at launch, #68.)
- [x] **67. Quality pass for ISO/IEC 25010:** accessibility (contrast, keyboard, focus), performance
      (the 500 kB chunk warning), PWA install and offline reload. (checked 21 Dec: PWA install and
      offline reload checked, no bugs found; nothing built.)
- [ ] **68. Production launch** (Phase 15): production backend and database with backups (Renz),
      production env vars, real admin account and branch details, smoke test, first `develop` → `main`
      promotion about 28 Dec.

## 10. Cleanup (least important)

- [x] **70. Update `docs/plans/api-switch-mapping.md`** (rewritten 21 Dec as a coverage table).
- [x] **72. CI:** actions moved to `checkout@v7` / `setup-node@v7` (Node 24 runtime) on 21 Dec. The
      ruleset's "require branches to be up to date" (`strict_required_status_checks_policy`) is off.
- [x] **73. Remove the unused `@fontsource-variable/geist` package** (already gone in `fa285fb`).
- [x] **74. Merge the split test files** (`money-short`, `dates-short`, `AuthProvider.*`) into one
      test file per source file, as `CLAUDE.md` asks.

## Set aside: UI and design (after the functionality)

The system's design is still being worked on, so everything that is only looks or layout waits here
until the functionality above is done.

- [x] Shared design pieces: status badges, toasts, page header, calendars, menus and icons (PR #63).
- [x] **47. Admin dashboard:** done 15 Dec: today's visits, overdue recalls, low stock, unpaid
      balances at the branch picked; links to every admin page; the Tools (#46).
- [ ] **49. Public site** (Phase 12): Home, Services, Branches, Doctors,
      Book (steps, then register or log in), FAQs, Privacy Policy link (#26). Content from the team.
      Done 22 Dec (current look, signed out, 320/375/1280): `/doctors` lists `GET /catalog/optometrists` with their branches;
      `/services` lists the booking's services, each linking to `/book` (which cannot carry the
      service yet); `/branches` names each branch from the doctors list with its doctors. The
      public Frames page was removed on the user's call (22 Dec). Every
      public page shares the top bar (the site links, Log in) and the footer (only the clinic
      staff sign-in), and links to `/book`.
      ⏳ From the team: Home welcome text, FAQs, service descriptions and prices, each branch's
      address, hours and map, doctor bios or photos (none invented), the privacy text (#80); each is
      a marked "coming soon" note now. Public pages stay light (dark mode is the signed-in shell's).
- [x] **50. Page not found** page (placeholder now).
- [ ] **71. Colours:** match the In exam / Exam done pills and dark mode to the Clinical Vision guide;
      update the old auth-page shadow and `docs/design-system.md` hexes.

### Mobile view (phones)

Patients mostly use phones; staff and doctors sometimes do. Every screen must work at 390px wide (and
320px for the smallest phones) with 44px tap targets and no sideways scrolling.

- [x] **53. Every new or switched screen gets its phone layout** (cards instead of wide tables,
      filters that stack, buttons under the title). (checked 21 Dec: every page and window swept at
      375px in light and dark mode.)
- [x] **55. Booking window on phones:** full-screen steps, the calendar and time grid at thumb size,
      the Done and Next buttons always visible. (done 21 Dec: below 768px the booking steps fill the
      screen, the Date and Time cards lose their frame, calendar days are 44px tall and up to 44px
      wide (41px at 320px), times stay 44px, and Back/Next (StepWindow) stay pinned to the bottom
      while the step scrolls. Checked at 320, 375 and 1280px in light and dark; desktop unchanged.)
- [x] **56. Patient dashboard and My records on phones:** the prescription table fits 320px; the
      summary strip stacks. Done 21 Dec: below 640px the table shows OD/OS only at body size; the
      strip stacks below 768px.
- [x] **57. Patient bottom bar** (done 19 Dec): phone labels "Visits" and "Frames" so all five tabs fit
      on one line; the menu and page titles keep the full names.
- [x] **58. Dropdowns and calendars on phones:** filters and the Date calendar open full width and stay
      on screen; checked at 320px. (checked 21 Dec: verified at 320 and 375px, no change needed.)
- [x] **59. Staff dashboard on phones:** the four stat cards in two columns read cleanly (long labels
      like "Ready for pickup" wrap onto two lines today).
- [x] **60. Notifications page on phones:** a full list with the unread dot, tap to open (#31).
      (checked 21 Dec: verified at 320 and 375px, no change needed.)
- [x] **61. Staff and doctor phones:** decide whether they keep the slide-out menu or get a bottom bar
      like patients. Decided 21 Dec: no bottom bar; staff and doctors keep the slide-out menu.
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

Answered 8 Dec (on `develop`):

7. ~~OCR~~: `POST /exams/:id/ocr` (see #52; blocked on 12 and 13).
8. ~~To call~~: `hasAccount` and the "called" marks on appointments and job orders (see #75).

Still open:

2. ~~Undo a cancel~~ (Renz, 14 Dec): no un-cancel; the delayed cancel (Undo toast) stays.
3. ~~Services~~ (Renz, 14 Dec): the chosen service stays in `reason`.
4. A public optometrists list for the public Doctors page.
6. Companies and field visits: sent 3 Dec (see "Company field work" in `frontend-roadmap.md`).
9. Booking a visit (`POST /appointments`) leaves the patient's open recall pending until the nightly job.
   Could the booking close it (as booked) right away? The frontend calls `/recalls/:id/booked` after a
   booking from the Recalls list for now; bookings made elsewhere wait for the night.
10. Job orders (and orders) send no patient `phone`, so the Glasses ready tab (#75) has no call link.
    Could they send it, like appointments and recalls? (to send 8 Dec)
11. ~~Recalls `contactedBy`~~ (done, backend #88): `contactedBy { id, fullName }` like appointments and job orders (needs a
    `lastContactedById` column on `Recall`). (to send 8 Dec)
12. ~~OCR timing~~ (Renz, 9 Dec, PR #83): Flash-Lite first, most reads take 1–5 s (tested on
    staging: all 6 readings in ~2 s). When Google is busy it still retries and falls back (3 calls ×
    25 s at worst), so keep the "Reading the slip…" state and treat a 504 like `ocr_busy`.
    `maxDuration` is still unset, which only matters on a busy day.
13. ~~Lensmeter or auto-refractor~~ (answered 8 Dec by the user): the clinic's lensmeter is the
    manual kind with **no printout**, so the only slip photographed is the **auto-refractor
    printout** (the eyes). OCR filling the exam boxes is right. Tell Renz: test with an
    auto-refractor printout, not an LM-8 slip, and word the prompt for it.
14. ~~Staff notifications (#31):~~ (done, backend #91) today only patients get notified. The clinic wants staff notified of
    **low stock**, **appointments** (e.g. a new online booking to confirm) and **recalls** (due), to
    every staff member of that branch, with ids in `data` (`productId`, `appointmentId`,
    `recallId`). (to send 8 Dec)
15. ~~Lens type~~ (done 14 Dec, `lensOptions`) (#77): the patient picks a lens kind (photochromic, transition, double vista, reading,
    anti-radiation, anti-UV, ...). Not stock. Where should it be saved (order item, order or job
    order), as a fixed list or free text, and does it change the price? (to send 8 Dec)
16. ~~**Revenue for staff and doctors (#41):**~~ (done, backend #89) the user decided 9 Dec that the end-of-day report shows
    the day's revenue to **admin, staff and doctors** (this replaces "staff never see revenue").
    `/reports/eod` sends `money` only to the admin today. Could it send it to staff and
    optometrists too? (to send 9 Dec)
17. ~~**EOD approval (#78):**~~ (done, backend #88; since #108 (15 Dec) saving the day again, the 9 PM nightly save included, keeps the check) could a saved EOD report store `checkedBy { id, fullName }` and
    `checkedAt`, set by e.g. `POST /reports/eod/:id/check`, and return them in the list and get?
    **The user decided 9 Dec: staff and doctors may check.** Should saving the day again keep or clear
    it? (to send 9 Dec)
18. ~~**EOD archive for doctors (#79):**~~ (done, backend #88) `GET /reports/eod` and `/:id` are admin and staff only. Should
    doctors see past reports too? **The user decided 9 Dec: yes, doctors see past reports** (and may
    check them, question 17). Their own figures only, like the preview? (to send 9 Dec)
20. ~~**End-of-day revenue report (#41, replaces 16 and 19):**~~ (done, backend #89) `GET /reports/revenue?branchId&date` for
    admin, staff and optometrists (403 for patients), in pesos: `reportNo`, `branch`, `date`,
    `generatedAt`, `generatedBy`, `sales { gross, discounts, net, orders, cancelled { count, amount },
    refunds }`, `items [{ productId, name, category, quantity, unitPrice, amount }]` (one row per
    product and price, from OrderItem), `discountsByType [{ type, count, amount }]` (needs a discount
    type on Order: senior / pwd / promo / other), `collections { total, count, byMethod }`,
    `receivables { opening, newCredit, collectedOnEarlier, closing, aging }`. (to send 9 Dec)
21. ~~**Consent on the patient file (#26):**~~ (done, backend #91) the Data Privacy consent needs to be saved with the patient
    (who agreed, when, which version of the text). `POST /patients` and register have no consent
    field. Could you add `consentAt` (and the text version) on Patient, set at register and when staff
    open a file? (to send 9 Dec)
22. ~~**Salary deduction (#32):**~~ (done 14 Dec) some patients pay through their company's payroll. Could
    `PAYMENT_METHODS` add `salary_deduction` (reference = company or employee number)? (to send 10 Dec)
23. ~~**Discount type (#32):**~~ (done 14 Dec) orders take a peso `discount` only. Could orders store its type
    (`senior`, `pwd`, `promo`, `other`)? The revenue report groups discounts by it. Until then the
    frontend writes "Discount: Senior" in the order notes. (to send 10 Dec)
24. ~~**Lens options (question 15):**~~ (done 14 Dec) until there is a field, New order writes "Lens: Photochromic,
    Anti-UV" in the order notes and the job order notes, so the lab sees it. (to send 10 Dec)
25. **Frame picks (#51):** somewhere to save the frames a patient picks in the frame finder (e.g.
    `POST/GET/DELETE /me/frame-picks` with `productId`, and staff read them per patient), plus the
    frame recommendation itself. (to send 10 Dec)
26. ~~**Refunds (#32):**~~ (done 14 Dec) an order with a payment cannot be cancelled (`409 has_payments`) and there is
    no refund endpoint. Could there be `POST /orders/:id/refund` (amount, method, reason), taking
    the money off what is paid and putting the stock back? (to send 14 Dec)
27. **Refresh token grace:** a page reload mid-refresh (an app update arriving as it opens) loses
    the new token, and reusing the old one revokes the whole family, signing the user out. Could a
    token just rotated stay usable for ~30 s (answering with the same new pair)? (to send 14 Dec)
28. ~~**Shades category:**~~ (done, backend #91; frames named shades still count until moved) shades are `frame` products, so New order tells them apart by name
    ("shades"/"sunglasses"). Could `ProductCategory` add `shades`? (to send 14 Dec)
29. ~~**Orders and job orders filters:**~~ (`paid` done 14 Dec; `releasedFrom` + `sort=releasedAt` done, backend `4eeed70`, used by the board 15 Dec) `GET /orders?paid=true` (fully paid, confirmed or completed)
    for Billing's Paid tab, and `GET /job-orders?releasedFrom=` (or sort by `releasedAt`) for the
    board's Picked up column (last 7 days). (to send 14 Dec)
30. **Patients' last sign-in:** the Patients list has an App login filter (has / no login, on
    `hasAccount`) for staff and the admin. To also show "Not signed in yet" (a login given but never
    used), could `account` on `GET /patients` and the record carry `lastLoginAt` and
    `mustChangePassword`, with a filter such as `hasAccount=true&signedIn=false`? (to send 15 Dec)
31. ~~**Start exam sets In exam at once:**~~ (done, backend `50893e0`, live on staging 15 Dec) the app now starts an empty exam first (patient and
    doctor), then takes the photo or numbers. `POST /exams` moves the visit to `in_exam` only when
    the exam has a reading (`if (hasReading(row)) await markInExam(...)`), so the visit stays
    `checked_in` until the first photo or number. Could `create` call `markInExam` always? (to send
    15 Dec) Side effect until then: a visit whose exam was started and closed empty still offers
    Start exam (My schedule); the app now reopens that visit's draft when POST /exams answers 409
    `appointment_has_exam`.
32. **Keep the EOD check on the nightly save:** staff do not print the sheet, so Checked
    (`POST /reports/eod/:id/check`) is the day's check. `save` sets `checkedById`/`checkedAt` to null,
    and the 9 PM job re-saves every branch, so a day checked at closing is wiped that night. Could a
    re-save keep an existing check? (to send 15 Dec)

